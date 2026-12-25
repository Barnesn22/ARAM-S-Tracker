/**
 * src/api/db.js  –  Unified data access layer
 *
 * 1. In Electron desktop app: delegates queries to the main process via IPC.
 *    The main process runs @duckdb/node-api directly against local Parquet files.
 *
 * 2. In Browser / GitHub Pages (static mode or no server): delegates to DuckDB-Wasm.
 *    DuckDB-Wasm runs in a web worker in the browser and queries remote Parquet
 *    files using HTTP range requests.
 *
 * 3. In Browser dev mode with local Node server: falls back to REST API client.
 *
 * The React pages call this module directly and never need to know which
 * DuckDB engine is executing underneath.
 */

import apiClient from './client.js';
import { isStatic } from '../utils/staticMode.js';

const isElectron = () =>
  typeof window !== 'undefined' &&
  window.electronAPI != null &&
  window.electronAPI.db != null;

// Lazy-load duckdb-wasm module only when needed in browser
let _wasmModule = null;
async function getWasm() {
  if (!_wasmModule) {
    _wasmModule = await import('./duckdbWasm.js');
  }
  return _wasmModule;
}

export async function fetchManifest() {
  const wasm = await getWasm();
  return wasm.fetchManifest();
}

/** Warm the static profile search data in the background. */
export async function preloadProfileLookup() {
  if (isElectron()) return;
  if (!isStatic()) return;
  const wasm = await getWasm();
  await wasm.preloadProfileLookup();
}

// ---------------------------------------------------------------------------
// Champion stats  –  [{ champ_id, games, winrate, playrate }, …]
// ---------------------------------------------------------------------------
export async function getChampionStats({ patch } = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getChampionStats({ patch });
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getChampionStats({ patch });
  }
  // Try server first; fallback to wasm if server unavailable
  try {
    const url = patch ? `/api/stats/champions?patch=${patch}` : '/api/stats/champions';
    return await apiClient.request(url);
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getChampionStats({ patch });
  }
}

// ---------------------------------------------------------------------------
// Single champion stats  –  { champ_id, games, winrate, playrate } | null
// ---------------------------------------------------------------------------
export async function getChampionStatsById(champId, { patch } = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getChampionStatsById(champId, { patch });
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getChampionStatsById(champId, { patch });
  }
  try {
    return await apiClient.getChampionStatsById(champId);
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getChampionStatsById(champId, { patch });
  }
}

// ---------------------------------------------------------------------------
// Item win-rates for a champion  –  [{ item_id, games, winrate }, …]
// ---------------------------------------------------------------------------
export async function getChampionItemStats(champId, { patch, minGames = 20 } = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getChampionItemStats(champId, { patch, minGames });
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getChampionItemStats(champId, { patch, minGames });
  }
  try {
    const rows = await apiClient.getChampionItemStats(champId);
    return rows.map(r => ({ ...r, games: r.games_played ?? r.games }));
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getChampionItemStats(champId, { patch, minGames });
  }
}

// ---------------------------------------------------------------------------
// Augment win-rates for a champion  –  [{ augment_id, games, winrate }, …]
// ---------------------------------------------------------------------------
export async function getChampionAugmentStats(champId, { patch, minGames = 10 } = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getChampionAugmentStats(champId, { patch, minGames });
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getChampionAugmentStats(champId, { patch, minGames });
  }
  try {
    const rows = await apiClient.getChampionAugmentStats(champId);
    return rows.map(r => ({ ...r, games: r.games_played ?? r.games }));
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getChampionAugmentStats(champId, { patch, minGames });
  }
}

// ---------------------------------------------------------------------------
// Synergies  –  [{ champ_id, games, winrate }, …]
// ---------------------------------------------------------------------------
export async function getChampionSynergies(champId, { patch } = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getChampionSynergies(champId, { patch });
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getChampionSynergies(champId, { patch });
  }
  try {
    return await apiClient.getChampionSynergies(champId);
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getChampionSynergies(champId, { patch });
  }
}

// ---------------------------------------------------------------------------
// Counters  –  [{ champ_id, games, winrate }, …]
// ---------------------------------------------------------------------------
export async function getChampionCounters(champId, { patch } = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getChampionCounters(champId, { patch });
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getChampionCounters(champId, { patch });
  }
  try {
    return await apiClient.getChampionCounters(champId);
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getChampionCounters(champId, { patch });
  }
}

function rowsToMatches(rows, puuid) {
  const byMatch = new Map();
  for (const r of rows) {
    if (!byMatch.has(r.match_id)) byMatch.set(r.match_id, []);
    byMatch.get(r.match_id).push(r);
  }

  const norm = (p) => ({
    ...p,
    win: p.win ? 1 : 0,            // Parquet gives booleans; ProfilePage checks === 1
    items: p.items ?? [],
    augments: p.augments ?? [],
  });

  const matches = [];
  for (const [match_id, parts] of byMatch) {
    const me = parts.find(p => p.puuid === puuid);
    if (!me) continue;
    matches.push({
      match_id,
      game_creation: me.game_creation,   // now epoch ms, so the numeric sort works
      game_duration: me.game_duration,
      queue_type: me.game_mode,          // was me.queue_type
      player: norm(me),
      participants: parts.map(norm),
    });
  }
  return matches.sort((a, b) => b.game_creation - a.game_creation);
}

async function getSummonerMatchesRest(puuid) {
  // Move your existing dbGames + Promise.all transform block from ProfilePage here, unchanged,
  // and return the sorted, null-filtered array.
}

export async function getSummonerMatches(puuid) {
  if (isElectron()) {
    const rows = await window.electronAPI.db.getSummonerRows(puuid);
    return rowsToMatches(rows, puuid);
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return rowsToMatches(await wasm.getSummonerRows(puuid), puuid);
  }
  try {
    return await getSummonerMatchesRest(puuid);
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return rowsToMatches(await wasm.getSummonerRows(puuid), puuid);
  }
}

export async function searchSummoners(query) {
  if (isElectron()) return window.electronAPI.db.searchSummoners(query);
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.searchSummoners(query);
  }
  try {
    return await apiClient.searchSummoners(query);
  } catch (err) {
    console.warn('Summoner search API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.searchSummoners(query);
  }
}

// ---------------------------------------------------------------------------
// Data Explorer queries
// ---------------------------------------------------------------------------

export async function getChampions() {
  if (isElectron()) {
    return window.electronAPI.db.getChampions();
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getChampions();
  }
  try {
    return await apiClient.getChampions();
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getChampions();
  }
}

export async function getItems() {
  if (isElectron()) {
    return window.electronAPI.db.getItems();
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getItems();
  }
  try {
    return await apiClient.getItems();
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getItems();
  }
}

export async function getAugments() {
  if (isElectron()) {
    return window.electronAPI.db.getAugments();
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getAugments();
  }
  try {
    return await apiClient.getAugments();
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getAugments();
  }
}

export async function getExplorerData(filters = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getExplorerData(filters);
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getExplorerData(filters);
  }
  try {
    return await apiClient.getExplorerData(filters);
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getExplorerData(filters);
  }
}

export async function getExplorerItems(champId, filters = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getExplorerItems(champId, filters);
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getExplorerItems(champId, filters);
  }
  try {
    return await apiClient.getExplorerItems(champId, filters);
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getExplorerItems(champId, filters);
  }
}

export async function getExplorerAugments(champId, filters = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getExplorerAugments(champId, filters);
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getExplorerAugments(champId, filters);
  }
  try {
    return await apiClient.getExplorerAugments(champId, filters);
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getExplorerAugments(champId, filters);
  }
}

export async function getExplorerGamesCount(filters = {}) {
  if (isElectron()) {
    return window.electronAPI.db.getExplorerGamesCount(filters);
  }
  if (isStatic()) {
    const wasm = await getWasm();
    return wasm.getExplorerGamesCount(filters);
  }
  try {
    return await apiClient.getExplorerGamesCount(filters);
  } catch (err) {
    console.warn('REST API failed, falling back to DuckDB-Wasm:', err);
    const wasm = await getWasm();
    return wasm.getExplorerGamesCount(filters);
  }
}
