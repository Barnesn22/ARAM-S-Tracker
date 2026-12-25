// import { isStatic } from './utils/staticMode'; // removed staticMode import; using compile-time __STATIC__


import { useEffect, useState, useMemo, lazy, Suspense } from "react";
import { HashRouter as Router, Route, Routes, Link, useLocation } from "react-router-dom";

import ChampionSearch from "./components/ChampionSearch.jsx";
import { isStatic } from "./utils/staticMode.js";
import { preloadProfileLookup } from "./api/db.js";
import "./styles/sidebar.css";

const ChampionTracker = lazy(() => import("./pages/ChampionTracker.jsx"));
const GamePhaseContainer = lazy(() => import("./pages/GamePhaseContainer.jsx"));
const ProfilePage = lazy(() => import("./pages/ProfilePage.jsx"));
const DataExplorer = lazy(() => import("./pages/DataExplorer.jsx"));
const ChampionsPage = lazy(() => import("./pages/Champions.jsx"));
const ChampionStats = lazy(() => import("./pages/ChampionStats.jsx"));

function App() {
  const [completedChamps, setCompleted] = useState({});
  const [champions, setChampions] = useState([]);
  const [idToNameMap, setIdToNameMap] = useState({});
  const [version, setVersion] = useState("");
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [augments, setAugments] = useState([]);
  const [items, setItems] = useState([]);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(null);

  useEffect(() => {
    if (!isStatic()) return;
    // Warm the profile search table after first paint; this must never block app startup.
    const idle = window.requestIdleCallback || ((callback) => window.setTimeout(callback, 1500));
    const cancelIdle = window.cancelIdleCallback || window.clearTimeout;
    const handle = idle(() => {
      preloadProfileLookup().catch((error) => {
        console.warn("Background profile data preload failed:", error);
      });
    });
    return () => cancelIdle(handle);
  }, []);

  useEffect(() => {
    const fetchChampions = async () => {
      try {
        const versionRes = await fetch("https://ddragon.leagueoflegends.com/api/versions.json");
        const versions = await versionRes.json();
        const latestVersion = versions[0];
        setVersion(latestVersion);

        const champRes = await fetch(`https://ddragon.leagueoflegends.com/cdn/${latestVersion}/data/en_US/champion.json`);
        const champData = await champRes.json();

        const champArray = Object.values(champData.data).map((champ) => ({
          name: champ.name,
          id: champ.id,
          image: `https://ddragon.leagueoflegends.com/cdn/${latestVersion}/img/champion/${champ.image.full}`,
          key: champ.key,
          tags: champ.tags
        }));

        champArray.sort((a, b) => a.name.localeCompare(b.name));
        setChampions(champArray);
      } catch (error) {
        console.error("Error fetching champions:", error);
      }
    };
    fetchChampions();
  }, []);

  function convertToCDragon(path) {
    return "https://raw.communitydragon.org/latest/game/" +
      path.replace("/lol-game-data/assets/", "").replace("small", "large").toLowerCase();
  }

  useEffect(() => {
    const load = async () => {
      const res = await fetch(
        "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/cherry-augments.json"
      );

      const augmentsMeta = await res.json();
      const augmentMap = Object.fromEntries(
        augmentsMeta.map(a => [a.id, {
          ...a,
          image: a.augmentSmallIconPath ? convertToCDragon(a.augmentSmallIconPath) : null
        }])
      );

      setAugments(augmentMap);
    };
    load();
  }, []);

  useEffect(() => {
    const load = async()=> {
      const res = await fetch(
          `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/item.json`
        );

      const json = await res.json();

      const map = Object.fromEntries(
        Object.entries(json.data).map(([id, item]) => [
          Number(id),
          {
            ...item,
            image: `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${id}.png`
          }
        ])
      );
      setItems(map);
    };
    load();
  }, [version]);

  useEffect(() => {
    const map = {};
    champions.forEach((champ) => {
      map[champ.id] = champ.name;
    });
    setIdToNameMap(map);
  }, [champions]);

  // Compile-time static flag guard
  if (!__STATIC__) {
    // Load saved progress (placeholder)
  }

  // Update status listener
  useEffect(() => {
    if (window.electronAPI) {
      window.electronAPI.onUpdateStatus((data) => {
        if (data.status === 'available') {
          setUpdateAvailable(true);
          setDownloadProgress(null);
        } else if (data.status === 'not-available') {
          setUpdateAvailable(false);
          setDownloadProgress(null);
        } else if (data.status === 'downloading') {
          setDownloadProgress(data.progress);
        } else if (data.status === 'downloaded') {
          setUpdateAvailable(false);
          setDownloadProgress(null);
        }
      });

      return () => {
        window.electronAPI.removeUpdateListener();
      };
    }
  }, []);

  const downloadUpdate = async () => {
    if (window.electronAPI) {
      const result = await window.electronAPI.downloadUpdate();
      if (!result.success) {
        setDownloadProgress(null);
      }
    }
  };

  const champByKey = useMemo(() => {
    const map = {};
    champions.forEach((champ) => {
      map[champ.key] = champ;
    });
    return map;
  }, [champions]);

  return (
    <Router>
      <div className="text-[#EDF2F7] bg-primary h-screen flex flex-col overflow-hidden">
        <TopCommandBar
          champions={champions}
          updateAvailable={updateAvailable}
          downloadProgress={downloadProgress}
          downloadUpdate={downloadUpdate}
        />

        <main className="flex flex-1 overflow-y-auto flex-col custom-scrollbar">
          <Suspense
            fallback={
              <div className="p-8 max-w-6xl mx-auto flex items-center gap-3 text-[#8B9BB4] text-sm">
                <div className="w-4 h-4 border-2 border-white/15 border-t-ice rounded-full animate-spin" />
                <span>Loading view…</span>
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<ChampionsPage champions={champions} />} />
              {/* Tracker & Live Game routes (hidden in static build) */}
              {!__STATIC__ && (
                <Route path="/tracker" element={
                  <ChampionTracker 
                    completedChamps={completedChamps}
                    setCompleted={setCompleted}
                    champions={champions}
                    version={version}
                    champByKey={champByKey} />
                } />
              )}
              {!__STATIC__ && (
                <Route path="/champ-select" element={
                  <GamePhaseContainer
                    completedChamps={completedChamps}
                    champions={champions}
                    idToNameMap={idToNameMap}
                    version={version}
                    champByKey={champByKey}
                    augmentMap={augments}
                    itemMap={items} />
                } />
              )}
              <Route path="/profile" element={<ProfilePage champByKey={champByKey} itemMap={items} augmentMap={augments} />} />
              <Route path="/data-explorer" element={
                <DataExplorer 
                  champByKey={champByKey}
                  augmentMap={augments}
                  itemMap={items}
                />} />
              <Route path="/champions" element={<ChampionsPage champions={champions} />} />
              <Route path="/champion/:championId" element={
                <ChampionStats 
                  champions={champions}
                  champByKey={champByKey}
                  augmentMap={augments}
                  itemMap={items} 
                />} />
            </Routes>
          </Suspense>
        </main>
        </div>
    </Router>
  );
}

function TopCommandBar({ champions, updateAvailable, downloadProgress, downloadUpdate }) {
  const location = useLocation();
  const navItems = [
    ...(!__STATIC__
      ? [
          { to: "/tracker", label: "Tracker", icon: "fa-solid fa-table" },
          { to: "/champ-select", label: "Live Game", icon: "fa-solid fa-gamepad" },
        ]
      : []),
    { to: "/profile", label: "Profile", icon: "fa-regular fa-circle-user" },
    { to: "/data-explorer", label: "Data Explorer", icon: "fa-regular fa-compass" },
    { to: "/", label: "Champions", icon: "fa-solid fa-list-ol" },
  ];

  return (
    <header className="header-bar shrink-0 flex-col gap-2 bg-secondary/90 backdrop-blur-md text-[#EDF2F7] [-webkit-app-region:drag] border-b border-white/[0.07] z-30">
      {/* Row 1: brand + nav + update + window controls */}
      <div className="w-full h-10 flex items-center justify-between px-2 lg:px-4">
        <div className="flex items-center gap-6 [-webkit-app-region:no-drag]">
          <Link to="/" className="flex items-center gap-2.5 group">
            <span className="w-2 h-2 rounded-full bg-ice shadow-[0_0_8px_rgba(86,194,240,0.8)]" />
            <span className="font-header font-bold tracking-tight text-base text-[#EDF2F7] group-hover:text-ice transition-colors">
              Bridge Buddy
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const isActive =
                item.to === "/"
                  ? location.pathname === "/" || location.pathname === "/champions"
                  : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`relative flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-header font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-ice ${
                    isActive
                      ? "bg-accent text-[#EDF2F7]"
                      : "text-[#8B9BB4] hover:text-[#EDF2F7] hover:bg-accent/50"
                  }`}
                >
                  <i className={`${item.icon} ${isActive ? "text-ice" : "text-[#8B9BB4]"}`} aria-hidden="true" />
                  <span>{item.label}</span>
                  {isActive && (
                    <span className="absolute inset-x-2 -bottom-[7px] h-[2px] bg-ice rounded-full" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3 [-webkit-app-region:no-drag]">
          {updateAvailable && (
            <button
              onClick={downloadUpdate}
              className="px-3 py-1.5 bg-brass/20 text-brass border border-brass/40 hover:bg-brass/30 rounded-md text-xs font-semibold transition-colors"
              title="Update available! Click to download"
            >
              {downloadProgress !== null ? `${Math.round(downloadProgress)}%` : "Update"}
            </button>
          )}

          {window.electronAPI && (
            <div className="flex items-center gap-1 pl-2 border-l border-white/[0.07]">
              <button
                onClick={() => window.electronAPI.minimize()}
                aria-label="Minimize window"
                className="w-7 h-7 rounded hover:bg-accent transition-colors flex items-center justify-center text-xs text-[#8B9BB4] hover:text-[#EDF2F7]"
              >
                <i className="fa-solid fa-window-minimize" aria-hidden="true" />
              </button>
              <button
                onClick={() => window.electronAPI.maximize()}
                aria-label="Maximize window"
                className="w-7 h-7 rounded hover:bg-accent transition-colors flex items-center justify-center text-xs text-[#8B9BB4] hover:text-[#EDF2F7]"
              >
                <i className="fa-regular fa-window-maximize" aria-hidden="true" />
              </button>
              <button
                onClick={() => window.electronAPI.close()}
                aria-label="Close window"
                className="w-7 h-7 rounded hover:bg-red-500/80 transition-colors flex items-center justify-center text-xs text-[#8B9BB4] hover:text-white"
              >
                <i className="fa-solid fa-x" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile navigation row */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden w-full items-center justify-around gap-1 px-2 pb-1 [-webkit-app-region:no-drag]"
      >
        {navItems.map((item) => {
          const isActive =
            item.to === "/"
              ? location.pathname === "/" || location.pathname === "/champions"
              : location.pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-md text-xs font-header font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-ice ${
                isActive
                  ? "bg-accent text-[#EDF2F7] border-b-2 border-ice"
                  : "text-[#8B9BB4] hover:text-[#EDF2F7] hover:bg-accent/50"
              }`}
            >
              <i className={`${item.icon} ${isActive ? "text-ice" : "text-[#8B9BB4]"}`} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Row 2: champion search */}
      <div className="w-full flex justify-center py-2 px-2 lg:px-4 bg-primary/80 [-webkit-app-region:no-drag]">
        <div className="w-full max-w-xl">
          <ChampionSearch champions={champions} />
        </div>
      </div>
    </header>
  );
}

export default App;
