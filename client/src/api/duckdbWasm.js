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

function toJS(val) {
  if (typeof val === 'bigint') return Number(val);
  if (val && typeof val === 'object' && typeof val.toArray === 'function') {
    return Array.from(val.toArray(), toJS);
  }
  return val;
}

function arrowToObjects(table) {
  if (!table || table.numRows === 0) return [];
  const fields = table.schema.fields.map(f => f.name);
  const rows = [];
  for (let i = 0; i < table.numRows; i++) {
    const obj = {};
    for (const f of fields) obj[f] = toJS(table.getChild(f)?.get(i));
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
    // Do not cache failures: a transient GitHub/CDN error should be retried next time.
    return null;
  }
}

const _tableRegistrationPromises = new Map();

async function ensureTableRegistered(table, viewName) {
  const { db, conn } = await getDuckDB();
  const existing = _tableRegistrationPromises.get(viewName);
  if (existing) return existing;

  const registration = (async () => {
    const manifest = await fetchManifest();
    const files = manifest?.tables?.[table]?.files;
    if (!files?.length) return false;

    const vFiles = [];
    for (const file of files) {
      const vName = `${table}_` + file.path.replace(/[^a-zA-Z0-9_.]/g, '_');
      vFiles.push(vName);
      if (!_registeredFiles.has(vName)) {
        await db.registerFileURL(vName, `${LFS_MEDIA_BASE_URL}/${file.path}`,
          duckdb.DuckDBDataProtocol.HTTP, false);
        _registeredFiles.add(vName);
      }
    }
    const list = vFiles.map(f => `'${f}'`).join(', ');
    await conn.query(`
      CREATE OR REPLACE VIEW ${viewName} AS
      SELECT * FROM read_parquet([${list}], hive_partitioning = false)
    `);
    return true;
  })();
  _tableRegistrationPromises.set(viewName, registration);
  try {
    return await registration;
  } catch (err) {
    _tableRegistrationPromises.delete(viewName);
    throw err;
  }
}

export async function getSummonerRows(puuid) {
  const { conn } = await getDuckDB();
  const ok =
    (await ensureTableRegistered('participants', 'participants')) &&
    (await ensureTableRegistered('matches', 'matches')) &&
    (await ensureTableRegistered('summoners', 'summoners'));
  if (!ok) return [];

  const safe = String(puuid).replace(/'/g, "''");
  const result = await conn.query(`
    WITH me AS (SELECT summoner_id FROM summoners WHERE puuid = '${safe}'),
    my_matches AS (
      SELECT DISTINCT match_id FROM participants
      WHERE summoner_id IN (SELECT summoner_id FROM me)
    )
    SELECT p.*, s.puuid, s.summoner_name, s.tagline,
           CAST(epoch(m.game_creation) * 1000 AS BIGINT) AS game_creation,
           m.game_duration, m.game_mode
    FROM my_matches mm
    JOIN participants p ON p.match_id = mm.match_id
    LEFT JOIN matches m ON m.match_id = p.match_id
    LEFT JOIN summoners s ON s.summoner_id = p.summoner_id
    WHERE m.game_mode = 2400
    QUALIFY ROW_NUMBER() OVER (PARTITION BY p.match_id, p.summoner_id) = 1
  `);
  return arrowToObjects(result);
}

export async function searchSummoners(searchTerm, limit = 5) {
  const term = String(searchTerm || '').trim();
  if (term.length < 2) return [];

  const { conn } = await getDuckDB();
  if (!(await ensureTableRegistered('summoners', 'summoners'))) return [];
  const safe = term.replace(/'/g, "''").toLowerCase();
  const safeLimit = Math.max(1, Math.min(Number(limit) || 5, 10));
  const result = await conn.query(`
    SELECT puuid, summoner_name, tagline, region
    FROM summoners
    WHERE lower(coalesce(summoner_name, '') || '#' || coalesce(tagline, '')) LIKE '%${safe}%'
       OR lower(coalesce(summoner_name, '')) LIKE '%${safe}%'
       OR lower(coalesce(tagline, '')) LIKE '%${safe}%'
    ORDER BY
      CASE
        WHEN lower(coalesce(summoner_name, '')) = '${safe}' THEN 0
        WHEN lower(coalesce(summoner_name, '')) LIKE '${safe}%' THEN 1
        ELSE 2
      END,
      summoner_name
    LIMIT ${safeLimit}
  `);
  return arrowToObjects(result);
}

/** Start loading all tables used for profile history without blocking the UI. */
export async function preloadProfileLookup() {
  await getDuckDB();
  const loaded = await Promise.all([
    ensureTableRegistered('summoners', 'summoners'),
    ensureTableRegistered('matches', 'matches'),
    ensureTableRegistered('participants', 'participants'),
  ]);
  return loaded.every(Boolean);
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
    WITH champion_games AS (
      SELECT count(*) AS total_games
      FROM participants
      WHERE champ_id = ${Number(champId)} ${extra}
    ), augment_games AS (
      SELECT augment_id, count(*) AS games, avg(win::INT) AS winrate
      FROM (
        SELECT unnest(augments) AS augment_id, win, patch
        FROM participants
        WHERE champ_id = ${Number(champId)} ${extra}
      )
      WHERE augment_id > 0
      GROUP BY augment_id
      HAVING count(*) >= ${minGames}
    )
    SELECT augment_games.*, games * 1.0 / NULLIF(total_games, 0) AS playrate
    FROM augment_games CROSS JOIN champion_games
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

export async function getChampions() {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered();
  if (vFiles.length === 0) return [];

  const result = await conn.query(`
    SELECT DISTINCT champ_id
    FROM participants
    ORDER BY champ_id
  `);
  return arrowToObjects(result);
}

export async function getItems() {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered();
  if (vFiles.length === 0) return [];

  const result = await conn.query(`
    SELECT DISTINCT item_id
    FROM (
      SELECT unnest(items) AS item_id
      FROM participants
    )
    WHERE item_id > 0
    ORDER BY item_id
  `);
  return arrowToObjects(result);
}

export async function getAugments() {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered();
  if (vFiles.length === 0) return [];

  const result = await conn.query(`
    SELECT DISTINCT augment_id
    FROM (
      SELECT unnest(augments) AS augment_id
      FROM participants
    )
    WHERE augment_id > 0
    ORDER BY augment_id
  `);
  return arrowToObjects(result);
}

function buildExplorerWhere(filters = {}) {
  const champs = (filters.champions || []).map(Number).filter(n => !isNaN(n));
  const items = (filters.items || []).map(Number).filter(n => !isNaN(n));
  const augments = (filters.augments || []).map(Number).filter(n => !isNaN(n));
  const excludeChamps = (filters.excludeChampions || []).map(Number).filter(n => !isNaN(n));
  const excludeItems = (filters.excludeItems || []).map(Number).filter(n => !isNaN(n));
  const excludeAugments = (filters.excludeAugments || []).map(Number).filter(n => !isNaN(n));
  return { champs, items, augments, excludeChamps, excludeItems, excludeAugments };
}

function buildItemAugmentConditions(alias, items, augments, excludeItems = [], excludeAugments = []) {
  const conds = [];
  for (const id of items) conds.push(`list_contains(${alias}.items, ${id})`);
  for (const id of augments) conds.push(`list_contains(${alias}.augments, ${id})`);
  for (const id of excludeItems) conds.push(`NOT list_contains(${alias}.items, ${id})`);
  for (const id of excludeAugments) conds.push(`NOT list_contains(${alias}.augments, ${id})`);
  return conds;
}

export async function getExplorerData(filters = {}) {
  const { champs, items, augments, excludeChamps, excludeItems, excludeAugments } = buildExplorerWhere(filters);
  if (
    champs.length === 0 && items.length === 0 && augments.length === 0 &&
    excludeChamps.length === 0 && excludeItems.length === 0 && excludeAugments.length === 0
  ) return [];

  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered();
  if (vFiles.length === 0) return [];

  if (champs.length === 0) {
    const conds = buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments);
    if (excludeChamps.length > 0) conds.push(`p.champ_id NOT IN (${excludeChamps.join(', ')})`);
    const result = await conn.query(`
      WITH baseline AS (
        SELECT champ_id, avg(win::INT) AS base_winrate
        FROM participants
        GROUP BY champ_id
      )
      SELECT p.champ_id AS key, count(*) AS games, avg(p.win::INT) AS winrate,
             avg(p.win::INT) - b.base_winrate AS delta
      FROM participants p
      JOIN baseline b ON b.champ_id = p.champ_id
      WHERE ${conds.join(' AND ')}
      GROUP BY p.champ_id, b.base_winrate
      ORDER BY games DESC
    `);
    return arrowToObjects(result);
  }

  const teamCtes = champs.map((c, idx) => {
    const extra = idx === 0 ? buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments) : [];
    const where = [`p.champ_id = ${c}`, ...extra].join(' AND ');
    return `c${idx} AS (SELECT DISTINCT match_id, team_id FROM participants p WHERE ${where})`;
  });
  const joins = champs.slice(1).map((_, idx) =>
    `JOIN c${idx + 1} ON c0.match_id = c${idx + 1}.match_id AND c0.team_id = c${idx + 1}.team_id`
  ).join('\n      ');
  const excludedIds = [...champs, ...excludeChamps];

  const result = await conn.query(`
    WITH ${teamCtes.join(',\n    ')},
    matching_teams AS (
      SELECT c0.match_id, c0.team_id
      FROM c0
      ${joins}
    ),
    baseline AS (
      SELECT champ_id, avg(win::INT) AS base_winrate
      FROM participants
      GROUP BY champ_id
    )
    SELECT p.champ_id AS key, count(*) AS games, avg(p.win::INT) AS winrate,
           avg(p.win::INT) - b.base_winrate AS delta
    FROM participants p
    JOIN matching_teams mt ON mt.match_id = p.match_id AND mt.team_id = p.team_id
    JOIN baseline b ON b.champ_id = p.champ_id
    WHERE p.champ_id NOT IN (${excludedIds.join(', ')})
    GROUP BY p.champ_id, b.base_winrate
    ORDER BY games DESC
  `);
  return arrowToObjects(result);
}

export async function getExplorerItems(champId, filters = {}) {
  const { items, augments, excludeChamps, excludeItems, excludeAugments } = buildExplorerWhere(filters);
  const conds = [...buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments)];
  if (champId !== null && champId !== undefined && champId !== '' && !isNaN(Number(champId))) {
    conds.unshift(`p.champ_id = ${Number(champId)}`);
  } else if (excludeChamps.length > 0) {
    conds.push(`p.champ_id NOT IN (${excludeChamps.join(', ')})`);
  }
  if (conds.length === 0) return [];

  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered();
  if (vFiles.length === 0) return [];

  const result = await conn.query(`
    WITH baseline AS (
      SELECT item_id, avg(win::INT) AS base_winrate
      FROM (
        SELECT unnest(items) AS item_id, win
        FROM participants
      )
      WHERE item_id > 0
      GROUP BY item_id
    ),
    filtered AS (
      SELECT item_id, count(*) AS games, avg(win::INT) AS winrate
      FROM (
        SELECT unnest(p.items) AS item_id, p.win
        FROM participants p
        WHERE ${conds.join(' AND ')}
      )
      WHERE item_id > 0
      GROUP BY item_id
    )
    SELECT f.item_id AS key, f.games, f.winrate, f.winrate - b.base_winrate AS delta
    FROM filtered f
    JOIN baseline b ON b.item_id = f.item_id
    ORDER BY f.games DESC
  `);
  return arrowToObjects(result);
}

export async function getExplorerAugments(champId, filters = {}) {
  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered();
  if (vFiles.length === 0) return [];

  const { items, augments, excludeChamps, excludeItems, excludeAugments } = buildExplorerWhere(filters);
  const conds = [`p.champ_id = ${Number(champId)}`, ...buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments)];
  if (excludeChamps.length > 0) conds.push(`p.champ_id NOT IN (${excludeChamps.join(', ')})`);
  const result = await conn.query(`
    WITH baseline AS (
      SELECT augment_id, avg(win::INT) AS base_winrate
      FROM (
        SELECT unnest(augments) AS augment_id, win
        FROM participants
      )
      WHERE augment_id > 0
      GROUP BY augment_id
    ),
    filtered AS (
      SELECT augment_id, count(*) AS games, avg(win::INT) AS winrate
      FROM (
        SELECT unnest(p.augments) AS augment_id, p.win
        FROM participants p
        WHERE ${conds.join(' AND ')}
      )
      WHERE augment_id > 0
      GROUP BY augment_id
    )
    SELECT f.augment_id AS key, f.games, f.winrate, f.winrate - b.base_winrate AS delta
    FROM filtered f
    JOIN baseline b ON b.augment_id = f.augment_id
    ORDER BY f.games DESC
  `);
  return arrowToObjects(result);
}

export async function getExplorerGamesCount(filters = {}) {
  const { champs, items, augments, excludeChamps, excludeItems, excludeAugments } = buildExplorerWhere(filters);
  if (
    champs.length === 0 && items.length === 0 && augments.length === 0 &&
    excludeChamps.length === 0 && excludeItems.length === 0 && excludeAugments.length === 0
  ) {
    return { total_games: 0 };
  }

  const { conn } = await getDuckDB();
  const vFiles = await ensureParticipantsRegistered();
  if (vFiles.length === 0) return { total_games: 0 };

  if (champs.length === 0) {
    const conds = buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments);
    if (excludeChamps.length > 0) conds.push(`p.champ_id NOT IN (${excludeChamps.join(', ')})`);
    const result = await conn.query(`
      SELECT count(DISTINCT match_id) AS total_games
      FROM participants p
      WHERE ${conds.join(' AND ')}
    `);
    const rows = arrowToObjects(result);
    return { total_games: rows[0]?.total_games ?? 0 };
  }

  const teamCtes = champs.map((c, idx) => {
    const extra = idx === 0 ? buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments) : [];
    const where = [`p.champ_id = ${c}`, ...extra].join(' AND ');
    return `c${idx} AS (SELECT DISTINCT match_id, team_id FROM participants p WHERE ${where})`;
  });
  const joins = champs.slice(1).map((_, idx) =>
    `JOIN c${idx + 1} ON c0.match_id = c${idx + 1}.match_id AND c0.team_id = c${idx + 1}.team_id`
  ).join('\n      ');
  const excludedIds = [...champs, ...excludeChamps];

  const result = await conn.query(`
    WITH ${teamCtes.join(',\n    ')}
    SELECT count(*) AS total_games
    FROM c0
    ${joins}
  `);
  const rows = arrowToObjects(result);
  return { total_games: rows[0]?.total_games ?? 0 };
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

