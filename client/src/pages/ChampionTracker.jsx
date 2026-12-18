import { useEffect, useState } from "react";

function ChampionTracker({completedChamps, setCompleted, champions, version, champByKey}) {
  const [search, setSearch] = useState("");
  const [syncing, setSyncing] = useState(false)
  const [selectedRoles, setSelectedRoles] = useState([]);

  const toggleChampion = (champ) => {
    const updated = { ...completedChamps };
    updated[champ.id] = !updated[champ.id];
    setCompleted(updated);

    // Save to file
    window.electronAPI.saveMissions(updated);
  };

  const filteredChamps = champions.filter((champ) => {
    const matchesSearch = champ.name
      .toLowerCase()
      .includes(search.toLowerCase());

    const matchesRole =
      selectedRoles.length === 0 ||
      champ.tags?.some((tag) => selectedRoles.includes(tag));

    return matchesSearch && matchesRole;
  });

  const syncFromLeague = async () => {
    try {
      setSyncing(true);

      const challengeData = await window.electronAPI.getPlayerChallenges();
      const completedKeys = challengeData[101301]["completedIds"];
      const newCompleted = {};
      Object.keys(completedChamps).forEach((id) => {
        newCompleted[id] = false;
      });

      completedKeys.forEach((key) => {
        const champ = champByKey[key];
        if (champ) {
          newCompleted[champ.id] = true;
        }
      });

      setCompleted(newCompleted)
      window.electronAPI.saveMissions(newCompleted)

    } catch (err) {
      console.error("Sync failed:", err);
    } finally {
      setSyncing(false);
    }
  };
  const total = champions.length;
  const completed = champions.filter(
    champ => completedChamps[champ.id]
  ).length;

  const percent = total > 0 ? (completed / total) * 100 : 0;

  const roleStats = {};
  champions.forEach(champ => {
    champ.tags.forEach(role => {
      if (!roleStats[role]) {
        roleStats[role] = { total: 0, completed: 0 };
      }

      roleStats[role].total += 1;

      if (completedChamps[champ.id]) {
        roleStats[role].completed += 1;
      }
    });
  });

  return (
    <div className="h-full min-h-0 bg-primary p-3 lg:p-4">
      <div className="max-w-7xl h-full min-h-0 mx-auto flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-white/[0.07] pb-3 shrink-0">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-brass font-semibold mb-1">
              Challenge Progress
            </p>
            <h1 className="text-2xl font-bold text-[#EDF2F7] font-header tracking-tight">
              ARAM S-Rank Tracker
            </h1>
          </div>

          <button
            className="px-4 py-2 bg-ice/15 text-ice border border-ice/30 hover:bg-ice/25 font-semibold rounded-lg transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-header flex items-center gap-2 self-start sm:self-auto"
            onClick={syncFromLeague}
            disabled={syncing}
          >
            <i className={`fa-solid fa-rotate ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? "Syncing…" : "Sync from League"}</span>
          </button>
        </div>

        <div className="flex flex-1 min-h-0 flex-col lg:flex-row gap-4">
          <aside className="w-full lg:w-72 shrink-0">
            <div className="bg-secondary/80 rounded-xl border border-white/[0.07] p-3 space-y-4">
              <div>
                <div className="flex justify-between items-baseline mb-1.5">
                  <span className="text-xs uppercase tracking-wider text-[#8B9BB4] font-semibold">
                    Overall Completion
                  </span>
                  <span className="text-brass font-mono font-bold text-lg">
                    {percent.toFixed(1)}%
                  </span>
                </div>
                <p className="text-[#8B9BB4] font-mono text-xs mb-2">
                  {completed} / {total} champions
                </p>

                <div className="w-full bg-accent rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-brass h-2 rounded-full transition-all duration-500 ease-out"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>

              <div className="border-t border-white/[0.07] pt-3">
                <h2 className="text-xs uppercase tracking-wider text-[#8B9BB4] font-semibold mb-2">
                  Filter by Role
                </h2>

                <div className="flex flex-col gap-1.5">
                  {Object.entries(roleStats).map(([role, stats]) => {
                    const pct = (stats.completed / stats.total) * 100;
                    const isSelected = selectedRoles.includes(role);

                    return (
                      <button
                        type="button"
                        key={role}
                        className={`text-left w-full p-2 rounded-lg transition-colors duration-150 border ${
                          isSelected
                            ? "bg-accent border-ice/50 text-[#EDF2F7]"
                            : "bg-primary/40 hover:bg-accent/60 border-white/[0.05] text-[#8B9BB4]"
                        }`}
                        onClick={() => {
                          setSelectedRoles((prev) =>
                            prev.includes(role)
                              ? prev.filter((r) => r !== role)
                              : [...prev, role]
                          );
                        }}
                      >
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-medium text-xs text-[#EDF2F7]">{role}</span>
                          <span className="font-mono text-[11px] text-[#8B9BB4]">
                            {stats.completed}/{stats.total}
                          </span>
                        </div>

                        <div className="w-full bg-primary rounded-full h-1 overflow-hidden">
                          <div
                            className="bg-ice h-1 rounded-full transition-all duration-500 ease-out"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>

          <div className="flex-1 min-h-0">
            <div className="bg-secondary/80 rounded-xl border border-white/[0.07] p-3 h-full min-h-0 flex flex-col">
              <div className="relative mb-3 shrink-0">
                <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8B9BB4] text-xs" />
                <input
                  type="text"
                  placeholder="Filter champions by name…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-primary/70 border border-white/10 rounded-lg text-[#EDF2F7] placeholder-[#8B9BB4] focus:outline-none focus:border-ice transition-colors duration-150 text-sm"
                />
              </div>

          {/* Champion Grid */}
          <div className="overflow-y-auto custom-scrollbar min-h-0 flex-1">
            <div className="grid grid-cols-7 gap-2">
              {filteredChamps.map((champ) => {
                const isCompleted = completedChamps[champ.id] === true;

                return (
                  <div
                    className="relative text-center rounded-lg cursor-pointer transition-all duration-200 hover:scale-105 hover:shadow-lg group"
                    key={champ.name}
                    style={{
                      filter: isCompleted ? "grayscale(100%)" : "none",
                      opacity: isCompleted ? 0.6 : 1,
                    }}
                    onClick={() => toggleChampion(champ)}
                  >
                    <div className="relative overflow-hidden rounded-lg border-2 border-white/[0.07] group-hover:border-orange-400 transition-colors duration-200">
                      <img 
                        src={champ.image} 
                        alt={champ.name} 
                        className="w-full aspect-square object-cover" 
                      />
                      {isCompleted && (
                        <div className="absolute inset-0 bg-gradient-to-t from-orange-500/80 to-transparent flex items-end justify-center pb-2">
                          <div className="bg-orange-400 text-white text-xs font-bold px-2 py-1 rounded">
                            ✓
                          </div>
                        </div>
                      )}
                      {!isCompleted && (
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] mt-1 text-white font-medium group-hover:text-orange-400 transition-colors duration-200 font-primary">
                      {champ.name}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
  );
}

export default ChampionTracker;
