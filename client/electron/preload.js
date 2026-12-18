const { contextBridge, ipcRenderer } = require("electron");

console.log("Preload script loaded!"); // Debug

contextBridge.exposeInMainWorld("electronAPI", {
  loadMissions: () => ipcRenderer.invoke("load-missions"),
  saveMissions: (missions) => ipcRenderer.invoke("save-missions", missions),
  minimize: () => ipcRenderer.send("window-minimize"),
  maximize: () => ipcRenderer.send("window-maximize"),
  close: () => ipcRenderer.send("window-close"),
  getChampSelect: () => ipcRenderer.invoke("get-champ-select"),
  getPlayerChallenges: () => ipcRenderer.invoke("get-player-challenges"),
  getGamePhase: () => ipcRenderer.invoke("get-game-phase"),
  getInitialChamps: () => ipcRenderer.invoke("get-initial-champs"),
  getMySelection: () => ipcRenderer.invoke("get-my-selection"),
  getGameSession: () => ipcRenderer.invoke("get-game-session"),
  getCurrentSummoner: () => ipcRenderer.invoke("get-current-summoner"),
  getGameEvents: () => ipcRenderer.invoke("get-game-events"),
  getName: (puuid) => ipcRenderer.invoke("get-name", puuid),
  getPlayerList: () => ipcRenderer.invoke("get-player-list"),
  checkForUpdates: () => ipcRenderer.invoke("check-for-updates"),
  downloadUpdate: () => ipcRenderer.invoke("download-update"),
  onUpdateStatus: (callback) => ipcRenderer.on('update-status', (event, data) => callback(data)),
  removeUpdateListener: () => ipcRenderer.removeAllListeners('update-status'),
  fetchSummonerInfo: (gameName, tagLine) => ipcRenderer.invoke("fetch-summoner-info", gameName, tagLine),
  fetchMatchHistory: (puuid, numMatches) => ipcRenderer.invoke("fetch-match-history", puuid, numMatches),
  // Environment variables
  getEnvVar: (key) => process.env[key] || null,
  // Zoom controls
  zoomIn: () => ipcRenderer.send("zoom-in"),
  zoomOut: () => ipcRenderer.send("zoom-out"),
  zoomReset: () => ipcRenderer.send("zoom-reset"),
  // DuckDB stat queries (Electron only – in browser mode db.js calls the server)
  db: {
    getChampionStats:        (opts)          => ipcRenderer.invoke('db:champion-stats', opts),
    getChampionStatsById:    (champId, opts) => ipcRenderer.invoke('db:champion-stats-by-id', champId, opts),
    getChampionItemStats:    (champId, opts) => ipcRenderer.invoke('db:champion-item-stats', champId, opts),
    getChampionAugmentStats: (champId, opts) => ipcRenderer.invoke('db:champion-augment-stats', champId, opts),
    getChampionSynergies:    (champId, opts) => ipcRenderer.invoke('db:champion-synergies', champId, opts),
    getChampionCounters:     (champId, opts) => ipcRenderer.invoke('db:champion-counters', champId, opts),
    getSummonerRows: (puuid) => ipcRenderer.invoke('db:summoner-rows', puuid),
    searchSummoners: (query) => ipcRenderer.invoke('db:search-summoners', query),
    getChampions:            ()               => ipcRenderer.invoke('db:champions'),
    getItems:                ()               => ipcRenderer.invoke('db:items'),
    getAugments:             ()               => ipcRenderer.invoke('db:augments'),
    getExplorerData:         (filters)        => ipcRenderer.invoke('db:explorer-data', filters),
    getExplorerItems:        (champId, filters) => ipcRenderer.invoke('db:explorer-items', champId, filters),
    getExplorerAugments:     (champId, filters) => ipcRenderer.invoke('db:explorer-augments', champId, filters),
    getExplorerGamesCount:   (filters)        => ipcRenderer.invoke('db:explorer-games-count', filters),
    ingestLcuMatches:        (lcuResponse)    => ipcRenderer.invoke('db:ingest-lcu-matches', lcuResponse),
  },
});

