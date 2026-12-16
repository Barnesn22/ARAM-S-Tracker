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

    const topItems = [...itemWR]
      .filter(item => isFullItem(item) && (item.games ?? item.games_played ?? 0) > 25)
      .sort((a, b) => b.winrate - a.winrate)
      .slice(0, 10);
    
    console.log("itemWR:", itemWR)
    console.log("topItems:", topItems)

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

    if (loading) {
        return (
            <div className="flex flex-col w-full h-full rounded-xl p-6 items-center justify-center">
                <div className="text-gray-400 text-sm">Loading champion data...</div>
            </div>
        );
    }

    return (
      <div className="flex flex-col w-full h-full gap-4 py-4">

        {/* ================= TOP HALF ================= */}
        <div className="flex items-stretch justify-center gap-4 lg:gap-6 flex-col lg:flex-row">

          {/* LEFT SIDE — CHAMP */}
          <div className="flex flex-col items-center justify-center bg-[#232336] rounded-xl p-5 lg:p-6 border border-[#34344a] w-full lg:w-64 shrink-0">
            <img
              src={champ.image}
              alt={champ.name}
              className="w-20 h-20 lg:w-24 lg:h-24 rounded-lg mb-3 border border-[#3f3f58] object-cover"
            />

            <h1 className="text-xl lg:text-2xl font-bold text-white mb-2 text-center">{champ.name}</h1>

            <div className={`px-3 py-1 rounded-md font-semibold text-xs tabular-nums border ${
              winrate >= 0.55 ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' :
              winrate >= 0.5 ? 'bg-amber-500/15 text-amber-400 border-amber-500/30' :
              'bg-red-500/15 text-red-400 border-red-500/30'
            }`}>
              {(winrate * 100).toFixed(2)}% Winrate
            </div>
          </div>

          {/* RIGHT SIDE — ITEMS */}
          <div className="flex-1 flex flex-col justify-center bg-[#232336] rounded-xl p-5 lg:p-6 border border-[#34344a] min-w-0">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-4 text-center">
              Top Items
            </h2>

            <div className="grid grid-cols-5 gap-3 lg:gap-4 justify-items-center">
              {topItems.map((item) => (
                <div key={item.item_id} className="flex flex-col items-center group">
                  <img
                    src={item.meta.image}
                    alt={item.meta?.name || "Item"}
                    className="w-10 h-10 lg:w-12 lg:h-12 rounded-md border border-[#3f3f58] transition-colors duration-150 group-hover:border-amber-400/60"
                  />
                  <p className={`text-xs mt-1.5 font-semibold tabular-nums ${
                    item.winrate >= 0.6 ? 'text-emerald-400' :
                    item.winrate >= 0.55 ? 'text-amber-400' :
                    'text-gray-400'
                  }`}>
                    {(item.winrate * 100).toFixed(1)}%
                  </p>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* ================= BOTTOM HALF ================= */}
        <div className="flex flex-col flex-1 min-h-0 bg-[#232336] rounded-xl p-5 border border-[#34344a]">
          {/* Search Bar */}
          <div className="flex justify-center mb-5">
            <div className="relative w-full max-w-xs">
              <input
                type="text"
                placeholder="Search augments..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-secondary text-white rounded-lg border border-[#34344a] focus:border-blue-500 focus:outline-none transition-colors duration-150 placeholder-gray-500"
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6 flex-1 min-h-0">
          {rarityOrder.map((rarity) => {
            const list = Array.isArray(augmentsByRarity?.[rarity])
              ? augmentsByRarity[rarity]
              : [];

            const rarityStyles = {
              'kSilver': 'text-slate-300 border-slate-400/30',
              'kGold': 'text-amber-400 border-amber-400/30', 
              'kPrismatic': 'text-fuchsia-400 border-fuchsia-400/30'
            };

            return (
              <div key={rarity} className="flex flex-col items-center min-h-0">
                <h3 className={`w-full text-center text-xs font-semibold uppercase tracking-wider pb-2 mb-3 border-b ${rarityStyles[rarity]}`}>
                  {rarity.replace("k", "")}
                </h3>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-64 md:max-h-80 overflow-y-auto overflow-x-hidden custom-scrollbar w-full px-1">
                  {list
                    .slice()
                    .sort((a, b) => b.winrate - a.winrate)
                    .map((aug) => (
                      <div
                        key={aug.augment_id}
                        className="flex flex-col items-center group relative"
                      >
                        <div className="relative">
                          <img
                            src={aug.meta?.image}
                            alt={aug.meta?.nameTRA || "Augment"}
                            className={`w-10 h-10 md:w-12 md:h-12 cursor-pointer rounded-md border transition-colors duration-150 ${
                              isAugmentMatch(aug) 
                                ? 'border-blue-400 ring-2 ring-blue-500/40' 
                                : 'border-[#3f3f58] group-hover:border-gray-400'
                            }`}
                          />

                          {/* Tooltip */}
                          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 bg-[#181826] text-white text-xs p-2.5 rounded-lg shadow-lg w-48 z-50 pointer-events-none border border-[#3a3a52]">
                            <div className="font-semibold text-white mb-1">{aug.meta?.nameTRA}</div>
                            <div className="flex justify-between text-[11px] tabular-nums">
                              <span className="text-blue-400">Pick: {(aug.playrate * 100).toFixed(2)}%</span>
                              <span className={`font-semibold ${
                                aug.winrate >= 0.55 ? 'text-emerald-400' :
                                aug.winrate >= 0.5 ? 'text-amber-400' :
                                'text-red-400'
                              }`}>Win: {(aug.winrate * 100).toFixed(2)}%</span>
                            </div>
                          </div>
                        </div>

                        <p className={`text-[11px] mt-1 font-semibold tabular-nums ${
                          aug.winrate >= 0.55 ? 'text-emerald-400' :
                          aug.winrate >= 0.5 ? 'text-amber-400' :
                          'text-gray-400'
                        }`}>
                          {(aug.winrate * 100).toFixed(0)}%
                        </p>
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