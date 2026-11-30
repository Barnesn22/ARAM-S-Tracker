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

export { fetchManifest } from './duckdbWasm.js';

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
