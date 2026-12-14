import React, { useMemo } from "react";

const formatNumber = (num) => {
  if (!num || isNaN(num)) return "0";
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return Math.round(num).toString();
};

const getKdaColor = (kda) => {
  if (kda >= 5) return "text-amber-400";
  if (kda >= 3) return "text-sky-400";
  return "text-gray-300";
};

const getWinrateColor = (wr) => {
  if (wr >= 0.6) return "text-amber-400";
  if (wr >= 0.5) return "text-sky-400";
  return "text-gray-400";
};

const ProfileStats = React.memo(({
  stats = {},
  filteredStats = null,
  selectedChampion = null,
  champByKey = null,
  matches = [],
  onChampionSelect = null,
}) => {
  const currentStats = filteredStats || stats;
  const isFiltered = filteredStats !== null;

  const detailed = useMemo(() => {
    if (!matches || matches.length === 0) {
      return null;
    }

    let wins = 0;
    let kills = 0;
    let deaths = 0;
    let assists = 0;
    let damageDealt = 0;
    let damageTaken = 0;
    let goldEarned = 0;
    let totalHeal = 0;
    let pentakills = 0;

    const champMap = new Map();

    for (const m of matches) {
      const p = m.player || {};
      const isWin = p.win === 1 || p.win === true;
      if (isWin) wins += 1;

      const k = Number(p.kills || 0);
      const d = Number(p.deaths || 0);
      const a = Number(p.assists || 0);

      kills += k;
      deaths += d;
      assists += a;
      damageDealt += Number(p.total_damage_dealt || 0);
      damageTaken += Number(p.total_damage_taken || 0);
      goldEarned += Number(p.gold_earned || 0);
      totalHeal += Number(p.total_heal || 0);
      pentakills += Number(p.pentakills || 0);

      const champId = String(p.champ_id || "");
      if (champId) {
        if (!champMap.has(champId)) {
          champMap.set(champId, {
            champId,
            games: 0,
            wins: 0,
            kills: 0,
            deaths: 0,
            assists: 0,
          });
        }
        const entry = champMap.get(champId);
        entry.games += 1;
        if (isWin) entry.wins += 1;
        entry.kills += k;
        entry.deaths += d;
        entry.assists += a;
      }
    }

    const total = matches.length;
    const losses = total - wins;
    const winrate = total > 0 ? wins / total : 0;
    const avgK = kills / total;
    const avgD = deaths / total;
    const avgA = assists / total;
    const kda = deaths > 0 ? (kills + assists) / deaths : kills + assists;

    const topChampions = Array.from(champMap.values())
      .sort((a, b) => b.games - a.games || b.wins - a.wins)
      .slice(0, 7)
      .map((c) => {
        const cKda = c.deaths > 0 ? (c.kills + c.assists) / c.deaths : c.kills + c.assists;
        return {
          ...c,
          winrate: c.games > 0 ? c.wins / c.games : 0,
          avgK: (c.kills / c.games).toFixed(1),
          avgD: (c.deaths / c.games).toFixed(1),
          avgA: (c.assists / c.games).toFixed(1),
          kda: cKda,
        };
      });

    return {
      total,
      wins,
      losses,
      winrate,
      avgK,
      avgD,
      avgA,
      kda,
      avgDamageDealt: damageDealt / total,
      avgDamageTaken: damageTaken / total,
      avgGold: goldEarned / total,
      avgHeal: totalHeal / total,
      pentakills,
      topChampions,
    };
  }, [matches]);

  const winratePct = detailed ? detailed.winrate * 100 : (currentStats.winrate || 0) * 100;
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (winratePct / 100) * circumference;

  return (
    <div className="w-full lg:w-72 shrink-0 flex flex-col gap-4 self-start">
      {/* Overall Summary Card */}
      <div className="border border-accent p-4 bg-secondary rounded-lg">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-header text-sm font-bold uppercase tracking-wider text-gray-200">
            {isFiltered ? "Filtered Stats" : "ARAM Mayhem"}
          </h2>
          {detailed && (
            <span className="text-xs font-mono tabular-nums text-gray-400">
              {detailed.wins}W {detailed.losses}L ({detailed.total}G)
            </span>
          )}
        </div>

        {isFiltered && (
          <div className="mb-3 p-2 bg-blue-600/20 border border-blue-500/30 rounded text-xs flex items-center justify-between">
            <span className="text-blue-300 font-medium">
              {selectedChampion && champByKey ? champByKey[selectedChampion]?.name : "Champion"} Filtered
            </span>
            {onChampionSelect && (
              <button
                type="button"
                onClick={() => onChampionSelect("")}
                className="text-blue-300 hover:text-white underline ml-2"
              >
                Clear
              </button>
            )}
          </div>
        )}

        {/* Winrate Donut + KDA */}
        <div className="flex items-center gap-4 py-3 border-y border-accent/50">
          <div className="relative w-20 h-20 flex-shrink-0 flex items-center justify-center">
            <svg className="w-20 h-20 -rotate-90" viewBox="0 0 72 72">
              <circle
                cx="36"
                cy="36"
                r={radius}
                fill="none"
                stroke="#ef4444"
                strokeWidth="6"
                className="opacity-35"
              />
              <circle
                cx="36"
                cy="36"
                r={radius}
                fill="none"
                stroke="#3b82f6"
                strokeWidth="6"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="butt"
              />
            </svg>
            <span className="absolute text-sm font-mono font-bold tabular-nums text-white">
              {winratePct.toFixed(0)}%
            </span>
          </div>

          {detailed ? (
            <div className="flex flex-col">
              <div className="text-xs font-mono tabular-nums text-gray-300">
                {detailed.avgK.toFixed(1)} /{" "}
                <span className="text-red-400">{detailed.avgD.toFixed(1)}</span> /{" "}
                {detailed.avgA.toFixed(1)}
              </div>
              <div className={`text-lg font-mono font-bold tabular-nums ${getKdaColor(detailed.kda)}`}>
                {detailed.kda.toFixed(2)}:1{" "}
                <span className="text-xs font-sans font-normal text-gray-400">KDA</span>
              </div>
              {detailed.pentakills > 0 && (
                <div className="mt-1 inline-block px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-mono font-semibold w-fit">
                  {detailed.pentakills} {detailed.pentakills === 1 ? "Pentakill" : "Pentakills"}
                </div>
              )}
            </div>
          ) : (
            <div className="text-sm font-mono tabular-nums text-gray-300">
              <p>Games: {currentStats.games_played || 0}</p>
            </div>
          )}
        </div>

        {/* Per-Game Averages */}
        {detailed && (
          <div className="grid grid-cols-2 gap-2 pt-3 text-xs">
            <div className="bg-primary/60 border border-accent/60 rounded-md p-2.5">
              <div className="text-[11px] uppercase tracking-wider text-gray-400">Avg Damage</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-white mt-0.5">
                {formatNumber(detailed.avgDamageDealt)}
              </div>
            </div>
            <div className="bg-primary/60 border border-accent/60 rounded-md p-2.5">
              <div className="text-[11px] uppercase tracking-wider text-gray-400">Avg Taken</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-white mt-0.5">
                {formatNumber(detailed.avgDamageTaken)}
              </div>
            </div>
            <div className="bg-primary/60 border border-accent/60 rounded-md p-2.5">
              <div className="text-[11px] uppercase tracking-wider text-gray-400">Avg Gold</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-amber-300 mt-0.5">
                {formatNumber(detailed.avgGold)}
              </div>
            </div>
            <div className="bg-primary/60 border border-accent/60 rounded-md p-2.5">
              <div className="text-[11px] uppercase tracking-wider text-gray-400">Avg Healing</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-emerald-400 mt-0.5">
                {formatNumber(detailed.avgHeal)}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Most Played Champions Card */}
      {detailed && detailed.topChampions.length > 0 && (
        <div className="border border-accent p-4 bg-secondary rounded-lg">
          <h3 className="font-header text-sm font-bold uppercase tracking-wider text-gray-200 mb-3">
            Most Played
          </h3>
          <div className="flex flex-col divide-y divide-accent/40">
            {detailed.topChampions.map((c) => {
              const champ = champByKey?.[c.champId];
              const isSelected = selectedChampion === c.champId;
              return (
                <button
                  key={c.champId}
                  type="button"
                  onClick={() =>
                    onChampionSelect &&
                    onChampionSelect(isSelected ? "" : c.champId)
                  }
                  className={`flex items-center justify-between py-2 text-left transition-colors rounded px-2 -mx-2 border-l-2 ${
                    onChampionSelect ? "hover:bg-white/5 cursor-pointer" : "cursor-default"
                  } ${isSelected ? "bg-blue-500/15 border-l-blue-500" : "border-l-transparent"}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {champ?.image ? (
                      <img
                        src={champ.image}
                        alt={champ.name}
                        className="w-8 h-8 rounded-full border border-accent object-cover flex-shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-black/40 border border-accent flex-shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {champ?.name || `Champ ${c.champId}`}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-gray-400">
                        {c.avgK} / {c.avgD} / {c.avgA}
                      </div>
                    </div>
                  </div>

                  <div className="text-right flex-shrink-0 ml-2 font-mono tabular-nums">
                    <div className={`text-xs font-bold ${getWinrateColor(c.winrate)}`}>
                      {(c.winrate * 100).toFixed(0)}%
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {c.games} {c.games === 1 ? "Game" : "Games"}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});

export default ProfileStats;
