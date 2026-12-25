import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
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

  const sortedData = data.toSorted((a, b) => {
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
    if (sortKey !== key) return <span className="text-gray-500 ml-1" aria-hidden="true">⇅</span>;
    return sortDirection === "asc" ? <span className="text-ice ml-1" aria-hidden="true">↑</span> : <span className="text-ice ml-1" aria-hidden="true">↓</span>;
  }

  function getAriaSort(key) {
    if (sortKey !== key) return "none";
    return sortDirection === "asc" ? "ascending" : "descending";
  }

  function getHeaderClass(key) {
    return `p-0 transition-all duration-200 hover:bg-accent ${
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
    <div className="p-2 sm:p-6 lg:p-8 min-h-screen">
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
          <div className="overflow-x-hidden md:overflow-x-auto">
            <table className="w-full text-xs md:text-sm">
              <thead className="bg-accent/90 sticky top-0 z-10">
                <tr>
                    <th className={getHeaderClass("name")} aria-sort={getAriaSort("name")}>
                      <button
                        type="button"
                        onClick={() => handleSort("name")}
                        className="w-full p-3 bg-transparent border-0 rounded-none flex items-center justify-between text-inherit font-inherit cursor-pointer"
                      >
                        <span>Champion</span>
                        {renderArrow("name")}
                      </button>
                    </th>

                    <th className={getHeaderClass("games")} aria-sort={getAriaSort("games")}>
                      <button
                        type="button"
                        onClick={() => handleSort("games")}
                        className="w-full p-3 bg-transparent border-0 rounded-none flex items-center justify-between text-inherit font-inherit cursor-pointer"
                      >
                        <span>Games</span>
                        {renderArrow("games")}
                      </button>
                    </th>

                    <th className={getHeaderClass("winrate")} aria-sort={getAriaSort("winrate")}>
                      <button
                        type="button"
                        onClick={() => handleSort("winrate")}
                        className="w-full p-3 bg-transparent border-0 rounded-none flex items-center justify-between text-inherit font-inherit cursor-pointer"
                      >
                        <span>Win Rate</span>
                        {renderArrow("winrate")}
                      </button>
                    </th>

                    <th className={getHeaderClass("playrate")} aria-sort={getAriaSort("playrate")}>
                      <button
                        type="button"
                        onClick={() => handleSort("playrate")}
                        className="w-full p-3 bg-transparent border-0 rounded-none flex items-center justify-between text-inherit font-inherit cursor-pointer"
                      >
                        <span>Play Rate</span>
                        {renderArrow("playrate")}
                      </button>
                    </th>

                    <th className={getHeaderClass("tier")} aria-sort={getAriaSort("tier")}>
                      <button
                        type="button"
                        onClick={() => handleSort("tier")}
                        className="w-full p-3 bg-transparent border-0 rounded-none flex items-center justify-center text-inherit font-inherit cursor-pointer"
                      >
                        <span>Tier</span>
                        {renderArrow("tier")}
                      </button>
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
                    <td className={`px-1.5 py-2 md:p-3 ${getCellClass("name")}`}>
                      <Link
                        to={`/champion/${champ.champ_id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 md:gap-3 min-w-0 focus-visible:outline-2 focus-visible:outline-ice rounded"
                      >
                        <img
                          src={champ.image}
                          alt={champ.name}
                          className="w-7 h-7 md:w-12 md:h-12 rounded md:rounded-lg border md:border-2 border-white/[0.07] shrink-0"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-white truncate max-w-[85px] sm:max-w-none">{champ.name}</span>
                          <span className="text-[10px] md:text-xs text-gray-400">#{index + 1}</span>
                        </div>
                      </Link>
                    </td>

                    {/* Games */}
                    <td className={`px-1.5 py-2 md:p-3 text-center ${getCellClass("games")}`}>
                      <span className="text-gray-300 font-medium">{champ.games.toLocaleString()}</span>
                    </td>

                    {/* Winrate */}
                    <td className={`px-1.5 py-2 md:p-3 text-center ${getCellClass("winrate")}`}>
                      <div className="flex items-center justify-center">
                        <span className={`font-semibold ${getWinrateColor(champ.winrate)}`}>
                          {(champ.winrate * 100).toFixed(1)}%
                        </span>
                      </div>
                    </td>

                    {/* Playrate */}
                    <td className={`px-1.5 py-2 md:p-3 text-center ${getCellClass("playrate")}`}>
                      <div className="flex items-center justify-center">
                        <span className="text-gray-300 font-medium">
                          {(champ.playrate * 100).toFixed(1)}%
                        </span>
                      </div>
                    </td>

                    {/* Tier */}
                    <td className={`px-1.5 py-2 md:p-3 text-center ${getCellClass("tier")}`}>
                      <span className={`font-bold text-xs md:text-sm ${tierColor(champ.tier)}`}>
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
