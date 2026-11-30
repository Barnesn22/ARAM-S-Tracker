/**
 * src/api/duckdbWasm.js
 *
 * DuckDB-Wasm client for browser and GitHub Pages environments.
 * Uses WebAssembly and Web Worker to run DuckDB in the browser,
 * querying remote Parquet files hosted on GitHub LFS via HTTP range requests.
 */

import * as duckdb from '@duckdb/duckdb-wasm';
import mvp_wasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import mvp_worker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import eh_wasm from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import eh_worker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';

const GITHUB_REPO = import.meta.env?.VITE_GITHUB_REPO || 'Barnesn22/ARAM-S-Tracker';
const GITHUB_BRANCH = import.meta.env?.VITE_GITHUB_BRANCH || 'main';

const MANIFEST_URL = `https://raw.githubusercontent.com/${GITHUB_REPO}/${GITHUB_BRANCH}/data/manifest.json`;
const LFS_MEDIA_BASE_URL = `https://media.githubusercontent.com/media/${GITHUB_REPO}/${GITHUB_BRANCH}/data`;

let _dbPromise = null;
let _registeredFiles = new Set();
let _manifest = null;

// Convert Apache Arrow table into plain JS objects with Number() conversions for BigInt
function arrowToObjects(table) {
  if (!table || table.numRows === 0) return [];
  const fields = table.schema.fields.map(f => f.name);
  const rows = [];
  for (let i = 0; i < table.numRows; i++) {
    const obj = {};
    for (const f of fields) {
      const val = table.getChild(f)?.get(i);
      obj[f] = typeof val === 'bigint' ? Number(val) : val;
    }
    rows.push(obj);
  }
  return rows;
}

export async function fetchManifest() {
  if (_manifest) return _manifest;
  try {
    const res = await fetch(MANIFEST_URL);
    if (!res.ok) throw new Error(`Failed to fetch manifest: ${res.status}`);
    _manifest = await res.json();
    return _manifest;
  } catch (err) {
    console.warn('Could not load remote manifest, falling back to local/empty:', err);
    return null;
  }
}

export async function getDuckDB() {
  if (_dbPromise) return _dbPromise;

  _dbPromise = (async () => {
    const bundles = {
      mvp: {
        mainModule: mvp_wasm,
        mainWorker: mvp_worker,
      },
      eh: {
        mainModule: eh_wasm,
        mainWorker: eh_worker,
      },
    };

    const bundle = await duckdb.selectBundle(bundles);
    const worker = new Worker(bundle.mainWorker);
    const logger = new duckdb.ConsoleLogger();
    const db = new duckdb.AsyncDuckDB(logger, worker);
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);

    const conn = await db.connect();

    return { db, conn };
  })();

  return _dbPromise;
}

/**
 * Register Parquet files from manifest with DuckDB virtual filesystem.
 */
async function ensureParticipantsRegistered(patch) {
  const { db, conn } = await getDuckDB();
  const manifest = await fetchManifest();
  if (!manifest?.tables?.participants?.files) return [];

  let files = manifest.tables.participants.files;
  if (patch) {
    files = files.filter(f => f.patch === patch);
  }

  const vFiles = [];
  for (const file of files) {
    const vName = 'part_' + file.path.replace(/[^a-zA-Z0-9_.]/g, '_');
    vFiles.push(vName);
    if (!_registeredFiles.has(vName)) {
      const url = `${LFS_MEDIA_BASE_URL}/${file.path}`;
      await db.registerFileURL(vName, url, duckdb.DuckDBDataProtocol.HTTP, false);
      _registeredFiles.add(vName);
    }
  }

  if (vFiles.length > 0) {
    const fileListSql = vFiles.map(f => `'${f}'`).join(', ');
    await conn.query(`
      CREATE OR REPLACE VIEW participants AS
      SELECT * FROM read_parquet([${fileListSql}], hive_partitioning = false);
    `);
  }

  return vFiles;
}

// ---------------------------------------------------------------------------
// Named query functions matching Electron IPC & REST API
// ---------------------------------------------------------------------------

export async function getChampionStats({ patch } = {}) {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered(patch);
  if (vFiles.length === 0) return [];

  const where = patch ? `WHERE patch = '${patch}'` : '';
  const result = await conn.query(`
    SELECT
      champ_id,
      count(*)        AS games,
      avg(win::INT)   AS winrate,
      count(*) * 1.0 / sum(count(*)) OVER () AS playrate
    FROM participants
    ${where}
    GROUP BY champ_id
    ORDER BY games DESC
  `);
  return arrowToObjects(result);
}

export async function getChampionStatsById(champId, { patch } = {}) {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered(patch);
  if (vFiles.length === 0) return null;

  const extra = patch ? `AND patch = '${patch}'` : '';
  const result = await conn.query(`
    SELECT
      champ_id,
      count(*)      AS games,
      avg(win::INT) AS winrate,
      count(*) * 1.0 / (SELECT count(*) FROM participants ${patch ? `WHERE patch = '${patch}'` : ''}) AS playrate
    FROM participants
    WHERE champ_id = ${Number(champId)} ${extra}
    GROUP BY champ_id
  `);
  const rows = arrowToObjects(result);
  return rows.length > 0 ? rows[0] : null;
}

export async function getChampionItemStats(champId, { patch, minGames = 20 } = {}) {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered(patch);
  if (vFiles.length === 0) return [];

  const extra = patch ? `AND patch = '${patch}'` : '';
  const result = await conn.query(`
    SELECT item_id, count(*) AS games, avg(win::INT) AS winrate
    FROM (
      SELECT unnest(items) AS item_id, win, patch
      FROM participants
      WHERE champ_id = ${Number(champId)} ${extra}
    )
    WHERE item_id > 0
    GROUP BY item_id
    HAVING count(*) >= ${minGames}
    ORDER BY games DESC
  `);
  return arrowToObjects(result);
}

export async function getChampionAugmentStats(champId, { patch, minGames = 10 } = {}) {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered(patch);
  if (vFiles.length === 0) return [];

  const extra = patch ? `AND patch = '${patch}'` : '';
  const result = await conn.query(`
    SELECT augment_id, count(*) AS games, avg(win::INT) AS winrate
    FROM (
      SELECT unnest(augments) AS augment_id, win, patch
      FROM participants
      WHERE champ_id = ${Number(champId)} ${extra}
    )
    WHERE augment_id > 0
    GROUP BY augment_id
    HAVING count(*) >= ${minGames}
    ORDER BY games DESC
  `);
  return arrowToObjects(result);
}

export async function getChampionSynergies(champId, { patch } = {}) {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered(patch);
  if (vFiles.length === 0) return [];

  const extra = patch ? `AND a.patch = '${patch}'` : '';
  const result = await conn.query(`
    SELECT b.champ_id AS champ_id, count(*) AS games, avg(b.win::INT) AS winrate
    FROM participants a
    JOIN participants b
      ON a.match_id = b.match_id AND a.team_id = b.team_id AND a.summoner_id <> b.summoner_id
    WHERE a.champ_id = ${Number(champId)} ${extra}
    GROUP BY b.champ_id ORDER BY games DESC LIMIT 20
  `);
  return arrowToObjects(result);
}

export async function getChampionCounters(champId, { patch } = {}) {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered(patch);
  if (vFiles.length === 0) return [];

  const extra = patch ? `AND a.patch = '${patch}'` : '';
  const result = await conn.query(`
    SELECT b.champ_id AS champ_id, count(*) AS games, avg((NOT a.win)::INT) AS winrate
    FROM participants a
    JOIN participants b
      ON a.match_id = b.match_id AND a.team_id <> b.team_id
    WHERE a.champ_id = ${Number(champId)} ${extra}
    GROUP BY b.champ_id ORDER BY games DESC LIMIT 20
  `);
  return arrowToObjects(result);
}
