import { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import {
  getChampions,
  getItems,
  getAugments,
  getExplorerData,
  getExplorerItems,
  getExplorerAugments,
  getExplorerGamesCount
} from "../api/db.js";

export default function DataExplorer({ champByKey, augmentMap, itemMap }) {
  const location = useLocation();
  const [filters, setFilters] = useState(() => location.state?.initialFilters || []);
  const [results, setResults] = useState([]);
  const [itemStats, setItemStats] = useState([]);
  const [augmentStats, setAugmentStats] = useState([]);
  const [totalGames, setTotalGames] = useState(0);
  const [minGames, setMinGames] = useState(0);
  const [loading, setLoading] = useState(false);
  const [champions, setChampions] = useState([]);
  const [items, setItems] = useState([]);
  const [augments, setAugments] = useState([]);
  const [newFilterQuery, setNewFilterQuery] = useState('');
  const [newFilterOpen, setNewFilterOpen] = useState(false);
  const [newFilterExclude, setNewFilterExclude] = useState(false);
  const [activeTab, setActiveTab] = useState('champions');
  const [sortConfig, setSortConfig] = useState({ key: 'games', direction: 'desc' });

  // Load filter options on mount
  useEffect(() => {
    const loadFilterOptions = async () => {
      try {
        const [champsData, itemsData, augmentsData] = await Promise.all([
          getChampions(),
          getItems(),
          getAugments()
        ]);

        const enrichedItems = itemsData.map(i => ({
          ...i,
          meta: (itemMap && itemMap[i.key]) || itemMap?.[i.item_id]
        }));

        const enrichedAugments = augmentsData.map(a => ({
          ...a,
          meta: (augmentMap && augmentMap[a.key]) || augmentMap?.[a.augment_id]
        }));

        setChampions(champsData);
        setItems(enrichedItems);
        setAugments(enrichedAugments);
      } catch (error) {
        console.error('Error loading filter options:', error);
      }
    };

    loadFilterOptions();
  }, []);

  // Convert champion name to ID
  const getChampionIdByName = (nameOrId) => {
    if (!isNaN(nameOrId)) {
      return nameOrId;
    }

    for (const [champId, champData] of Object.entries(champByKey)) {
      if (champData.name && champData.name.toLowerCase() === nameOrId.toLowerCase()) {
        return champId;
      }
    }

    return nameOrId;
  };

  // Fetch data when filters change
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);

      const filterParams = {
        champions: filters
          .filter(f => f.type === 'champion' && !f.exclude && f.value && f.value.trim() !== '')
          .map(f => getChampionIdByName(f.value)),
        items: filters
          .filter(f => f.type === 'item' && !f.exclude && f.value && f.value.trim() !== '')
          .map(f => f.value),
        augments: filters
          .filter(f => f.type === 'augment' && !f.exclude && f.value && f.value.trim() !== '')
          .map(f => f.value),
        excludeChampions: filters
          .filter(f => f.type === 'champion' && f.exclude && f.value && f.value.trim() !== '')
          .map(f => getChampionIdByName(f.value)),
        excludeItems: filters
          .filter(f => f.type === 'item' && f.exclude && f.value && f.value.trim() !== '')
          .map(f => f.value),
        excludeAugments: filters
          .filter(f => f.type === 'augment' && f.exclude && f.value && f.value.trim() !== '')
          .map(f => f.value)
      };

      if (
        filterParams.champions.length === 0 &&
        filterParams.items.length === 0 &&
        filterParams.augments.length === 0 &&
        filterParams.excludeChampions.length === 0 &&
        filterParams.excludeItems.length === 0 &&
        filterParams.excludeAugments.length === 0
      ) {
        setResults([]);
        setItemStats([]);
        setAugmentStats([]);
        setTotalGames(0);
        setLoading(false);
        return;
      }

      try {
        const [championData, itemData, augmentData, gamesCount] = await Promise.all([
          getExplorerData(filterParams),
          filterParams.champions.length === 1 || filterParams.augments.length > 0
            ? getExplorerItems(filterParams.champions.length === 1 ? filterParams.champions[0] : null, filterParams)
            : Promise.resolve([]),
          filterParams.champions.length === 1
            ? getExplorerAugments(filterParams.champions[0], filterParams)
            : Promise.resolve([]),
          getExplorerGamesCount(filterParams)
        ]);

        const enrichedItems = itemData.map(i => ({
          ...i,
          meta: (itemMap && itemMap[i.key]) || itemMap?.[i.item_id]
        }));

        const enrichedAugments = augmentData.map(a => ({
          ...a,
          meta: (augmentMap && augmentMap[a.key]) || augmentMap?.[a.augment_id]
        }));

        const isFullItem = (meta) => {
          if (!meta) return false;
          if (Array.isArray(meta.into) && meta.into.length > 0) return false;
          if (meta.gold?.total != null && meta.gold.total < 1500) return false;
          return true;
        };

        const filterByMinGames = (data) => data.filter(item => item.games >= minGames);

        setResults(filterByMinGames(championData));
        setItemStats(filterByMinGames(enrichedItems).filter(i => isFullItem(i.meta)));
        setAugmentStats(filterByMinGames(enrichedAugments));
        setTotalGames(gamesCount.total_games || 0);
      } catch (error) {
        console.error('Error fetching explorer data:', error);
        setResults([]);
        setItemStats([]);
        setAugmentStats([]);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [filters, minGames, champByKey]);

  const addFilterFromSuggestion = (type, value, label, image = null) => {
    const filterId = Date.now() + Math.random();
    setFilters(prev => [...prev, { id: filterId, type, value, label, image, exclude: newFilterExclude }]);
    setNewFilterQuery('');
    setNewFilterOpen(false);
  };

  const toggleFilterExclude = (id) => {
    setFilters(prev => prev.map(f => (f.id === id ? { ...f, exclude: !f.exclude } : f)));
  };

  const removeFilter = (id) => {
    setFilters(filters.filter(f => f.id !== id));
  };

  const clearAllFilters = () => {
    setFilters([]);
    setNewFilterQuery('');
    setNewFilterOpen(false);
  };

  const getChampionNameById = (champId) => champByKey[champId]?.name || `Champion ${champId}`;
  const getChampionImageById = (champId) => champByKey[champId]?.image || null;

  const getFilteredChampions = (query) => {
    if (!query || typeof query !== 'string') return [];
    const lowerQuery = query.toLowerCase();
    return Object.entries(champByKey)
      .filter(([, champ]) => champ.name && champ.name.toLowerCase().includes(lowerQuery))
      .slice(0, 8);
  };

  const getFilteredItems = (query) => {
    if (!query || typeof query !== 'string') return [];
    const lowerQuery = query.toLowerCase();
    return items
      .filter(item =>
        item.item_id.toString().includes(lowerQuery) ||
        (item.meta?.name && item.meta.name.toLowerCase().includes(lowerQuery))
      )
      .slice(0, 8);
  };

  const getFilteredAugments = (query) => {
    if (!query || typeof query !== 'string') return [];
    const lowerQuery = query.toLowerCase();
    return augments
      .filter(augment =>
        augment.augment_id.toString().includes(lowerQuery) ||
        (augment.meta?.nameTRA && augment.meta.nameTRA.toLowerCase().includes(lowerQuery)) ||
        (augment.meta?.name && augment.meta.name.toLowerCase().includes(lowerQuery))
      )
      .slice(0, 8);
  };

  const handleNewFilterKeyDown = (e) => {
    if (e.key !== 'Enter' || newFilterQuery.trim() === '') return;
    e.preventDefault();

    const matchedChamps = getFilteredChampions(newFilterQuery);
    if (matchedChamps.length > 0) {
      const [, champ] = matchedChamps[0];
      addFilterFromSuggestion('champion', champ.name, champ.name, champ.image);
      return;
    }

    const matchedItems = getFilteredItems(newFilterQuery);
    if (matchedItems.length > 0) {
      const item = matchedItems[0];
      const label = item.meta?.name || `Item ${item.item_id}`;
      addFilterFromSuggestion('item', item.item_id.toString(), label, item.meta?.image);
      return;
    }

    const matchedAugments = getFilteredAugments(newFilterQuery);
    if (matchedAugments.length > 0) {
      const augment = matchedAugments[0];
      const label = augment.meta?.nameTRA || augment.meta?.name || `Augment ${augment.augment_id}`;
      const img = augment.meta?.img || augment.meta?.image;
      addFilterFromSuggestion('augment', augment.augment_id.toString(), label, img);
    }
  };

  const handleSort = (key) => {
    let direction = 'desc';
    if (sortConfig.key === key && sortConfig.direction === 'desc') {
      direction = 'asc';
    }
    setSortConfig({ key, direction });
  };

  const PRIOR_GAMES = 30;
  const getAdjustedWinrate = (row) => {
    const games = row.games || 0;
    const wins = (row.winrate || 0) * games;
    return (wins + 0.5 * PRIOR_GAMES) / (games + PRIOR_GAMES);
  };

  const sortData = (data) => {
    const sortedData = [...data];
    if (sortConfig.key === 'games') {
      sortedData.sort((a, b) => (sortConfig.direction === 'desc' ? b.games - a.games : a.games - b.games));
    } else if (sortConfig.key === 'winrate') {
      sortedData.sort((a, b) => (sortConfig.direction === 'desc' ? b.winrate - a.winrate : a.winrate - b.winrate));
    } else if (sortConfig.key === 'adjustedWinrate') {
      sortedData.sort((a, b) =>
        sortConfig.direction === 'desc'
          ? getAdjustedWinrate(b) - getAdjustedWinrate(a)
          : getAdjustedWinrate(a) - getAdjustedWinrate(b)
      );
    } else if (sortConfig.key === 'delta') {
      sortedData.sort((a, b) => (sortConfig.direction === 'desc' ? (b.delta ?? 0) - (a.delta ?? 0) : (a.delta ?? 0) - (b.delta ?? 0)));
    }
    return sortedData;
  };

  const singleChampSelected = filters.filter(f => f.type === 'champion' && f.value).length === 1;
  const hasAugmentFilter = filters.some(f => f.type === 'augment' && f.value && f.value.trim() !== '');
  const canViewItems = singleChampSelected || hasAugmentFilter;
  const hasAnyFilter = filters.some(f => f.value && f.value.trim() !== '');

  const activeRows =
    activeTab === 'champions' ? sortData(results) :
    activeTab === 'items' ? sortData(itemStats) :
    sortData(augmentStats);

  const winrateColor = (wr) =>
    wr > 0.52 ? 'text-emerald-400' :
    wr < 0.48 ? 'text-rose-400' :
    'text-zinc-200';

  const deltaColor = (d) =>
    d > 0.0005 ? 'text-emerald-400' :
    d < -0.0005 ? 'text-rose-400' :
    'text-zinc-400';

  const formatDelta = (d) => {
    if (d == null || isNaN(d)) return '—';
    const pct = (d * 100).toFixed(1);
    return d > 0.0005 ? `+${pct}%` : `${pct}%`;
  };

  return (
    <div className="p-6 lg:p-8 min-h-screen bg-primary text-[#EDF4FF]">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.07] pb-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-ice font-semibold mb-1">
              Matchup &amp; Build Query
            </p>
            <h1 className="text-3xl font-bold text-[#EDF4FF] font-header tracking-tight">
              Data Explorer
            </h1>
          </div>

          <div className="flex items-center gap-6 text-sm">
            <div className="flex flex-col sm:items-end">
              <span className="text-[11px] uppercase tracking-wider text-zinc-400">Sample Size</span>
              <span className="font-mono text-lg font-semibold text-white tabular-nums">
                {hasAnyFilter ? `${totalGames.toLocaleString()} games` : '—'}
              </span>
            </div>
          </div>
        </header>

        {/* Filters + Results side-by-side */}
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6 items-start">
          {/* Query Filters Panel */}
          <section className="bg-secondary/80 rounded-xl border border-white/[0.07] p-5 flex flex-col gap-5">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300 font-header">
                Query Filters
              </h2>
              {filters.length > 0 && (
                <button
                  onClick={clearAllFilters}
                  className="bg-transparent border-0 p-0 text-xs text-[#A7B8D1] hover:text-[#EDF4FF] transition-colors cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            {/* Active Filters + Always-empty unified input */}
            <div className="flex flex-col gap-2">
              {filters.map(filter => (
                <div key={filter.id} className="flex items-center gap-2">
                  <div className="flex-1 min-w-0 bg-accent border border-white/10 rounded px-3 py-2 flex items-center gap-2.5">
                    {filter.image && (
                      <img src={filter.image} alt={filter.label} className="w-5 h-5 rounded-sm shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-brass leading-none mb-0.5">
                        {filter.type}
                      </span>
                      <span className="block text-sm text-zinc-100 truncate">
                        {filter.label || filter.value}
                      </span>
                    </div>
                    <button
                      onClick={() => removeFilter(filter.id)}
                      className="bg-transparent border-0 p-1 text-base leading-none text-zinc-200 hover:text-rose-400 transition-colors cursor-pointer shrink-0"
                      aria-label={`Remove ${filter.type} filter`}
                    >
                      ×
                    </button>
                  </div>
                  <button
                    onClick={() => toggleFilterExclude(filter.id)}
                    className={`px-2.5 py-2 text-xs font-medium rounded border transition-colors cursor-pointer shrink-0 ${
                      filter.exclude
                        ? 'bg-[#4A2A3A] text-[#FF8A8A] border-[#FF6B6B]'
                        : 'bg-[#263A5C] text-[#EDF4FF] border-[#3D5782] hover:brightness-110'
                    }`}
                  >
                    {filter.exclude ? 'Excluded' : 'Exclude'}
                  </button>
                </div>
              ))}

              {/* Always-empty unified search line */}
              <div className="relative flex items-center gap-2">
                <input
                  type="text"
                  value={newFilterQuery}
                  onChange={(e) => {
                    setNewFilterQuery(e.target.value);
                    setNewFilterOpen(true);
                  }}
                  onFocus={() => setNewFilterOpen(true)}
                  onBlur={() => setTimeout(() => setNewFilterOpen(false), 200)}
                  onKeyDown={handleNewFilterKeyDown}
                  placeholder="Type a champion, item, or augment..."
                  className="flex-1 min-w-0 px-3 py-2 text-sm bg-primary text-white border border-white/10 rounded focus:outline-none focus:border-brass transition-colors placeholder:text-zinc-600"
                />
                <button
                  type="button"
                  onClick={() => setNewFilterExclude(prev => !prev)}
                  className={`px-2.5 py-2 text-xs font-medium rounded border transition-colors cursor-pointer shrink-0 ${
                    newFilterExclude
                      ? 'bg-[#4A2A3A] text-[#FF8A8A] border-[#FF6B6B]'
                      : 'bg-[#263A5C] text-[#EDF4FF] border-[#3D5782] hover:brightness-110'
                  }`}
                >
                  {newFilterExclude ? 'Excluding' : 'Exclude'}
                </button>
                {newFilterOpen && newFilterQuery.trim() !== '' && (() => {
                  const matchedChamps = getFilteredChampions(newFilterQuery).slice(0, 5);
                  const matchedItems = getFilteredItems(newFilterQuery).slice(0, 5);
                  const matchedAugments = getFilteredAugments(newFilterQuery).slice(0, 5);
                  const hasMatches = matchedChamps.length > 0 || matchedItems.length > 0 || matchedAugments.length > 0;

                  return (
                    <div className="absolute top-full left-0 right-0 bg-accent border border-white/15 rounded mt-1 max-h-64 overflow-y-auto z-20">
                      {matchedChamps.map(([id, champ]) => (
                        <div
                          key={`champ-${id}`}
                          onClick={() => addFilterFromSuggestion('champion', champ.name, champ.name, champ.image)}
                          className="flex items-center justify-between px-3 py-2 hover:bg-white/5 cursor-pointer border-b border-white/5 last:border-b-0 text-sm"
                        >
                          <div className="flex items-center min-w-0">
                            {champ.image && (
                              <img src={champ.image} alt={champ.name} className="w-5 h-5 mr-2.5 rounded-sm shrink-0" />
                            )}
                            <span className="text-zinc-100 truncate">{champ.name}</span>
                          </div>
                          <span className="text-[10px] uppercase tracking-wider text-zinc-500 ml-2 shrink-0">Champion</span>
                        </div>
                      ))}
                      {matchedItems.map(item => {
                        const label = item.meta?.name || `Item ${item.item_id}`;
                        return (
                          <div
                            key={`item-${item.item_id}`}
                            onClick={() => addFilterFromSuggestion('item', item.item_id.toString(), label, item.meta?.image)}
                            className="flex items-center justify-between px-3 py-2 hover:bg-white/5 cursor-pointer border-b border-white/5 last:border-b-0 text-sm"
                          >
                            <div className="flex items-center min-w-0">
                              {item.meta?.image && (
                                <img src={item.meta.image} alt={label} className="w-5 h-5 mr-2.5 rounded-sm shrink-0" />
                              )}
                              <span className="text-zinc-100 truncate">{label}</span>
                            </div>
                            <span className="text-[10px] uppercase tracking-wider text-zinc-500 ml-2 shrink-0">Item</span>
                          </div>
                        );
                      })}
                      {matchedAugments.map(augment => {
                        const label = augment.meta?.nameTRA || augment.meta?.name || `Augment ${augment.augment_id}`;
                        const img = augment.meta?.img || augment.meta?.image;
                        return (
                          <div
                            key={`aug-${augment.augment_id}`}
                            onClick={() => addFilterFromSuggestion('augment', augment.augment_id.toString(), label, img)}
                            className="flex items-center justify-between px-3 py-2 hover:bg-white/5 cursor-pointer border-b border-white/5 last:border-b-0 text-sm"
                          >
                            <div className="flex items-center min-w-0">
                              {img && (
                                <img src={img} alt={label} className="w-5 h-5 mr-2.5 rounded-sm shrink-0" />
                              )}
                              <span className="text-zinc-100 truncate">{label}</span>
                            </div>
                            <span className="text-[10px] uppercase tracking-wider text-zinc-500 ml-2 shrink-0">Augment</span>
                          </div>
                        );
                      })}
                      {!hasMatches && (
                        <div className="px-3 py-2.5 text-xs text-zinc-500">No matches</div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* Minimum Games */}
          <div className="pt-4 border-t border-white/8 flex items-center justify-between">
            <label htmlFor="min-games-input" className="text-xs font-medium text-zinc-400">
              Minimum Games
            </label>
            <input
              id="min-games-input"
              type="number"
              min="0"
              value={minGames}
              onChange={(e) => setMinGames(Number(e.target.value))}
              className="w-24 px-2.5 py-1.5 text-sm font-mono tabular-nums bg-primary text-white border border-white/10 rounded focus:outline-none focus:border-brass text-right"
            />
          </div>
        </section>

        {/* Right Canvas: Results Table */}
        <main className="flex flex-col min-w-0">
          {/* Tabs */}
          <div className="flex items-center gap-6 border-b border-white/8 mb-6">
            <button
              onClick={() => setActiveTab('champions')}
              className={`bg-transparent border-0 border-b-2 rounded-none px-1 py-2.5 text-sm font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                activeTab === 'champions'
                  ? 'text-[#58B4FF] border-[#58B4FF]'
                  : 'text-[#A7B8D1] border-transparent hover:text-[#EDF4FF]'
              }`}
            >
              Teammates
            </button>
            <button
              onClick={() => setActiveTab('items')}
              disabled={!canViewItems}
              className={`bg-transparent border-0 border-b-2 rounded-none px-1 py-2.5 text-sm font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:text-[#5F7190] disabled:border-transparent disabled:cursor-not-allowed ${
                activeTab === 'items'
                  ? 'text-[#58B4FF] border-[#58B4FF]'
                  : 'text-[#A7B8D1] border-transparent hover:text-[#EDF4FF]'
              }`}
            >
              Items
            </button>
            <button
              onClick={() => setActiveTab('augments')}
              disabled={!singleChampSelected}
              className={`bg-transparent border-0 border-b-2 rounded-none px-1 py-2.5 text-sm font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:text-[#5F7190] disabled:border-transparent disabled:cursor-not-allowed ${
                activeTab === 'augments'
                  ? 'text-[#58B4FF] border-[#58B4FF]'
                  : 'text-[#A7B8D1] border-transparent hover:text-[#EDF4FF]'
              }`}
            >
              Augments
            </button>
          </div>

          {loading ? (
            <div className="flex items-center gap-3 py-16 text-sm text-zinc-400">
              <div className="w-4 h-4 border-2 border-white/15 border-t-brass rounded-full animate-spin" />
              <span>Running query...</span>
            </div>
          ) : activeRows.length === 0 ? (
            <div className="border border-white/8 bg-secondary rounded p-10 text-center">
              <p className="text-sm font-medium text-zinc-300">
                {!hasAnyFilter
                  ? 'No active filters'
                  : activeTab === 'items' && !canViewItems
                  ? 'Select a single champion or an augment to inspect items'
                  : activeTab === 'augments' && !singleChampSelected
                  ? 'Select a single champion to inspect augments'
                  : 'No matching records'}
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                {!hasAnyFilter
                  ? 'Add a champion, item, or augment in the left panel to begin.'
                  : 'Try lowering the minimum games threshold or adjusting your filters.'}
              </p>
            </div>
          ) : (
            <div className="bg-secondary/80 rounded-xl border border-white/[0.07] overflow-hidden">
              {/* Mobile card list (< md) */}
              <div className="md:hidden">
                <div className="flex items-center gap-1.5 px-3 py-2 bg-secondary border-b border-white/8 overflow-x-auto text-xs">
                  <span className="text-zinc-400 shrink-0 mr-1">Sort:</span>
                  {[
                    { key: 'games', label: 'Games' },
                    { key: 'winrate', label: 'Win%' },
                    { key: 'adjustedWinrate', label: 'Adj. Win%' },
                    { key: 'delta', label: 'Delta' },
                  ].map((col) => (
                    <button
                      key={col.key}
                      onClick={() => handleSort(col.key)}
                      className={`px-2 py-1 rounded text-xs font-medium shrink-0 transition-colors ${
                        sortConfig.key === col.key
                          ? 'bg-ice/20 text-ice border border-ice/40'
                          : 'bg-accent/50 text-zinc-300 border border-white/10'
                      }`}
                    >
                      {col.label} {sortConfig.key === col.key ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
                    </button>
                  ))}
                </div>

                <div className="divide-y divide-white/5">
                  {activeRows.map((result, index) => {
                    const img =
                      activeTab === 'champions'
                        ? getChampionImageById(result.key)
                        : activeTab === 'items'
                        ? result.meta?.image
                        : (result.meta?.image || result.meta?.img);

                    const label =
                      activeTab === 'champions'
                        ? getChampionNameById(result.key)
                        : activeTab === 'items'
                        ? (result.meta?.name || `Item ${result.key}`)
                        : (result.meta?.nameTRA || result.meta?.name || `Augment ${result.key}`);

                    const filterType =
                      activeTab === 'champions'
                        ? 'champion'
                        : activeTab === 'items'
                        ? 'item'
                        : 'augment';

                    const handleRowClick = () => {
                      const value = String(result.key);
                      if (filters.some(f => f.type === filterType && String(f.value) === value)) {
                        return;
                      }
                      addFilterFromSuggestion(filterType, value, label, img || null);
                    };

                    return (
                      <div
                        key={result.key ?? index}
                        onClick={handleRowClick}
                        className="p-3 hover:bg-white/[0.03] active:bg-white/[0.06] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          {img && (
                            <img
                              src={img}
                              alt={label}
                              className="w-8 h-8 rounded-sm border border-white/10 object-cover shrink-0"
                            />
                          )}
                          <span className="font-medium text-zinc-100 truncate">{label}</span>
                        </div>

                        <div className="grid grid-cols-4 gap-2 mt-2.5 pt-2 border-t border-white/[0.05] text-center text-xs">
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-zinc-400">Games</div>
                            <div className="font-mono tabular-nums text-zinc-300 mt-0.5">
                              {result.games.toLocaleString()}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-zinc-400">Win%</div>
                            <div className={`font-mono tabular-nums font-semibold mt-0.5 ${winrateColor(result.winrate)}`}>
                              {(result.winrate * 100).toFixed(1)}%
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-zinc-400">Adj.</div>
                            <div className={`font-mono tabular-nums font-semibold mt-0.5 ${winrateColor(getAdjustedWinrate(result))}`}>
                              {(getAdjustedWinrate(result) * 100).toFixed(1)}%
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-zinc-400">Delta</div>
                            <div className={`font-mono tabular-nums font-medium mt-0.5 ${deltaColor(result.delta)}`}>
                              {formatDelta(result.delta)}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Desktop table (>= md) */}
              <div className="hidden md:block">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/8 bg-secondary text-left text-[11px] uppercase tracking-wider text-zinc-400">
                    <th className="py-3 px-4 font-semibold">
                      {activeTab === 'champions' ? 'Champion' : activeTab === 'items' ? 'Item' : 'Augment'}
                    </th>
                    <th
                      onClick={() => handleSort('games')}
                      className="py-3 px-4 font-semibold text-right cursor-pointer hover:text-white transition-colors select-none w-32"
                    >
                      Games {sortConfig.key === 'games' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
                    </th>
                    <th
                      onClick={() => handleSort('winrate')}
                      className="py-3 px-4 font-semibold text-right cursor-pointer hover:text-white transition-colors select-none w-32"
                    >
                      Win Rate {sortConfig.key === 'winrate' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
                    </th>
                    <th
                      onClick={() => handleSort('adjustedWinrate')}
                      title="Bayesian-smoothed win rate (30-game prior at 50%) to reduce extremes from low playrate"
                      className="py-3 px-4 font-semibold text-right cursor-pointer hover:text-white transition-colors select-none w-36"
                    >
                      Adj. Win Rate {sortConfig.key === 'adjustedWinrate' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
                    </th>
                    <th
                      onClick={() => handleSort('delta')}
                      className="py-3 px-4 font-semibold text-right cursor-pointer hover:text-white transition-colors select-none w-28"
                    >
                      Delta {sortConfig.key === 'delta' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeRows.map((result, index) => {
                    const img =
                      activeTab === 'champions'
                        ? getChampionImageById(result.key)
                        : activeTab === 'items'
                        ? result.meta?.image
                        : (result.meta?.image || result.meta?.img);

                    const label =
                      activeTab === 'champions'
                        ? getChampionNameById(result.key)
                        : activeTab === 'items'
                        ? (result.meta?.name || `Item ${result.key}`)
                        : (result.meta?.nameTRA || result.meta?.name || `Augment ${result.key}`);

                    const filterType =
                      activeTab === 'champions'
                        ? 'champion'
                        : activeTab === 'items'
                        ? 'item'
                        : 'augment';

                    const handleRowClick = () => {
                      const value = String(result.key);
                      if (filters.some(f => f.type === filterType && String(f.value) === value)) {
                        return;
                      }
                      addFilterFromSuggestion(filterType, value, label, img || null);
                    };

                    return (
                      <tr
                        key={result.key ?? index}
                        onClick={handleRowClick}
                        title={`Add ${label} to filters`}
                        className="border-b border-white/5 last:border-b-0 hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-4">
                          <div className="relative group flex items-center gap-3">
                            {img && (
                              <img
                                src={img}
                                alt={label}
                                className="w-8 h-8 rounded-sm border border-white/10 object-cover shrink-0"
                              />
                            )}
                            <span className="font-medium text-zinc-100">{label}</span>

                            {(activeTab === 'items' || activeTab === 'augments') && result.meta && (
                              <div className="pointer-events-none hidden group-hover:block absolute left-0 top-full mt-1.5 z-50 w-72 rounded-lg border border-white/15 bg-secondary/95 p-3 text-xs text-zinc-200 shadow-xl backdrop-blur-sm">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <span className="font-semibold text-white">{label}</span>
                                  {activeTab === 'items' && result.meta.gold?.total != null && (
                                    <span className="font-mono text-amber-400">{result.meta.gold.total}g</span>
                                  )}
                                </div>
                                {activeTab === 'items' && result.meta.plaintext && (
                                  <p className="text-zinc-400 mb-1.5">{result.meta.plaintext}</p>
                                )}
                                {(result.meta.description || result.meta.desc) && (
                                  <div
                                    className="text-zinc-300 leading-relaxed [&_stats]:block [&_stats]:text-ice [&_stats]:mb-1 [&_attention]:text-amber-300 [&_passive]:text-amber-200 [&_active]:text-amber-200"
                                    dangerouslySetInnerHTML={{
                                      __html: result.meta.description || result.meta.desc
                                    }}
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-300">
                          {result.games.toLocaleString()}
                        </td>
                        <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${winrateColor(result.winrate)}`}>
                          {(result.winrate * 100).toFixed(1)}%
                        </td>
                        <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${winrateColor(getAdjustedWinrate(result))}`}>
                          {(getAdjustedWinrate(result) * 100).toFixed(1)}%
                        </td>
                        <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${deltaColor(result.delta)}`}>
                          {formatDelta(result.delta)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </main>
        </div>
      </div>
    </div>
  );
}
