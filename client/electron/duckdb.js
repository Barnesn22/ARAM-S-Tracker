'use strict';
/**
 * electron/duckdb.js
 *
 * Singleton DuckDB connection for the Electron main process.
 * Runs against the repo's /data Parquet files.
 * All query functions return plain JSON-serializable objects
 * (BigInt values are converted with Number() via getRowObjectsJson).
 */

import { DuckDBInstance } from '@duckdb/node-api';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

// Resolve the data dir relative to the electron/ folder → …/data
const DATA_DIR = path.join(__dirname, '..', '..', 'data');

// Forward-slash versions for DuckDB SQL (required on Windows too)
const P_GLOB = DATA_DIR.replace(/\\/g, '/') + '/participants/*/*.parquet';
const M_GLOB = DATA_DIR.replace(/\\/g, '/') + '/matches/*/*.parquet';
const S_FILE = DATA_DIR.replace(/\\/g, '/') + '/summoners.parquet';

let _connPromise = null;

async function getConn() {
  if (_connPromise) return _connPromise;
  _connPromise = (async () => {
    const instance = await DuckDBInstance.create(':memory:');
    return instance.connect();
  })();
  return _connPromise;
}

async function run(sql, params = {}) {
  const conn = await getConn();
  const reader = await conn.runAndReadAll(sql, params);
  return reader.getRowObjectsJson();
}

// ---------------------------------------------------------------------------
// Named query functions – called from main.js ipcMain handlers
// ---------------------------------------------------------------------------

export async function getChampionStats({ patch } = {}) {
  const where = patch ? `WHERE patch = '${patch}'` : '';
  const rows = await run(`
    SELECT
      champ_id,
      count(*)        AS games,
      avg(win::INT)   AS winrate,
      count(*) * 1.0 / sum(count(*)) OVER () AS playrate
    FROM read_parquet('${P_GLOB}', hive_partitioning = false)
    ${where}
    GROUP BY champ_id
    ORDER BY games DESC
  `);
  return rows.map(r => ({
    champ_id: Number(r.champ_id),
    games:    Number(r.games),
    winrate:  Number(r.winrate),
    playrate: Number(r.playrate),
  }));
}

export async function getChampionStatsById(champId, { patch } = {}) {
  const extra = patch ? `AND patch = '${patch}'` : '';
  const rows = await run(`
    SELECT
      champ_id,
      count(*)      AS games,
      avg(win::INT) AS winrate,
      count(*) * 1.0 / (SELECT count(*) FROM read_parquet('${P_GLOB}', hive_partitioning = false)${patch ? ` WHERE patch = '${patch}'` : ''}) AS playrate
    FROM read_parquet('${P_GLOB}', hive_partitioning = false)
    WHERE champ_id = ${Number(champId)} ${extra}
    GROUP BY champ_id
  `);
  if (!rows.length) return null;
  const r = rows[0];
  return { champ_id: Number(r.champ_id), games: Number(r.games), winrate: Number(r.winrate), playrate: Number(r.playrate) };
}

export async function getChampionItemStats(champId, { patch, minGames = 20 } = {}) {
  const extra = patch ? `AND patch = '${patch}'` : '';
  const rows = await run(`
    SELECT item_id, count(*) AS games, avg(win::INT) AS winrate
    FROM (
      SELECT unnest(items) AS item_id, win, patch
      FROM read_parquet('${P_GLOB}', hive_partitioning = false)
      WHERE champ_id = ${Number(champId)} ${extra}
    )
    WHERE item_id > 0
    GROUP BY item_id
    HAVING count(*) >= ${minGames}
    ORDER BY games DESC
  `);
  return rows.map(r => ({ item_id: Number(r.item_id), games: Number(r.games), winrate: Number(r.winrate) }));
}

export async function getChampionAugmentStats(champId, { patch, minGames = 10 } = {}) {
  const extra = patch ? `AND patch = '${patch}'` : '';
  const rows = await run(`
    WITH champion_games AS (
      SELECT count(*) AS total_games
      FROM read_parquet('${P_GLOB}', hive_partitioning = false)
      WHERE champ_id = ${Number(champId)} ${extra}
    ), augment_games AS (
      SELECT augment_id, count(*) AS games, avg(win::INT) AS winrate
      FROM (
        SELECT unnest(augments) AS augment_id, win, patch
        FROM read_parquet('${P_GLOB}', hive_partitioning = false)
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
  return rows.map(r => ({ augment_id: Number(r.augment_id), games: Number(r.games), winrate: Number(r.winrate), playrate: Number(r.playrate) }));
}

export async function getChampionSynergies(champId, { patch } = {}) {
  const extra = patch ? `AND a.patch = '${patch}'` : '';
  const rows = await run(`
    SELECT b.champ_id AS champ_id, count(*) AS games, avg(b.win::INT) AS winrate
    FROM read_parquet('${P_GLOB}', hive_partitioning = false) a
    JOIN read_parquet('${P_GLOB}', hive_partitioning = false) b
      ON a.match_id = b.match_id AND a.team_id = b.team_id AND a.summoner_id <> b.summoner_id
    WHERE a.champ_id = ${Number(champId)} ${extra}
    GROUP BY b.champ_id ORDER BY games DESC LIMIT 20
  `);
  return rows.map(r => ({ champ_id: Number(r.champ_id), games: Number(r.games), winrate: Number(r.winrate) }));
}

export async function getChampionCounters(champId, { patch } = {}) {
  const extra = patch ? `AND a.patch = '${patch}'` : '';
  const rows = await run(`
    SELECT b.champ_id AS champ_id, count(*) AS games, avg((NOT a.win)::INT) AS winrate
    FROM read_parquet('${P_GLOB}', hive_partitioning = false) a
    JOIN read_parquet('${P_GLOB}', hive_partitioning = false) b
      ON a.match_id = b.match_id AND a.team_id <> b.team_id
    WHERE a.champ_id = ${Number(champId)} ${extra}
    GROUP BY b.champ_id ORDER BY games DESC LIMIT 20
  `);
  return rows.map(r => ({ champ_id: Number(r.champ_id), games: Number(r.games), winrate: Number(r.winrate) }));
}

export async function getSummonerRows(puuid) {
  const rows = await run(`
    WITH me AS (
      SELECT summoner_id
      FROM read_parquet('${S_FILE}')
      WHERE puuid = $puuid
    ),
    my_matches AS (
      SELECT DISTINCT match_id
      FROM read_parquet('${P_GLOB}', hive_partitioning = false)
      WHERE summoner_id IN (SELECT summoner_id FROM me)
    )
    SELECT
      p.*,
      s.puuid,
      s.summoner_name,
      s.tagline,
      CAST(epoch(m.game_creation) * 1000 AS BIGINT) AS game_creation,
      m.game_duration,
      m.game_mode
    FROM read_parquet('${P_GLOB}', hive_partitioning = false) p
    JOIN my_matches mm ON mm.match_id = p.match_id
    LEFT JOIN read_parquet('${M_GLOB}', hive_partitioning = false) m
      ON m.match_id = p.match_id
    LEFT JOIN read_parquet('${S_FILE}') s
      ON s.summoner_id = p.summoner_id
    WHERE m.game_mode = 2400
    QUALIFY ROW_NUMBER() OVER (PARTITION BY p.match_id, p.summoner_id) = 1
  `, { puuid });

  const num = (v) => (v == null ? v : Number(v));
  const list = (v) => (Array.isArray(v) ? v.map(Number) : []);

  return rows.map(r => ({
    ...r,
    team_id:            num(r.team_id),
    champ_id:           num(r.champ_id),
    kills:              num(r.kills),
    deaths:             num(r.deaths),
    assists:            num(r.assists),
    pentakills:         num(r.pentakills),
    gold_earned:        num(r.gold_earned),
    total_damage_dealt: num(r.total_damage_dealt),
    game_creation:      num(r.game_creation),
    game_duration:      num(r.game_duration),
    game_mode:          num(r.game_mode),
    items:              list(r.items),
    augments:           list(r.augments),
  }));
}

export async function searchSummoners(searchTerm, limit = 5) {
  const term = String(searchTerm || '').trim();
  if (term.length < 2 || !fs.existsSync(S_FILE.replace(/\//g, path.sep))) return [];
  const safe = term.replace(/'/g, "''").toLowerCase();
  const safeLimit = Math.max(1, Math.min(Number(limit) || 5, 10));
  return run(`
    SELECT puuid, summoner_name, tagline, region
    FROM read_parquet('${S_FILE}')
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
}

// ---------------------------------------------------------------------------
// Data Explorer queries
// ---------------------------------------------------------------------------

export async function getChampions() {
  const rows = await run(`
    SELECT DISTINCT champ_id
    FROM read_parquet('${P_GLOB}', hive_partitioning = false)
    ORDER BY champ_id
  `);
  return rows.map(r => ({ champ_id: Number(r.champ_id) }));
}

export async function getItems() {
  const rows = await run(`
    SELECT DISTINCT item_id
    FROM (
      SELECT unnest(items) AS item_id
      FROM read_parquet('${P_GLOB}', hive_partitioning = false)
    )
    WHERE item_id > 0
    ORDER BY item_id
  `);
  return rows.map(r => ({ item_id: Number(r.item_id) }));
}

export async function getAugments() {
  const rows = await run(`
    SELECT DISTINCT augment_id
    FROM (
      SELECT unnest(augments) AS augment_id
      FROM read_parquet('${P_GLOB}', hive_partitioning = false)
    )
    WHERE augment_id > 0
    ORDER BY augment_id
  `);
  return rows.map(r => ({ augment_id: Number(r.augment_id) }));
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

  if (champs.length === 0) {
    const conds = buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments);
    if (excludeChamps.length > 0) conds.push(`p.champ_id NOT IN (${excludeChamps.join(', ')})`);
    const rows = await run(`
      WITH baseline AS (
        SELECT champ_id, avg(win::INT) AS base_winrate
        FROM read_parquet('${P_GLOB}', hive_partitioning = false)
        GROUP BY champ_id
      )
      SELECT p.champ_id AS key, count(*) AS games, avg(p.win::INT) AS winrate,
             avg(p.win::INT) - b.base_winrate AS delta
      FROM read_parquet('${P_GLOB}', hive_partitioning = false) p
      JOIN baseline b ON b.champ_id = p.champ_id
      WHERE ${conds.join(' AND ')}
      GROUP BY p.champ_id, b.base_winrate
      ORDER BY games DESC
    `);
    return rows.map(r => ({ key: Number(r.key), games: Number(r.games), winrate: Number(r.winrate), delta: Number(r.delta) }));
  }

  const teamCtes = champs.map((c, idx) => {
    const extra = idx === 0 ? buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments) : [];
    const where = [`p.champ_id = ${c}`, ...extra].join(' AND ');
    return `c${idx} AS (SELECT DISTINCT match_id, team_id FROM read_parquet('${P_GLOB}', hive_partitioning = false) p WHERE ${where})`;
  });
  const joins = champs.slice(1).map((_, idx) =>
    `JOIN c${idx + 1} ON c0.match_id = c${idx + 1}.match_id AND c0.team_id = c${idx + 1}.team_id`
  ).join('\n      ');
  const excludedIds = [...champs, ...excludeChamps];

  const rows = await run(`
    WITH ${teamCtes.join(',\n    ')},
    matching_teams AS (
      SELECT c0.match_id, c0.team_id
      FROM c0
      ${joins}
    ),
    baseline AS (
      SELECT champ_id, avg(win::INT) AS base_winrate
      FROM read_parquet('${P_GLOB}', hive_partitioning = false)
      GROUP BY champ_id
    )
    SELECT p.champ_id AS key, count(*) AS games, avg(p.win::INT) AS winrate,
           avg(p.win::INT) - b.base_winrate AS delta
    FROM read_parquet('${P_GLOB}', hive_partitioning = false) p
    JOIN matching_teams mt ON mt.match_id = p.match_id AND mt.team_id = p.team_id
    JOIN baseline b ON b.champ_id = p.champ_id
    WHERE p.champ_id NOT IN (${excludedIds.join(', ')})
    GROUP BY p.champ_id, b.base_winrate
    ORDER BY games DESC
  `);
  return rows.map(r => ({ key: Number(r.key), games: Number(r.games), winrate: Number(r.winrate), delta: Number(r.delta) }));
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
  const rows = await run(`
    WITH baseline AS (
      SELECT item_id, avg(win::INT) AS base_winrate
      FROM (
        SELECT unnest(items) AS item_id, win
        FROM read_parquet('${P_GLOB}', hive_partitioning = false)
      )
      WHERE item_id > 0
      GROUP BY item_id
    ),
    filtered AS (
      SELECT item_id, count(*) AS games, avg(win::INT) AS winrate
      FROM (
        SELECT unnest(p.items) AS item_id, p.win
        FROM read_parquet('${P_GLOB}', hive_partitioning = false) p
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
  return rows.map(r => ({ key: Number(r.key), games: Number(r.games), winrate: Number(r.winrate), delta: Number(r.delta) }));
}

export async function getExplorerAugments(champId, filters = {}) {
  const { items, augments, excludeChamps, excludeItems, excludeAugments } = buildExplorerWhere(filters);
  const conds = [`p.champ_id = ${Number(champId)}`, ...buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments)];
  if (excludeChamps.length > 0) conds.push(`p.champ_id NOT IN (${excludeChamps.join(', ')})`);
  const rows = await run(`
    WITH baseline AS (
      SELECT augment_id, avg(win::INT) AS base_winrate
      FROM (
        SELECT unnest(augments) AS augment_id, win
        FROM read_parquet('${P_GLOB}', hive_partitioning = false)
      )
      WHERE augment_id > 0
      GROUP BY augment_id
    ),
    filtered AS (
      SELECT augment_id, count(*) AS games, avg(win::INT) AS winrate
      FROM (
        SELECT unnest(p.augments) AS augment_id, p.win
        FROM read_parquet('${P_GLOB}', hive_partitioning = false) p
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
  return rows.map(r => ({ key: Number(r.key), games: Number(r.games), winrate: Number(r.winrate), delta: Number(r.delta) }));
}

export async function getExplorerGamesCount(filters = {}) {
  const { champs, items, augments, excludeChamps, excludeItems, excludeAugments } = buildExplorerWhere(filters);
  if (
    champs.length === 0 && items.length === 0 && augments.length === 0 &&
    excludeChamps.length === 0 && excludeItems.length === 0 && excludeAugments.length === 0
  ) {
    return { total_games: 0 };
  }

  if (champs.length === 0) {
    const conds = buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments);
    if (excludeChamps.length > 0) conds.push(`p.champ_id NOT IN (${excludeChamps.join(', ')})`);
    const rows = await run(`
      SELECT count(DISTINCT match_id) AS total_games
      FROM read_parquet('${P_GLOB}', hive_partitioning = false) p
      WHERE ${conds.join(' AND ')}
    `);
    return { total_games: Number(rows[0]?.total_games ?? 0) };
  }

  const teamCtes = champs.map((c, idx) => {
    const extra = idx === 0 ? buildItemAugmentConditions('p', items, augments, excludeItems, excludeAugments) : [];
    const where = [`p.champ_id = ${c}`, ...extra].join(' AND ');
    return `c${idx} AS (SELECT DISTINCT match_id, team_id FROM read_parquet('${P_GLOB}', hive_partitioning = false) p WHERE ${where})`;
  });
  const joins = champs.slice(1).map((_, idx) =>
    `JOIN c${idx + 1} ON c0.match_id = c${idx + 1}.match_id AND c0.team_id = c${idx + 1}.team_id`
  ).join('\n      ');
  const excludedIds = [...champs, ...excludeChamps];

  const rows = await run(`
    WITH ${teamCtes.join(',\n    ')}
    SELECT count(*) AS total_games
    FROM c0
    ${joins}
  `);
  return { total_games: Number(rows[0]?.total_games ?? 0) };
}

// ---------------------------------------------------------------------------
// LCU Match History -> Parquet ingestion
// ---------------------------------------------------------------------------

function esc(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

export async function ingestLcuMatches(lcuResponse, fetchMatchDetails = null) {
  const summaryGames = Array.isArray(lcuResponse)
    ? lcuResponse
    : lcuResponse?.games?.games || lcuResponse?.games || [];

  console.log(`[DuckDB] ingestLcuMatches: received ${summaryGames.length} summary games`);
  if (!summaryGames.length) return { added: 0 };

  const conn = await getConn();

  // Check existing match_ids
  const existingRows = await run(`SELECT match_id FROM read_parquet('${M_GLOB}', hive_partitioning = false)`);
  const existingMatchIds = new Set(existingRows.map(r => String(r.match_id)));

  // Filter to only new ARAM Mayhem (queueId 2400) games, then fetch full 10-participant match details if available
  const newSummaryGames = summaryGames.filter(g => {
    if (Number(g.queueId) !== 2400) return false;
    return !existingMatchIds.has(String(g.gameId));
  });

  console.log(`[DuckDB] ingestLcuMatches: ${newSummaryGames.length} new games (existing=${existingMatchIds.size})`);
  if (!newSummaryGames.length) return { added: 0 };

  const games = fetchMatchDetails
  ? await Promise.all(
      newSummaryGames.map(async g => {
        try {
          const full = await fetchMatchDetails(g.gameId);
          if (full && full.participants) {
            return {
              ...full,
              gameId: g.gameId,
              platformId: g.platformId || full.platformId,
              queueId: g.queueId ?? full.queueId,
              gameCreation: full.gameCreation ?? g.gameCreation,
            };
          }
          return g;
        } catch (err) {
          console.warn(`[DuckDB] fetchMatchDetails failed for ${g.gameId}:`, err?.message || err);
          return g;
        }
      })
    )
  : newSummaryGames;

  // Load existing summoners map (puuid -> summoner_id)
  const summonerRows = await run(`SELECT summoner_id, puuid FROM read_parquet('${S_FILE}')`);
  const puuidToId = new Map();
  let maxSummonerId = 0;
  for (const r of summonerRows) {
    const id = Number(r.summoner_id);
    if (id > maxSummonerId) maxSummonerId = id;
    if (r.puuid) puuidToId.set(String(r.puuid), id);
  }

  const newMatches = [];
  const newParticipants = [];
  const newSummoners = [];

  for (const g of games) {
    const region = g.platformId || 'NA1';
    const matchId = String(g.gameId);
    if (existingMatchIds.has(matchId)) continue;
    existingMatchIds.add(matchId);

    const versionParts = String(g.gameVersion || '16.23').split('.');
    const patch = versionParts.length >= 2 ? `${versionParts[0]}.${versionParts[1]}` : '16.23';
    const creationDate = new Date(g.gameCreation || Date.now());
    const creationIso = creationDate.toISOString();
    const gameDate = creationIso.slice(0, 10);
    const ingestedAt = new Date().toISOString();

    newMatches.push({
      match_id: matchId,
      region,
      patch,
      game_creation: creationIso,
      game_date: gameDate,
      game_duration: Number(g.gameDuration || 0),
      game_mode: Number(g.queueId || 450),
      ingested_at: ingestedAt,
    });
    
    console.log(newMatches.length)

    const idMap = new Map();
    for (const ident of g.participantIdentities || []) {
      idMap.set(ident.participantId, ident.player || {});
    }

    for (const p of g.participants || []) {
      const player = idMap.get(p.participantId) || {};
      const puuid = player.puuid ? String(player.puuid) : null;
      let summonerId = puuid ? puuidToId.get(puuid) : null;
      if (!summonerId) {
        maxSummonerId += 1;
        summonerId = maxSummonerId;
        if (puuid) {
          puuidToId.set(puuid, summonerId);
          newSummoners.push({
            summoner_id: summonerId,
            puuid,
            summoner_name: player.gameName || player.summonerName || '',
            tagline: player.tagLine || '',
            region,
            updated_at: ingestedAt,
          });
        }
      }

      const s = p.stats || {};
      const items = [s.item0, s.item1, s.item2, s.item3, s.item4, s.item5]
        .map(v => Number(v || 0))
        .filter(v => v > 0);
      const augments = [s.playerAugment1, s.playerAugment2, s.playerAugment3, s.playerAugment4]
        .map(v => Number(v || 0))
        .filter(v => v > 0);

      newParticipants.push({
        match_id: matchId,
        summoner_id: summonerId,
        patch,
        game_date: gameDate,
        champ_id: Number(p.championId || 0),
        team_id: Number(p.teamId || 100),
        win: Boolean(s.win),
        kills: Number(s.kills || 0),
        deaths: Number(s.deaths || 0),
        assists: Number(s.assists || 0),
        pentakills: Number(s.pentaKills || 0),
        total_damage_dealt: Number(s.totalDamageDealtToChampions || 0),
        magic_damage: Number(s.magicDamageDealtToChampions || 0),
        physical_damage: Number(s.physicalDamageDealtToChampions || 0),
        true_damage_dealt: Number(s.trueDamageDealtToChampions || 0),
        total_damage_taken: Number(s.totalDamageTaken || 0),
        damage_self_mitigated: Number(s.damageSelfMitigated || 0),
        damage_to_objectives: Number(s.damageDealtToObjectives || 0),
        gold_earned: Number(s.goldEarned || 0),
        total_heal: Number(s.totalHeal || 0),
        time_cc_others: Number(s.timeCCingOthers || 0),
        items,
        augments,
      });
    }
  }

  if (newMatches.length === 0) return { added: 0 };

  // Append new summoners if any
  if (newSummoners.length > 0) {
    const sumValues = newSummoners
      .map(s => `(${s.summoner_id}::BIGINT, ${esc(s.puuid)}, ${esc(s.summoner_name)}, ${esc(s.tagline)}, ${esc(s.region)}, ${esc(s.updated_at)}::TIMESTAMPTZ)`)
      .join(',\n');
    const tmpSummoners = S_FILE + '.tmp';
    await conn.run(`
      COPY (
        SELECT * FROM read_parquet('${S_FILE}')
        UNION ALL
        SELECT * FROM (VALUES ${sumValues}) AS t(summoner_id, puuid, summoner_name, tagline, region, updated_at)
      ) TO '${tmpSummoners}' (FORMAT PARQUET)
    `);
    fs.renameSync(tmpSummoners, S_FILE);
  }

  // Group matches and participants by patch
  const patches = [...new Set(newMatches.map(m => m.patch))];
  for (const patch of patches) {
    const pMatches = newMatches.filter(m => m.patch === patch);
    const mDir = path.join(DATA_DIR, 'matches', `patch=${patch}`);
    fs.mkdirSync(mDir, { recursive: true });
    const mFile = path.join(mDir, 'data.parquet').replace(/\\/g, '/');
    const mTmp = mFile + '.tmp';

    const mValues = pMatches
      .map(m => `(${esc(m.match_id)}, ${esc(m.region)}, ${esc(m.patch)}, ${esc(m.game_creation)}::TIMESTAMPTZ, ${esc(m.game_date)}::DATE, ${m.game_duration}::INTEGER, ${m.game_mode}::INTEGER, ${esc(m.ingested_at)}::TIMESTAMPTZ)`)
      .join(',\n');

    const mNewSelect = `SELECT * FROM (VALUES ${mValues}) AS t(match_id, region, patch, game_creation, game_date, game_duration, game_mode, ingested_at)`;
    const mQuery = fs.existsSync(mFile)
      ? `SELECT * FROM read_parquet('${mFile}') UNION ALL ${mNewSelect}`
      : mNewSelect;
    await conn.run(`COPY (${mQuery}) TO '${mTmp}' (FORMAT PARQUET)`);
    fs.renameSync(mTmp, mFile);

    const pParts = newParticipants.filter(p => p.patch === patch);
    if (pParts.length > 0) {
      const pDir = path.join(DATA_DIR, 'participants', `patch=${patch}`);
      fs.mkdirSync(pDir, { recursive: true });
      const pFile = path.join(pDir, 'data.parquet').replace(/\\/g, '/');
      const pTmp = pFile + '.tmp';

      const pValues = pParts
        .map(p => `(${esc(p.match_id)}, ${p.summoner_id}::BIGINT, ${esc(p.patch)}, ${esc(p.game_date)}::DATE, ${p.champ_id}::INTEGER, ${p.team_id}::SMALLINT, ${p.win}::BOOLEAN, ${p.kills}::SMALLINT, ${p.deaths}::SMALLINT, ${p.assists}::SMALLINT, ${p.pentakills}::SMALLINT, ${p.total_damage_dealt}::INTEGER, ${p.magic_damage}::INTEGER, ${p.physical_damage}::INTEGER, ${p.true_damage_dealt}::INTEGER, ${p.total_damage_taken}::INTEGER, ${p.damage_self_mitigated}::INTEGER, ${p.damage_to_objectives}::INTEGER, ${p.gold_earned}::INTEGER, ${p.total_heal}::INTEGER, ${p.time_cc_others}::FLOAT, [${p.items.join(',')}]::INTEGER[], [${p.augments.join(',')}]::INTEGER[])`)
        .join(',\n');

      const pNewSelect = `SELECT * FROM (VALUES ${pValues}) AS t(match_id, summoner_id, patch, game_date, champ_id, team_id, win, kills, deaths, assists, pentakills, total_damage_dealt, magic_damage, physical_damage, true_damage_dealt, total_damage_taken, damage_self_mitigated, damage_to_objectives, gold_earned, total_heal, time_cc_others, items, augments)`;
      const pQuery = fs.existsSync(pFile)
        ? `SELECT * FROM read_parquet('${pFile}') UNION ALL ${pNewSelect}`
        : pNewSelect;
      await conn.run(`COPY (${pQuery}) TO '${pTmp}' (FORMAT PARQUET)`);
      fs.renameSync(pTmp, pFile);
    }
  }

  return { added: newMatches.length };
}
