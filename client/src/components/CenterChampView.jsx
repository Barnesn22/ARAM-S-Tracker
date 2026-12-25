import { useState, useEffect } from "react";
import { getChampionItemStats, getChampionAugmentStats } from "../api/db";

function CenterChampView({ champ, winrate, itemMap, augmentMap }) {
    const [searchTerm, setSearchTerm] = useState("");
    const [itemWR, setItemWR] = useState([]);
    const [augmentsByRarity, setAugmentsByRarity] = useState([]);
    const [loading, setLoading] = useState(true);
    const rarityOrder = ["kSilver", "kGold", "kPrismatic"];
    const isFullItem = (item) => {
      const meta = item.meta;
      if (!meta) return false;
      const hasNoUpgrades = !meta.into || meta.into.length === 0;
      const isExpensiveEnough = (meta.gold?.total ?? 0) >= 2000;
      return hasNoUpgrades && isExpensiveEnough;
    };

    const isBoots = (item) => item.meta?.tags?.some(tag => tag === "Boots" || tag === "Boot") ?? false;
    const isTierOneBoot = (item) => {
      const name = (item.meta?.name ?? "").toLowerCase();
      return item.meta?.depth === 1 || name === "boots";
    };
    const isSpecialItem = (item) => {
      const name = (item.meta?.name ?? "").toLowerCase();
      return item.item_id === 2052 || name.includes("wooglet") || name.includes("spatula");
    };
    const hasEnoughGames = (item) => (item.games ?? item.games_played ?? 0) > 25;

    const topItems = [...itemWR]
      .filter(item => !isSpecialItem(item) && !isBoots(item) && isFullItem(item) && hasEnoughGames(item))
      .sort((a, b) => b.winrate - a.winrate)
      .slice(0, 10);
    const boots = [...itemWR]
      .filter(item => !isSpecialItem(item) && isBoots(item) && !isTierOneBoot(item) && hasEnoughGames(item))
      .sort((a, b) => b.winrate - a.winrate);

    useEffect(() => {
        const fetchChampionData = async () => {
            console.log("Fetching champion data for:", champ);
            if (!champ?.key) return;
            
            try {
                setLoading(true);
                
                // Fetch item stats, augment stats, and metadata in parallel
                const [itemStats, augmentStats] = await Promise.all([
                    getChampionItemStats(champ.key),
                    getChampionAugmentStats(champ.key)
                ]);

                console.log("Raw itemStats:", itemStats)
                console.log("itemMap:", itemMap)

                const enrichedItems = itemStats.map(i => ({
                  ...i,
                  meta: itemMap && itemMap[i.key] || itemMap[i.item_id]
                }));

                const enrichedAugments = augmentStats.map(a => ({
                  ...a,
                  meta: augmentMap && augmentMap[a.key] || augmentMap[a.augment_id]
                }));
                
                // Group augments by rarity
                const augmentsByRarity = enrichedAugments.reduce((acc, augment) => {
                  const rarity = augment.meta?.rarity ?? augment.rarity;
                  if (!rarity) return acc;
                  if (!acc[rarity]) {
                    acc[rarity] = [];
                  }
                  acc[rarity].push(augment);
                  return acc;
                }, {});
                
                console.log("Processed items:", enrichedItems)
                console.log("Processed augments:", enrichedAugments)
                console.log("Augments grouped by rarity:", augmentsByRarity)

                setItemWR(enrichedItems);
                setAugmentsByRarity(augmentsByRarity);

            } catch (error) {
                console.error('Error fetching champion data:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchChampionData();
    }, [champ?.id]);

    const isAugmentMatch = (aug) => {
      if (!searchTerm.trim()) return false;
      const name = aug.meta?.nameTRA?.toLowerCase() || "";
      return name.includes(searchTerm.toLowerCase());
    };

    const formatPickRate = (value) => {
      const rate = Number(value);
      return value != null && Number.isFinite(rate) ? `${(rate * 100).toFixed(2)}%` : "—";
    };

    if (loading) {
        return (
            <div className="flex flex-col w-full h-full rounded-xl p-6 items-center justify-center">
                <div className="text-gray-400 text-sm">Loading champion data...</div>
            </div>
        );
    }

    return (
      <div className="flex min-h-full w-full flex-col gap-3 py-2 lg:h-full lg:min-h-0">

        {/* ================= TOP HALF ================= */}
        <div className="grid items-stretch gap-3 lg:grid-cols-[190px_1fr]">

          {/* LEFT SIDE — CHAMP */}
          <div className="flex flex-row items-center gap-4 rounded-md border border-white/[0.08] bg-secondary p-4 lg:flex-col lg:justify-center lg:gap-2">
            <img
              src={champ.image}
              alt={champ.name}
              className="h-16 w-16 rounded object-cover lg:mb-2 lg:h-24 lg:w-24"
            />

            <div className="min-w-0 lg:text-center">
            <h1 className="truncate font-header text-xl font-semibold text-white lg:mb-2 lg:text-2xl">{champ.name}</h1>

            <div className={`px-3 py-1 rounded-md font-semibold text-xs tabular-nums border ${
              winrate >= 0.55 ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' :
              winrate >= 0.5 ? 'bg-amber-500/15 text-amber-400 border-amber-500/30' :
              'bg-red-500/15 text-red-400 border-red-500/30'
            }`}>
              {(winrate * 100).toFixed(2)}% Winrate
            </div>
            </div>
          </div>

          {/* RIGHT SIDE — ITEMS */}
          <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
            <section aria-labelledby="top-items-heading" className="min-w-0 rounded-md border border-white/[0.08] bg-secondary p-3 lg:p-4">
              <div className="mb-3 flex items-baseline justify-between border-b border-white/[0.07] pb-2">
                <h2 id="top-items-heading" className="font-header text-base font-semibold text-[#EDF2F7]">Top Items</h2>
                <span className="text-xs text-[#8B9BB4]">By win rate</span>
              </div>
              <div className="grid grid-cols-5 gap-2 justify-items-center lg:gap-3">
                {topItems.map((item) => (
                  <div key={item.item_id} className="group flex min-w-0 flex-col items-center" title={item.meta?.name || "Item"}>
                    <img
                      src={item.meta?.image}
                      alt={item.meta?.name || "Item"}
                      className="h-10 w-10 rounded border border-white/10 transition-colors duration-150 group-hover:border-ice/60 lg:h-12 lg:w-12"
                    />
                    <p className={`mt-1.5 text-xs font-semibold tabular-nums ${
                      item.winrate >= 0.6 ? 'text-emerald-400' :
                      item.winrate >= 0.55 ? 'text-amber-400' :
                      'text-gray-400'
                    }`}>
                      {(item.winrate * 100).toFixed(1)}%
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section aria-labelledby="boots-heading" className="min-w-0 rounded-md border border-white/[0.08] bg-secondary p-3 lg:p-4">
              <div className="mb-3 flex items-baseline justify-between border-b border-white/[0.07] pb-2">
                <h2 id="boots-heading" className="font-header text-base font-semibold text-[#EDF2F7]">Boots</h2>
                <span className="text-xs text-[#8B9BB4]">Win rate</span>
              </div>
              <div className="grid grid-cols-3 justify-items-center gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {boots.map((item) => (
                  <div key={item.item_id} className="group flex flex-col items-center" title={item.meta?.name || "Boots"}>
                    <img src={item.meta?.image} alt={item.meta?.name || "Boots"} className="h-10 w-10 rounded border border-white/10 transition-colors duration-150 group-hover:border-ice/60 lg:h-12 lg:w-12" />
                    <p className={`mt-1.5 text-xs font-semibold tabular-nums ${
                      item.winrate >= 0.6 ? 'text-emerald-400' :
                      item.winrate >= 0.55 ? 'text-amber-400' :
                      'text-gray-400'
                    }`}>
                      {(item.winrate * 100).toFixed(1)}%
                    </p>
                  </div>
                ))}
                {boots.length === 0 && <p className="text-xs text-[#8B9BB4]">No boots data yet</p>}
              </div>
            </section>
          </div>

        </div>

        {/* ================= BOTTOM HALF ================= */}
        <div className="flex min-h-0 flex-1 flex-col rounded-md border border-white/[0.08] bg-secondary p-4 lg:p-5">
          {/* Search Bar */}
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-header text-base font-semibold">Augments</h2>
              <p className="mt-0.5 text-xs text-[#8B9BB4]">Find an augment by name</p>
            </div>
            <div className="relative w-full max-w-xs">
              <input
                type="text"
                placeholder="Search augments..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Search augments"
                className="w-full px-3.5 py-2 text-sm bg-primary text-white rounded-lg border border-white/10 focus:border-ice focus:outline-none focus-visible:outline-2 focus-visible:outline-ice transition-colors duration-150 placeholder-[#8B9BB4]"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white text-sm leading-none p-1 bg-transparent border-0"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
          {rarityOrder.map((rarity) => {
            const list = Array.isArray(augmentsByRarity?.[rarity])
              ? augmentsByRarity[rarity]
              : [];

            const rarityStyles = {
              'kSilver': 'text-[#8B9BB4] border-white/10',
              'kGold': 'text-amber-400 border-amber-400/30', 
              'kPrismatic': 'text-fuchsia-400 border-fuchsia-400/30'
            };

            return (
              <div key={rarity} className="flex min-h-0 min-w-0 flex-col">
                <h3 className={`mb-3 w-full border-b pb-2 text-left font-header text-sm font-semibold ${rarityStyles[rarity]}`}>
                  {rarity.replace("k", "")}
                </h3>

                <div className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden px-1 custom-scrollbar">
                  {list
                    .toSorted((a, b) => b.winrate - a.winrate)
                    .map((aug) => (
                      <div
                        key={aug.augment_id}
                        className="group relative flex items-center gap-2.5 rounded border border-white/[0.06] bg-primary/50 p-2"
                      >
                        <div className="relative shrink-0">
                          <img
                            src={aug.meta?.image}
                            alt={aug.meta?.nameTRA || "Augment"}
                            className={`h-10 w-10 cursor-pointer rounded border transition-colors duration-150 ${
                              isAugmentMatch(aug) 
                                ? 'border-ice ring-2 ring-ice/30'
                                : 'border-white/10 group-hover:border-white/30'
                            }`}
                          />

                          {/* Tooltip */}
                          <div className="absolute left-0 top-full mt-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 bg-accent text-white text-xs p-2.5 rounded-lg shadow-lg w-48 z-50 pointer-events-none border border-white/10">
                            <div className="font-semibold text-white mb-1">{aug.meta?.nameTRA}</div>
                            <div className="flex justify-between text-[11px] tabular-nums">
                              <span className="text-ice">Pick: {formatPickRate(aug.playrate)}</span>
                              <span className={`font-semibold ${
                                aug.winrate >= 0.55 ? 'text-emerald-400' :
                                aug.winrate >= 0.5 ? 'text-amber-400' :
                                'text-red-400'
                              }`}>Win: {(aug.winrate * 100).toFixed(2)}%</span>
                            </div>
                          </div>
                        </div>

                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-[#EDF2F7]">{aug.meta?.nameTRA || "Unknown augment"}</span>
                        <span className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                          aug.winrate >= 0.55 ? 'text-emerald-400' :
                          aug.winrate >= 0.5 ? 'text-amber-400' :
                          'text-[#8B9BB4]'
                        }`}>
                          {(aug.winrate * 100).toFixed(0)}%
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            );
          })}
          </div>
        </div>

      </div>
    );
  }

export default CenterChampView
