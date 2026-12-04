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
    SELECT augment_id, count(*) AS games, avg(win::INT) AS winrate
    FROM (
      SELECT unnest(augments) AS augment_id, win, patch
      FROM read_parquet('${P_GLOB}', hive_partitioning = false)
      WHERE champ_id = ${Number(champId)} ${extra}
    )
    WHERE augment_id > 0
    GROUP BY augment_id
    HAVING count(*) >= ${minGames}
    ORDER BY games DESC
  `);
  return rows.map(r => ({ augment_id: Number(r.augment_id), games: Number(r.games), winrate: Number(r.winrate) }));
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