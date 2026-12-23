export default function ChampionSelect({
  inChampSelect,
  initialSelection,
  picks,
  bench,
  options,
  completedChamps,
  winrates,
  champByKey
}) {
  const getChampWinrate = (champId) => {
    if (!Array.isArray(winrates)) return 0;
    const champ = winrates.find((entry) => entry.champ_id === Number(champId));
    return champ ? champ.winrate : 0;
  };

  const getWinrateColor = (winrate) =>
    winrate >= 0.55 ? "text-emerald-400" :
    winrate >= 0.5 ? "text-amber-400" :
    "text-rose-400";

  if (!inChampSelect) {
    return (
      <div className="min-h-full bg-primary px-5 py-10 text-[#EDF2F7]">
        <div className="mx-auto max-w-3xl border-l-2 border-brass pl-5">
          <p className="text-2xl font-header font-semibold">No live game found</p>
          <p className="mt-2 text-sm text-[#8B9BB4]">Open champion select or start a match to see your ARAM draft here.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-primary px-4 py-5 text-[#EDF2F7] md:px-7 md:py-6">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-7">
        <section aria-labelledby="bench-heading">
          <div className="mb-3 flex items-end justify-between gap-4 border-b border-white/[0.08] pb-3">
            <div>
              <h2 id="bench-heading" className="font-header text-xl font-semibold">Champion bench</h2>
              <p className="mt-1 text-sm text-[#8B9BB4]">Available rerolls for your team</p>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#8B9BB4]">{bench.filter(Boolean).length} / 10 shown</span>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="mx-auto flex w-max gap-2">
            {Array.from({ length: 10 }).map((_, index) => {
              const champ = bench[index];
              const completed = champ && completedChamps[champ.id] === true;
              const winrate = champ ? getChampWinrate(champ.key) : 0;
              return (
                <div key={index} className="flex w-[76px] shrink-0 flex-col overflow-hidden rounded-md border border-white/[0.08] bg-secondary">
                  <div className="relative aspect-square">
                    <img src={champ ? champ.image : "./ChampionSquare.webp"} alt={champ ? champ.name : "Empty bench slot"} className={`h-full w-full object-cover ${champ ? "" : "opacity-25"}`} />
                    {completed && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-brass ring-2 ring-primary" aria-label="Completed champion" />}
                  </div>
                  <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[11px]">
                    <span className="truncate text-[#8B9BB4]">{champ?.name || "Empty"}</span>
                    <span className={`shrink-0 font-mono tabular-nums ${champ ? getWinrateColor(winrate) : "text-[#8B9BB4]"}`}>{champ ? `${(winrate * 100).toFixed(0)}%` : "—"}</span>
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        </section>

        <div className="grid min-w-0 gap-7 lg:grid-cols-[minmax(270px,340px)_1fr]">
          <section aria-labelledby="picks-heading" className="min-w-0">
            <div className="mb-3 flex items-end justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h2 id="picks-heading" className="font-header text-xl font-semibold">Your team</h2>
                <p className="mt-1 text-sm text-[#8B9BB4]">Current picks and champion win rate</p>
              </div>
              <span className="font-mono text-xs tabular-nums text-[#8B9BB4]">{picks.length} / 5</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {picks.map((pick) => {
                const champ = pick.champ || { id: -1, name: "Unknown", image: "./ChampionSquare.webp" };
                const completed = completedChamps[champ.id] === true;
                const winrate = getChampWinrate(champ.key);
                return (
                  <article key={pick.Summoner} className="flex min-w-0 items-center gap-3 rounded-md border border-white/[0.08] bg-secondary p-2.5">
                    <div className="relative shrink-0">
                      <img src={champ.image} alt={champ.name} className={`h-14 w-14 rounded object-cover ${completed ? "grayscale opacity-70" : ""}`} />
                      {completed && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-brass ring-2 ring-secondary" aria-label="Completed champion" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-[#EDF2F7]">{pick.Summoner}</p>
                      <p className="truncate text-sm text-[#8B9BB4]">{champ.name}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-sm font-semibold tabular-nums text-ice">{(winrate * 100).toFixed(1)}%</p>
                      <p className="text-[10px] text-[#8B9BB4]">win rate</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {initialSelection && (
            <section aria-labelledby="choices-heading" className="min-w-0">
              <div className="mb-3 border-b border-white/[0.08] pb-3">
                <h2 id="choices-heading" className="font-header text-xl font-semibold">Choose a champion</h2>
                <p className="mt-1 text-sm text-[#8B9BB4]">Your suggested champions, ranked by ARAM win rate</p>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-3 lg:flex-wrap lg:overflow-visible">
                {options.map((key) => {
                  const champ = champByKey[key];
                  if (!champ) return null;
                  const winrate = getChampWinrate(champ.key) || 0;
                  const completed = completedChamps[champ.id] === true;
                  return (
                    <article key={champ.id} className={`w-36 shrink-0 overflow-hidden rounded-md border bg-secondary ${completed ? "border-brass/70" : "border-white/[0.08]"}`}>
                      <div className="relative aspect-[3/4] overflow-hidden bg-accent">
                        <img src={`https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${champ.id}_0.jpg`} alt={champ.name} className="h-full w-full object-cover object-top" />
                        {completed && <span className="absolute right-2 top-2 rounded-sm bg-brass px-1.5 py-1 text-[10px] font-semibold text-primary">TRACKED</span>}
                      </div>
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                        <h3 className="truncate text-sm font-medium">{champ.name}</h3>
                        <span className="font-mono text-xs tabular-nums text-ice">{(winrate * 100).toFixed(1)}%</span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
