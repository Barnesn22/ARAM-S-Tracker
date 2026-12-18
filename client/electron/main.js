import { app, BrowserWindow, screen, ipcMain } from "electron";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as lcuService from "./lcuService.js";
import pkg from 'electron-updater'
import log from 'electron-log'
import dotenv from 'dotenv'
import * as db from './duckdb.js';
const { autoUpdater } = pkg;

// Compute __dirname manually
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from .env file
dotenv.config({ path: path.join(__dirname, '..', '.env') });

autoUpdater.logger = log;
autoUpdater.logger.transports.file.level = 'info';
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;

let win;

// Where the JSON file will live
const dataPath = path.join(app.getPath("userData"), "missions.json");

// Read file
function readMissions() {
  try {
    const data = fs.readFileSync(dataPath, "utf-8");
    return JSON.parse(data);
  } catch (err) {
    return {}; // return empty object if file doesn't exist
  }
}

// Write file
function writeMissions(missions) {
  fs.writeFileSync(dataPath, JSON.stringify(missions, null, 2), "utf-8");
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    x: 0,
    y: 0,
    width,
    height,
    frame: false,
    icon: path.join(__dirname, "..", "build", "favicon.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"), // __dirname points to electron/, // Must point to preload
      contextIsolation: true, // Important for security
      nodeIntegration: false, // Must be false
    },
  });

  // Set initial zoom level to 1.0 (100%)
  win.webContents.setZoomLevel(0);

  if (app.isPackaged) {
    const indexPath = path.join(app.getAppPath(), "dist-vite", "index.html");
    win.loadFile(indexPath);
  } else {
    // When running via `npm start` (electron . without packaging),
    // load from the local dist-vite build. Fall back to Vite dev server
    // if the build doesn't exist (i.e. developer is running `npm run dev`).
    const distIndex = path.join(__dirname, "..", "dist-vite", "index.html");
    if (fs.existsSync(distIndex)) {
      win.loadFile(distIndex);
    } else {
      win.loadURL("http://localhost:5173");
    }
  }
}

app.whenReady().then(() => {
  createWindow();
  
  // Add keyboard shortcuts for zoom
  app.on('browser-window-focus', () => {
    if (win) {
      win.webContents.on('before-input-event', (event, input) => {
        // Check for Ctrl+Plus or Ctrl+Minus for zoom
        if (input.control || input.meta) {
          if (input.key === '+' || input.key === '=') {
            // Zoom in
            const currentZoom = win.webContents.getZoomLevel();
            win.webContents.setZoomLevel(currentZoom + 0.5);
            event.preventDefault();
          } else if (input.key === '-') {
            // Zoom out
            const currentZoom = win.webContents.getZoomLevel();
            win.webContents.setZoomLevel(currentZoom - 0.5);
            event.preventDefault();
          } else if (input.key === '0') {
            // Reset zoom to 100%
            win.webContents.setZoomLevel(0);
            event.preventDefault();
          }
        }
      });
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

ipcMain.handle("load-missions", () => {
  return readMissions();
});

ipcMain.handle("save-missions", (event, missions) => {
  writeMissions(missions);
  return true;
});

ipcMain.on("window-minimize", () => {
  if (win) win.minimize();
});

ipcMain.on("window-maximize", () => {
  if (win) win.isMaximized() ? win.unmaximize() : win.maximize();
});

ipcMain.on("window-close", () => {
  if (win) win.close();
});

// Zoom controls
ipcMain.on("zoom-in", () => {
  if (win) {
    const currentZoom = win.webContents.getZoomLevel();
    win.webContents.setZoomLevel(currentZoom + 0.5);
  }
});

ipcMain.on("zoom-out", () => {
  if (win) {
    const currentZoom = win.webContents.getZoomLevel();
    win.webContents.setZoomLevel(currentZoom - 0.5);
  }
});

ipcMain.on("zoom-reset", () => {
  if (win) {
    win.webContents.setZoomLevel(0);
  }
});

ipcMain.handle("get-champ-select", async () => {
  return await lcuService.getChampSelect();
});

ipcMain.handle("get-game-phase", async () => {
  return await lcuService.getGamePhase();
});

ipcMain.handle("get-player-challenges", async () => {
  return await lcuService.getPlayerChallenges();
});

ipcMain.handle("get-initial-champs", async () => {
  return await lcuService.getInitialChamps();
});

ipcMain.handle("get-my-selection", async () => {
  return await lcuService.getMySelection();
});

ipcMain.handle("get-game-session", async () => {
  return await lcuService.getGameSession();
});

ipcMain.handle("get-current-summoner", async () => {
  return await lcuService.getCurrentSummoner();
});

ipcMain.handle("get-game-events", async () => {
  return await lcuService.getGameEvents();
});

ipcMain.handle("get-player-list", async () => {
  return await lcuService.getPlayerList();
});

ipcMain.handle("get-name", async (event, puuid) => {
  return await lcuService.getName(puuid);
});

ipcMain.handle("fetch-summoner-info", async (event, gameName, tagLine) => {
  return await lcuService.fetchSummonerInfo(gameName, tagLine);
});

ipcMain.handle("fetch-match-history", async (event, puuid, numMatches) => {
  return await lcuService.fetchMatchHistory(puuid, numMatches);
});

// Auto Update on startup - check only, don't download
app.whenReady().then(() => {
  autoUpdater.checkForUpdates();
});

// ---- DuckDB stat IPC handlers ----
ipcMain.handle('db:champion-stats',         (_e, opts) => db.getChampionStats(opts));
ipcMain.handle('db:champion-stats-by-id',   (_e, champId, opts) => db.getChampionStatsById(champId, opts));
ipcMain.handle('db:champion-item-stats',    (_e, champId, opts) => db.getChampionItemStats(champId, opts));
ipcMain.handle('db:champion-augment-stats', (_e, champId, opts) => db.getChampionAugmentStats(champId, opts));
ipcMain.handle('db:champion-synergies',     (_e, champId, opts) => db.getChampionSynergies(champId, opts));
ipcMain.handle('db:champion-counters',      (_e, champId, opts) => db.getChampionCounters(champId, opts));
ipcMain.handle('db:summoner-rows', (_e, puuid) => db.getSummonerRows(puuid));
ipcMain.handle('db:search-summoners', (_e, query) => db.searchSummoners(query));
ipcMain.handle('db:champions',             () => db.getChampions());
ipcMain.handle('db:items',                 () => db.getItems());
ipcMain.handle('db:augments',              () => db.getAugments());
ipcMain.handle('db:explorer-data',         (_e, filters) => db.getExplorerData(filters));
ipcMain.handle('db:explorer-items',        (_e, champId, filters) => db.getExplorerItems(champId, filters));
ipcMain.handle('db:explorer-augments',     (_e, champId, filters) => db.getExplorerAugments(champId, filters));
ipcMain.handle('db:explorer-games-count',  (_e, filters) => db.getExplorerGamesCount(filters));
ipcMain.handle('db:ingest-lcu-matches',    (_e, lcuResponse) => db.ingestLcuMatches(lcuResponse, lcuService.fetchMatchDetails));

// Manual Update Handlers
ipcMain.handle("check-for-updates", async () => {
  try {
    autoUpdater.checkForUpdates();
    return { success: true, message: "Checking for updates..." };
  } catch (err) {
    return { success: false, message: "Error checking for updates", error: err.message };
  }
});

ipcMain.handle("download-update", async () => {
  try {
    autoUpdater.downloadUpdate();
    return { success: true, message: "Downloading update..." };
  } catch (err) {
    return { success: false, message: "Error downloading update", error: err.message };
  }
});

autoUpdater.on('checking-for-update', () => {
  console.log('Checking for update...');
  if (win) {
    win.webContents.send('update-status', { status: 'checking', message: 'Checking for updates...' });
  }
});

autoUpdater.on('update-available', (info) => {
  console.log('Update available.');
  if (win) {
    win.webContents.send('update-status', { status: 'available', message: 'Update available!', info });
  }
});

autoUpdater.on('update-not-available', (info) => {
  console.log('No update available.');
  if (win) {
    win.webContents.send('update-status', { status: 'not-available', message: 'No update available' });
  }
});

autoUpdater.on('update-downloaded', (info) => {
  console.log('Update downloaded.');
  if (win) {
    win.webContents.send('update-status', { status: 'downloaded', message: 'Update downloaded! Restarting...', info });
  }
  // Auto restart after download
  setTimeout(() => {
    autoUpdater.quitAndInstall();
  }, 2000);
});

autoUpdater.on('download-progress', (progressObj) => {
  console.log('Download progress:', progressObj);
  if (win) {
    win.webContents.send('update-status', { 
      status: 'downloading', 
      message: `Downloading update: ${Math.round(progressObj.percent)}%`,
      progress: progressObj.percent 
    });
  }
});

autoUpdater.on('error', (err) => {
  console.log('Error in auto-updater:', err);
  if (win) {
    win.webContents.send('update-status', { status: 'error', message: 'Error checking for updates', error: err.message });
  }
});
