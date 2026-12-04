import { exec } from "child_process";
import axios from "axios";
import https from "https";

let credentialsCache = null;

/**
 * Extract LCU port + token from LeagueClientUx process
 */
function getLCUCredentials() {
  return new Promise((resolve, reject) => {
    if (credentialsCache) return resolve(credentialsCache);
    exec(
      `powershell "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'LeagueClientUx.exe' } | Select-Object -ExpandProperty CommandLine"`,
      (error, stdout) => {
        if (error || !stdout) {
          return reject("League client not running");
        }

        const portMatch = stdout.match(/--app-port=(\d+)/);
        const tokenMatch = stdout.match(/--remoting-auth-token=([\w-]+)/);

        if (!portMatch || !tokenMatch) {
          return reject("Could not extract LCU credentials");
        }

        credentialsCache = {
          port: portMatch[1],
          token: tokenMatch[1],
        };

        resolve(credentialsCache);
      }
    );
  });
}

async function lcuRequest(path) {
  const { port, token } = await getLCUCredentials();

  const agent = new https.Agent({
    rejectUnauthorized: false,
  });

  const response = await axios.get(
    `https://127.0.0.1:${port}${path}`,
    {
      httpsAgent: agent,
      auth: {
        username: "riot",
        password: token,
      },
    }
  );
  return response.data;
}

/**
 * Get champ select session
 */
async function getChampSelect() {
  try {
    const res = await lcuRequest("/lol-champ-select/v1/session");
    return res;
  } catch (err) {
    return null;
  }
  
}

/**
 * Get current game phase
 */
async function getGamePhase() {
  return await lcuRequest("/lol-gameflow/v1/gameflow-phase");
}

/**
 * Get player challenges
 */
async function getPlayerChallenges() {
  return await lcuRequest("/lol-challenges/v1/challenges/local-player");
}

async function getInitialChamps() {
  return await lcuRequest("/lol-lobby-team-builder/champ-select/v1/subset-champion-list")
}

async function getMySelection() {
  return await lcuRequest("/lol-lobby-team-builder/champ-select/v1/session/my-selection")
}

async function getGameSession() {
  return await lcuRequest("/lol-gameflow/v1/session")
}

async function getCurrentSummoner() {
  return await lcuRequest("/lol-summoner/v1/current-summoner")
}

async function getGameEvents() {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const res = await fetch("https://127.0.0.1:2999/liveclientdata/eventdata");
  const data = await res.json();
  return data;
}

async function getPlayerList() {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const res = await fetch("https://127.0.0.1:2999/liveclientdata/playerlist");
  const data = await res.json();
  return data;
}

async function getName(puuid) {
  const res = await lcuRequest(`/lol-summoner/v2/summoners/puuid/${puuid}`);
  return res.gameName;
}

async function fetchSummonerInfo(gameName, tagLine) {  const res = await lcuRequest(`/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`);
  return res;
}

async function fetchMatchHistory(puuid, numMatches = 100) {
  const pageSize = 20;
  const allGames = [];
  let lastMeta = null;

  for (let beg = 0; beg < numMatches; beg += pageSize) {
    const end = Math.min(beg + pageSize - 1, numMatches - 1);
    try {
      const res = await lcuRequest(`/lol-match-history/v1/products/lol/${puuid}/matches?begIndex=${beg}&endIndex=${end}`);
      lastMeta = res;
      const games = res?.games?.games || res?.games || [];
      console.log(`[LCU] fetchMatchHistory beg=${beg} end=${end} -> ${games.length} games`);
      if (!games.length) break;
      allGames.push(...games);
      if (games.length < pageSize) break;
    } catch (err) {
      console.error(`[LCU] fetchMatchHistory error at beg=${beg} end=${end}:`, err?.message || err);
      if (allGames.length > 0) break;
      throw err;
    }
  }
  console.log(`[LCU] fetchMatchHistory total collected: ${allGames.length}`);

  if (lastMeta?.games?.games) {
    return { ...lastMeta, games: { ...lastMeta.games, games: allGames } };
  }
  return { games: { games: allGames } };
}

async function fetchMatchDetails(gameId) {
  return await lcuRequest(`/lol-match-history/v1/games/${gameId}`);
}

export  {
  getChampSelect,
  getGamePhase,
  getPlayerChallenges,
  getInitialChamps,
  getMySelection,
  getGameSession,
  getCurrentSummoner,
  getGameEvents,
  getName,
  getPlayerList,
  fetchSummonerInfo,
  fetchMatchHistory,
  fetchMatchDetails,
};

