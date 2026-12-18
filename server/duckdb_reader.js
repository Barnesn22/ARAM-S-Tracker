'use strict';

/**
 * duckdb_reader.js  –  DuckDB-backed replacement for parquet_reader.js
 *
 * Drop-in replacement: exports { getStore, ingestMatchJsons }
 *
 * All queries run directly against the Parquet files on disk via DuckDB.
 * No data is loaded into memory up-front; DuckDB handles predicate push-down
 * and column pruning automatically.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const REPO_ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(REPO_ROOT, 'data');
const MANIFEST_PATH = path.join(DATA_DIR, 'manifest.json');

// Glob patterns used in SQL – forward slashes required by DuckDB on all platforms
const PARTICIPANTS_GLOB = DATA_DIR.replace(/\\/g, '/') + '/participants/*/*.parquet';
const MATCHES_GLOB      = DATA_DIR.replace(/\\/g, '/') + '/matches/*/*.parquet';
const SUMMONERS_FILE    = DATA_DIR.replace(/\\/g, '/') + '/summoners.parquet';

// ---------------------------------------------------------------------------
// Singleton DuckDB connection (lazy, shared across all requests)
// ---------------------------------------------------------------------------
let _connPromise = null;

async function getConn() {
  if (_connPromise) return _connPromise;
  _connPromise = (async () => {
    const { DuckDBInstance } = await import('@duckdb/node-api');
    const instance = await DuckDBInstance.create(':memory:');
    const conn = await instance.connect();
    return conn;
  })();
  return _connPromise;
}

// ---------------------------------------------------------------------------
// Helper: run a query and return plain JS objects (BigInt → Number)
// ---------------------------------------------------------------------------
async function query(sql, params = {}) {
  const conn = await getConn();
  const reader = await conn.runAndReadAll(sql, params);
  return reader.getRowObjectsJson(); // BigInt values serialized as JSON numbers
}

// ---------------------------------------------------------------------------
// Store builder  –  mirrors the shape that server/index.js expects
// ---------------------------------------------------------------------------
let cachedStore = null;
let cachedManifestTime = null;

async function getStore(forceReload = false) {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return _emptyStore();
  }

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8'));
  const generatedAt = manifest.generated_at || null;

  if (!forceReload && cachedStore && cachedManifestTime === generatedAt) {
    return cachedStore;
  }

  // Build indexes via SQL – much faster than loading all rows into JS
  const [champRows, matchRows, participantRows, summonerRows] = await Promise.all([
    _queryChampStats(),
    _queryMatches(),
    _queryParticipants(),
    _querySummoners(),
  ]);

  cachedStore = _buildIndexes(matchRows, participantRows, summonerRows, champRows, generatedAt);
  cachedManifestTime = generatedAt;
  return cachedStore;
}

// ---------------------------------------------------------------------------
// Individual SQL queries
// ---------------------------------------------------------------------------

async function _queryChampStats() {
  const sql = `
    SELECT
      champ_id,
      count(*)                    AS games,
      sum(win::INT)               AS wins,
      avg(win::INT)               AS winrate,
      count(*) * 1.0 / sum(count(*)) OVER () AS playrate
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
    GROUP BY champ_id
    ORDER BY games DESC
  `;
  try {
    const rows = await query(sql);
    return rows.map(r => ({
      champ_id: Number(r.champ_id),
      games:    Number(r.games),
      wins:     Number(r.wins),
      winrate:  Number(r.winrate),
      playrate: Number(r.playrate),
    }));
  } catch {
    return [];
  }
}

async function _queryMatches() {
  const sql = `
    SELECT match_id, region, patch, game_creation, game_date, game_duration, game_mode, ingested_at
    FROM read_parquet('${MATCHES_GLOB}', hive_partitioning = false)
    ORDER BY game_creation DESC
  `;
  try {
    return await query(sql);
  } catch {
    return [];
  }
}

async function _queryParticipants() {
  const sql = `
    SELECT match_id, summoner_id, patch, game_date, champ_id, team_id, win,
           kills, deaths, assists, pentakills,
           total_damage_dealt, magic_damage, physical_damage, true_damage_dealt,
           total_damage_taken, damage_self_mitigated, damage_to_objectives,
           gold_earned, total_heal, time_cc_others,
           items, augments
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
  `;
  try {
    return await query(sql);
  } catch {
    return [];
  }
}

async function _querySummoners() {
  if (!fs.existsSync(path.join(DATA_DIR, 'summoners.parquet'))) return [];
  const sql = `SELECT summoner_id, puuid, summoner_name, tagline, region, updated_at FROM read_parquet('${SUMMONERS_FILE}')`;
  try {
    return await query(sql);
  } catch {
    return [];
  }
}

async function searchSummoners(searchTerm, limit = 5) {
  const term = String(searchTerm || '').trim();
  if (term.length < 2 || !fs.existsSync(path.join(DATA_DIR, 'summoners.parquet'))) return [];

  return query(`
    SELECT puuid, summoner_name, tagline, region
    FROM read_parquet('${SUMMONERS_FILE}')
    WHERE lower(coalesce(summoner_name, '') || '#' || coalesce(tagline, '')) LIKE '%' || lower($term) || '%'
       OR lower(coalesce(summoner_name, '')) LIKE '%' || lower($term) || '%'
       OR lower(coalesce(tagline, '')) LIKE '%' || lower($term) || '%'
    ORDER BY
      CASE
        WHEN lower(coalesce(summoner_name, '')) = lower($term) THEN 0
        WHEN lower(coalesce(summoner_name, '')) LIKE lower($term) || '%' THEN 1
        ELSE 2
      END,
      summoner_name
    LIMIT ${Math.max(1, Math.min(Number(limit) || 5, 10))}
  `, { term });
}

// ---------------------------------------------------------------------------
// Named stat queries (called directly by server/index.js routes via getStore) 
// ---------------------------------------------------------------------------

/** Champion stats for all patches (or a specific patch). */
async function queryChampionStats({ patch } = {}) {
  const patchFilter = patch ? `WHERE patch = '${patch}'` : '';
  const sql = `
    SELECT
      champ_id,
      count(*)        AS games,
      sum(win::INT)   AS wins,
      avg(win::INT)   AS winrate,
      count(*) * 1.0 / sum(count(*)) OVER () AS playrate
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
    ${patchFilter}
    GROUP BY champ_id
    ORDER BY games DESC
  `;
  const rows = await query(sql);
  return rows.map(r => ({
    champ_id: Number(r.champ_id),
    games:    Number(r.games),
    wins:     Number(r.wins),
    winrate:  Number(r.winrate),
    playrate: Number(r.playrate),
  }));
}

/** Stats for a single champion. */
async function queryChampionStatsById(champId, { patch } = {}) {
  const patchFilter = patch ? `AND patch = '${patch}'` : '';
  const sql = `
    SELECT
      champ_id,
      count(*)        AS games,
      sum(win::INT)   AS wins,
      avg(win::INT)   AS winrate,
      count(*) * 1.0 / (SELECT count(*) FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)${patch ? ` WHERE patch = '${patch}'` : ''}) AS playrate
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
    WHERE champ_id = ${Number(champId)} ${patchFilter}
    GROUP BY champ_id
  `;
  const rows = await query(sql);
  return rows.length ? { ...rows[0], champ_id: Number(rows[0].champ_id), games: Number(rows[0].games) } : null;
}

/** Item win-rates for a champion (unnests the items array). */
async function queryChampionItemStats(champId, { patch, minGames = 20 } = {}) {
  const patchFilter = patch ? `AND patch = '${patch}'` : '';
  const sql = `
    SELECT
      item_id,
      count(*)      AS games,
      avg(win::INT) AS winrate
    FROM (
      SELECT unnest(items) AS item_id, win, patch
      FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
      WHERE champ_id = ${Number(champId)} ${patchFilter}
    )
    WHERE item_id > 0
    GROUP BY item_id
    HAVING count(*) >= ${minGames}
    ORDER BY games DESC
  `;
  const rows = await query(sql);
  return rows.map(r => ({ item_id: Number(r.item_id), games: Number(r.games), winrate: Number(r.winrate) }));
}

/** Augment win-rates for a champion (unnests the augments array). */
async function queryChampionAugmentStats(champId, { patch, minGames = 10 } = {}) {
  const patchFilter = patch ? `AND patch = '${patch}'` : '';
  const sql = `
    WITH champion_games AS (
      SELECT count(*) AS total_games
      FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
      WHERE champ_id = ${Number(champId)} ${patchFilter}
    ), augment_games AS (
      SELECT augment_id, count(*) AS games, avg(win::INT) AS winrate
      FROM (
        SELECT unnest(augments) AS augment_id, win, patch
        FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
        WHERE champ_id = ${Number(champId)} ${patchFilter}
      )
      WHERE augment_id > 0
      GROUP BY augment_id
      HAVING count(*) >= ${minGames}
    )
    SELECT augment_games.*, games * 1.0 / NULLIF(total_games, 0) AS playrate
    FROM augment_games CROSS JOIN champion_games
    ORDER BY games DESC
  `;
  const rows = await query(sql);
  return rows.map(r => ({ augment_id: Number(r.augment_id), games: Number(r.games), winrate: Number(r.winrate), playrate: Number(r.playrate) }));
}

/** Synergy/counter stats: who else was on the same team (or opposite) as champId. */
async function queryChampionSynergies(champId, { patch } = {}) {
  const patchFilter = patch ? `AND a.patch = '${patch}'` : '';
  const sql = `
    SELECT
      b.champ_id    AS teammate_champ_id,
      count(*)      AS games,
      avg(b.win::INT) AS winrate
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false) a
    JOIN read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false) b
      ON a.match_id = b.match_id AND a.team_id = b.team_id AND a.summoner_id <> b.summoner_id
    WHERE a.champ_id = ${Number(champId)} ${patchFilter}
    GROUP BY b.champ_id
    ORDER BY games DESC
    LIMIT 20
  `;
  const rows = await query(sql);
  return rows.map(r => ({ champ_id: Number(r.teammate_champ_id), games: Number(r.games), winrate: Number(r.winrate) }));
}

async function queryChampionCounters(champId, { patch } = {}) {
  const patchFilter = patch ? `AND a.patch = '${patch}'` : '';
  const sql = `
    SELECT
      b.champ_id   AS enemy_champ_id,
      count(*)     AS games,
      avg((NOT a.win)::INT) AS their_winrate
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false) a
    JOIN read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false) b
      ON a.match_id = b.match_id AND a.team_id <> b.team_id
    WHERE a.champ_id = ${Number(champId)} ${patchFilter}
    GROUP BY b.champ_id
    ORDER BY games DESC
    LIMIT 20
  `;
  const rows = await query(sql);
  return rows.map(r => ({ champ_id: Number(r.enemy_champ_id), games: Number(r.games), winrate: Number(r.their_winrate) }));
}

// ---------------------------------------------------------------------------
// Explorer queries
// ---------------------------------------------------------------------------

function _buildMatchFilter({ champions = [], items = [], augments = [] }) {
  const clauses = [];
  if (champions.length)
    clauses.push(`champ_id IN (${champions.map(Number).join(',')})`);
  if (items.length) {
    // participant row must have at least one of the requested items
    clauses.push(`list_has_any(items, [${items.map(Number).join(',')}])`);
  }
  if (augments.length) {
    clauses.push(`list_has_any(augments, [${augments.map(Number).join(',')}])`);
  }
  return clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
}

/** Returns teammate champion stats for the matching rows. */
async function queryExplorerData(filters) {
  const { champions = [], items = [], augments = [] } = filters;
  const filter = _buildMatchFilter(filters);

  // Get match_ids that satisfy the filter, then find all teammates in those matches
  const sql = `
    WITH filtered AS (
      SELECT DISTINCT match_id, team_id
      FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
      ${filter}
    )
    SELECT
      p.champ_id AS key,
      count(*)       AS games,
      avg(p.win::INT) AS winrate
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false) p
    JOIN filtered f ON p.match_id = f.match_id AND p.team_id = f.team_id
    ${champions.length ? `WHERE p.champ_id NOT IN (${champions.map(Number).join(',')})` : ''}
    GROUP BY p.champ_id
    ORDER BY games DESC
  `;
  const rows = await query(sql);
  return rows.map(r => ({ key: Number(r.key), games: Number(r.games), winrate: Number(r.winrate) }));
}

async function queryExplorerItems(champId, filters) {
  const { items = [], augments = [] } = filters;
  // Build sub-filter without champion (champId is the subject)
  const subFilter = _buildMatchFilter({ items, augments });
  const champClause = subFilter ? `AND champ_id = ${Number(champId)}` : `WHERE champ_id = ${Number(champId)}`;

  const sql = `
    SELECT
      item_id,
      count(*)      AS games,
      avg(win::INT) AS winrate
    FROM (
      SELECT unnest(items) AS item_id, win
      FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
      ${subFilter} ${champClause}
    )
    WHERE item_id > 0
    GROUP BY item_id
    HAVING count(*) >= 10
    ORDER BY games DESC
  `;
  const rows = await query(sql);
  return rows.map(r => ({ item_id: Number(r.item_id), games: Number(r.games), winrate: Number(r.winrate) }));
}

async function queryExplorerAugments(champId, filters) {
  const { items = [], augments = [] } = filters;
  const subFilter = _buildMatchFilter({ items, augments });
  const champClause = subFilter ? `AND champ_id = ${Number(champId)}` : `WHERE champ_id = ${Number(champId)}`;

  const sql = `
    SELECT
      augment_id,
      count(*)      AS games,
      avg(win::INT) AS winrate
    FROM (
      SELECT unnest(augments) AS augment_id, win
      FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
      ${subFilter} ${champClause}
    )
    WHERE augment_id > 0
    GROUP BY augment_id
    HAVING count(*) >= 5
    ORDER BY games DESC
  `;
  const rows = await query(sql);
  return rows.map(r => ({ augment_id: Number(r.augment_id), games: Number(r.games), winrate: Number(r.winrate) }));
}

async function queryExplorerGamesCount(filters) {
  const filter = _buildMatchFilter(filters);
  const sql = `
    SELECT count(DISTINCT match_id) AS total_games
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
    ${filter}
  `;
  const rows = await query(sql);
  return { total_games: Number(rows[0]?.total_games ?? 0) };
}

/** Distinct champion IDs seen in participants. */
async function queryDistinctChampions() {
  const sql = `
    SELECT DISTINCT champ_id
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
    ORDER BY champ_id
  `;
  const rows = await query(sql);
  return rows.map(r => ({ champ_id: Number(r.champ_id) }));
}

/** Distinct item IDs (unnested). */
async function queryDistinctItems() {
  const sql = `
    SELECT DISTINCT unnest(items) AS item_id
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
    WHERE len(items) > 0
    ORDER BY item_id
  `;
  const rows = await query(sql);
  return rows.map(r => ({ item_id: Number(r.item_id) })).filter(r => r.item_id > 0);
}

/** Distinct augment IDs (unnested). */
async function queryDistinctAugments() {
  const sql = `
    SELECT DISTINCT unnest(augments) AS augment_id
    FROM read_parquet('${PARTICIPANTS_GLOB}', hive_partitioning = false)
    WHERE len(augments) > 0
    ORDER BY augment_id
  `;
  const rows = await query(sql);
  return rows.map(r => ({ augment_id: Number(r.augment_id) })).filter(r => r.augment_id > 0);
}

// ---------------------------------------------------------------------------
// In-memory index (kept for endpoints that still iterate raw rows)
// ---------------------------------------------------------------------------

function _emptyStore() {
  return {
    generatedAt: null,
    matches: [],
    summoners: [],
    matchesById: new Map(),
    summonersByPuuid: new Map(),
    participantsByMatchId: new Map(),
    participantsByPuuid: new Map(),
    participantsByChampId: new Map(),
    champStats: [],
    champStatsById: new Map(),
  };
}

function _buildIndexes(matchRows, participantRows, summonerRows, champStatRows, generatedAt) {
  const matchesById = new Map();
  for (const m of matchRows) matchesById.set(String(m.match_id), m);

  const summonersByPuuid = new Map();
  const summonersById = new Map();
  for (const s of summonerRows) {
    summonersByPuuid.set(String(s.puuid), s);
    summonersById.set(Number(s.summoner_id), s);
  }

  const participantsByMatchId = new Map();
  const participantsByPuuid = new Map();
  const participantsByChampId = new Map();

  for (const raw of participantRows) {
    const summonerId = Number(raw.summoner_id);
    const resolvedPuuid = summonersById.get(summonerId)?.puuid || String(summonerId);

    const p = {
      ...raw,
      id: `${raw.match_id}:${summonerId}`,
      match_id: String(raw.match_id),
      summoner_id: summonerId,
      puuid: resolvedPuuid,
      champ_id: Number(raw.champ_id),
      team_id: Number(raw.team_id),
      win: Boolean(raw.win),
      items: Array.isArray(raw.items) ? raw.items.map(Number).filter(id => id > 0) : [],
      augments: Array.isArray(raw.augments) ? raw.augments.map(Number).filter(id => id > 0) : [],
    };

    if (!participantsByMatchId.has(p.match_id)) participantsByMatchId.set(p.match_id, []);
    participantsByMatchId.get(p.match_id).push(p);

    if (!participantsByPuuid.has(p.puuid)) participantsByPuuid.set(p.puuid, []);
    participantsByPuuid.get(p.puuid).push(p);

    if (!participantsByChampId.has(p.champ_id)) participantsByChampId.set(p.champ_id, []);
    participantsByChampId.get(p.champ_id).push(p);
  }

  const champStatsById = new Map();
  for (const e of champStatRows) champStatsById.set(e.champ_id, e);

  return {
    generatedAt,
    matches: matchRows,
    summoners: summonerRows,
    matchesById,
    summonersByPuuid,
    summonersById,
    participantsByMatchId,
    participantsByPuuid,
    participantsByChampId,
    champStats: champStatRows,
    champStatsById,
  };
}

// ---------------------------------------------------------------------------
// Ingest – unchanged from parquet_reader.js (delegates to Python)
// ---------------------------------------------------------------------------

async function ingestMatchJsons(matchJsons) {
  if (!Array.isArray(matchJsons) || matchJsons.length === 0) return 0;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aram-ingest-'));
  try {
    matchJsons.forEach((mj, idx) => {
      fs.writeFileSync(path.join(tmpDir, `match_${idx}.json`), JSON.stringify(mj), 'utf-8');
    });

    const scriptPath = path.join(__dirname, 'injestion_to_parquet.py');
    const pythonBin = process.env.PYTHON_PATH || 'python';
    await execFileAsync(pythonBin, [scriptPath, tmpDir, '--repo', REPO_ROOT]);
    cachedManifestTime = null; // force DuckDB re-scan on next request
    return matchJsons.length;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

module.exports = {
  getStore,
  ingestMatchJsons,
  // Named query exports (used by index.js routes directly)
  queryChampionStats,
  queryChampionStatsById,
  queryChampionItemStats,
  queryChampionAugmentStats,
  queryChampionSynergies,
  queryChampionCounters,
  queryExplorerData,
  queryExplorerItems,
  queryExplorerAugments,
  queryExplorerGamesCount,
  queryDistinctChampions,
  queryDistinctItems,
  queryDistinctAugments,
  searchSummoners,
};
