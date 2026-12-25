import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getChampionStats } from "../api/db.js";

export default function ChampionsPage({ champions }) {
  const navigate = useNavigate();
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState([]);
  const [sortKey, setSortKey] = useState("score");
  const [sortDirection, setSortDirection] = useState("desc");

  useEffect(() => {
    let cancelled = false;
    getChampionStats()
      .then((rows) => {
        if (!cancelled) setStats(rows || []);
      })
      .catch((error) => {
        if (!cancelled) console.error(error);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!stats.length || !champions.length) return;
      // Process the data and set state
      const processedData = stats.map(d => ({
        ...d,
        winrate: parseFloat(d.winrate),
        playrate: parseFloat(d.playrate)
      }));

      // Now process the data for scoring and tiering
      const minMax = (arr) => ({
        min: Math.min(...arr),
        max: Math.max(...arr),
      });

      const weightWR = 0.8;
      const weightPR = 0.2;
      const winrates = processedData.map(d => d.winrate);
      const playrates = processedData.map(d => d.playrate);
      const { min: minWR, max: maxWR } = minMax(winrates);
      const { min: minPR, max: maxPR } = minMax(playrates);

      const normalize = (v, min, max) =>
        max === min ? 0 : (v - min) / (max - min);

      const scores = processedData.map(d => {
        const wr = normalize(d.winrate, minWR, maxWR);
        const pr = normalize(d.playrate, minPR, maxPR);

        return wr * weightWR + pr * weightPR;
      });
      const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
      const variance =
        scores.reduce((sum, s) => sum + Math.pow(s - mean, 2), 0) / scores.length;

      const std = Math.sqrt(variance);

      // attach champ metadata + compute tier
      const enriched = processedData.map((row) => {
        const champ = champions.find((c) => c.key == row.champ_id);
        const normWR = (row.winrate - minWR) / (maxWR - minWR)
        const normPR = (row.playrate - minPR) / (maxPR - minPR)
        const score = normWR * weightWR + normPR * weightPR;
        const tier = getTier(score, mean, std);

        return {
          ...row,
          name: champ?.name || "Unknown",
          image: champ?.image,
          tier,
          score,
        };
      });

      setData(enriched);
  }, [stats, champions]);

  const sortedData = [...data].sort((a, b) => {
    let valA = a[sortKey];
    let valB = b[sortKey];

    if (sortKey === "tier") {
        const tierRank = { S: 5, A: 4, B: 3, C: 2, D: 1 };
        return sortDirection === "asc"
        ? tierRank[valA] - tierRank[valB]
        : tierRank[valB] - tierRank[valA];
    }

    if (typeof valA === "string") {
        return sortDirection === "asc"
        ? valA.localeCompare(valB)
        : valB.localeCompare(valA);
    }

    return sortDirection === "asc"
        ? valA - valB
        : valB - valA;
    });

  function handleSort(key) {
    if (sortKey === key) {
        setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
        setSortKey(key);
        setSortDirection("desc");
    }
    }

  function getTier(score, mean, std) {
    if (score > mean + std*1.5) return "S";
    if (score > mean + std*.25) return "A";
    if (score > mean - std*.25) return "B";
    if (score > mean - std*1) return "C";
    return "D";
  }

  function renderArrow(key) {
    if (sortKey !== key) return <span className="text-gray-500 ml-1">⇅</span>;
    return sortDirection === "asc" ? <span className="text-ice ml-1">↑</span> : <span className="text-ice ml-1">↓</span>;
  }

  function getHeaderClass(key) {
    return `p-3 cursor-pointer transition-all duration-200 hover:bg-accent ${
        sortKey === key ? "bg-accent text-ice font-bold" : "text-gray-300 hover:text-white"
    }`;
    }

    function getCellClass(key) {
    return sortKey === key ? "bg-secondary/60" : "";
    }

  const handleChampionClick = (champKey) => {
    navigate(`/champion/${champKey}`);
  };

  if (loading) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <div className="flex items-center gap-3 text-[#8B9BB4] text-sm">
          <div className="w-4 h-4 border-2 border-white/15 border-t-ice rounded-full animate-spin" />
          <span>Loading champion telemetry…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 min-h-screen">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.07] pb-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-ice font-semibold mb-1">
              ARAM Meta Telemetry
            </p>
            <h1 className="text-3xl font-bold text-[#EDF2F7] font-header tracking-tight">
              Champion Tier List
            </h1>
          </div>
        </div>

        <div className="bg-secondary/80 rounded-xl border border-white/[0.07] overflow-hidden">
          {/* Mobile card list (< md) */}
          <div className="md:hidden">
            <div className="flex items-center gap-1.5 px-3 py-2 bg-accent/90 border-b border-white/[0.07] overflow-x-auto text-xs">
              <span className="text-gray-400 shrink-0 mr-1">Sort:</span>
              {[
                { key: "name", label: "Name" },
                { key: "games", label: "Games" },
                { key: "winrate", label: "Win%" },
                { key: "playrate", label: "Pick%" },
                { key: "tier", label: "Tier" },
              ].map((col) => (
                <button
                  key={col.key}
                  onClick={() => handleSort(col.key)}
                  className={`px-2 py-1 rounded text-xs font-medium shrink-0 flex items-center gap-1 transition-colors ${
                    sortConfig.key === col.key
                      ? "bg-ice/20 text-ice border border-ice/40"
                      : "bg-secondary/80 text-gray-300 border border-white/10"
                  }`}
                >
                  <span>{col.label}</span>
                  {renderArrow(col.key)}
                </button>
              ))}
            </div>

            <div className="divide-y divide-[#2a2a3a]">
              {sortedData.map((champ, index) => (
                <div
                  key={champ.champ_id}
                  onClick={() => handleChampionClick(champ.champ_id)}
                  className="p-3 cursor-pointer hover:bg-accent/30 active:bg-accent/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs text-gray-400 font-mono w-6 shrink-0">#{index + 1}</span>
                      <img
                        src={champ.image}
                        alt={champ.name}
                        className="w-10 h-10 rounded-lg border border-white/[0.07] shrink-0"
                      />
                      <span className="font-semibold text-white truncate">{champ.name}</span>
                    </div>
                    <span className={`font-bold text-sm px-2 py-0.5 rounded bg-accent/60 shrink-0 ${tierColor(champ.tier)}`}>
                      Tier {champ.tier}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-2.5 pt-2 border-t border-white/[0.05] text-center text-xs">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-gray-400">Win Rate</div>
                      <div className={`font-semibold mt-0.5 ${getWinrateColor(champ.winrate)}`}>
                        {(champ.winrate * 100).toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-gray-400">Games</div>
                      <div className="text-gray-200 font-medium mt-0.5">
                        {champ.games.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-gray-400">Play Rate</div>
                      <div className="text-gray-200 font-medium mt-0.5">
                        {(champ.playrate * 100).toFixed(1)}%
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Desktop table (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-accent/90 sticky top-0 z-10">
                <tr>
                    <th className={getHeaderClass("name")} onClick={() => handleSort("name")}>
                    <div className="flex items-center justify-between">
                      <span>Champion</span>
                      {renderArrow("name")}
                    </div>
                    </th>

                    <th className={getHeaderClass("games")} onClick={() => handleSort("games")}>
                    <div className="flex items-center justify-between">
                      <span>Games</span>
                      {renderArrow("games")}
                    </div>
                    </th>

                    <th className={getHeaderClass("winrate")} onClick={() => handleSort("winrate")}>
                    <div className="flex items-center justify-between">
                      <span>Win Rate</span>
                      {renderArrow("winrate")}
                    </div>
                    </th>

                    <th className={getHeaderClass("playrate")} onClick={() => handleSort("playrate")}>
                    <div className="flex items-center justify-between">
                      <span>Play Rate</span>
                      {renderArrow("playrate")}
                    </div>
                    </th>

                    <th className={getHeaderClass("tier")} onClick={() => handleSort("tier")}>
                    <div className="flex items-center justify-center">
                      <span>Tier</span>
                      {renderArrow("tier")}
                    </div>
                    </th>
                </tr>
                </thead>

              <tbody className="divide-y divide-[#2a2a3a]">
                {sortedData.map((champ, index) => (
                  <tr 
                    key={champ.champ_id} 
                    className={`cursor-pointer transition-all duration-200 hover:bg-accent/30 ${getCellClass("name")} ${index % 2 === 0 ? "bg-[#1a1a2e]/20" : ""}`}
                    onClick={() => handleChampionClick(champ.champ_id)}
                  >
                    {/* Champ */}
                    <td className={`p-3 ${getCellClass("name")}`}>
                      <div className="flex items-center gap-3">
                        <img
                          src={champ.image}
                          alt={champ.name}
                          className="w-12 h-12 rounded-lg border-2 border-white/[0.07]"
                        />
                        <div className="flex flex-col">
                          <span className="font-semibold text-white">{champ.name}</span>
                          <span className="text-xs text-gray-400">#{index + 1}</span>
                        </div>
                      </div>
                    </td>

                    {/* Games */}
                    <td className={`p-3 text-center ${getCellClass("games")}`}>
                      <span className="text-gray-300 font-medium">{champ.games.toLocaleString()}</span>
                    </td>

                    {/* Winrate */}
                    <td className={`p-3 text-center ${getCellClass("winrate")}`}>
                      <div className="flex items-center justify-center">
                        <span className={`font-semibold ${getWinrateColor(champ.winrate)}`}>
                          {(champ.winrate * 100).toFixed(1)}%
                        </span>
                      </div>
                    </td>

                    {/* Playrate */}
                    <td className={`p-3 text-center ${getCellClass("playrate")}`}>
                      <div className="flex items-center justify-center">
                        <span className="text-gray-300 font-medium">
                          {(champ.playrate * 100).toFixed(1)}%
                        </span>
                      </div>
                    </td>

                    {/* Tier */}
                    <td className={`p-3 text-center ${getCellClass("tier")}`}>
                      <span className={`font-bold text-sm ${tierColor(champ.tier)}`}>
                        {champ.tier}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

// 🎨 Tier colors
function tierColor(tier) {
  switch (tier) {
    case "S":
      return "text-red-400";
    case "A":
      return "text-orange-400";
    case "B":
      return "text-yellow-400";
    case "C":
      return "text-ice";
    default:
      return "text-gray-400";
  }
}

// 🎨 Winrate colors
function getWinrateColor(winrate) {
  if (winrate >= 0.55) return "text-green-400";
  if (winrate >= 0.52) return "text-ice";
  if (winrate >= 0.48) return "text-yellow-400";
  return "text-red-400";
}
