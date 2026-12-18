import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { searchSummoners } from "../api/db.js";

export default function ChampionSearch({ champions }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [showResults, setShowResults] = useState(false);
  const [filteredChamps, setFilteredChamps] = useState([]);
  const [filteredSummoners, setFilteredSummoners] = useState([]);
  const [searchingSummoners, setSearchingSummoners] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const query = searchTerm.trim();
    if (!query) {
      setFilteredChamps([]);
      setFilteredSummoners([]);
      setSearchingSummoners(false);
      return;
    }

    const filtered = champions.filter(champ =>
      champ.name.toLowerCase().includes(query.toLowerCase())
    ).slice(0, 5);
    setFilteredChamps(filtered);
    setFilteredSummoners([]);

    if (query.length < 2) {
      setFilteredSummoners([]);
      setSearchingSummoners(false);
      return;
    }

    let active = true;
    setSearchingSummoners(true);
    const timeout = setTimeout(async () => {
      try {
        const summoners = await searchSummoners(query);
        if (active) setFilteredSummoners(Array.isArray(summoners) ? summoners : []);
      } catch {
        if (active) setFilteredSummoners([]);
      } finally {
        if (active) setSearchingSummoners(false);
      }
    }, 75);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [searchTerm, champions]);

  const handleChampionClick = (champId) => {
    navigate(`/champion/${champId}`);
    setSearchTerm("");
    setShowResults(false);
  };

  const handleSummonerClick = (summoner) => {
    navigate("/profile", { state: { summoner } });
    setSearchTerm("");
    setShowResults(false);
  };

  const hasResults = filteredChamps.length > 0 || filteredSummoners.length > 0 || searchingSummoners;

  return (
    <div className="relative">
      <input
        type="text"
        placeholder="Search champions or summoners..."
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        onFocus={() => setShowResults(true)}
        onBlur={() => setTimeout(() => setShowResults(false), 200)} // Delay to allow click
        className="w-full px-4 py-2 bg-primary text-white placeholder:text-gray-500 rounded-lg border border-accent focus:border-brass focus:outline-none"
      />
      
      {searchTerm && (
        <div
          onClick={() => setSearchTerm("")}
          className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-white text-lg leading-none cursor-pointer"
        >
          ✕
        </div>
      )}

      {/* Search Results Dropdown */}
      {showResults && searchTerm.trim() && (
        <div className="absolute top-full mt-1 w-full bg-primary border border-accent rounded-lg shadow-lg z-50 max-h-64 overflow-y-auto custom-scrollbar">
          {filteredChamps.length > 0 && (
            <>
              <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-gray-500">Champions</div>
          {filteredChamps.map((champ) => (
            <div
              key={champ.id}
              onClick={() => handleChampionClick(champ.key)}
              className="flex items-center gap-3 p-3 hover:bg-accent cursor-pointer transition-colors"
            >
              <img
                src={champ.image}
                alt={champ.name}
                className="w-8 h-8 rounded"
              />
              <span className="text-white">{champ.name}</span>
            </div>
          ))}
            </>
          )}
          {filteredSummoners.length > 0 && (
            <>
              <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-gray-500">Summoners</div>
              {filteredSummoners.map((summoner) => (
                <button
                  key={summoner.puuid}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => handleSummonerClick(summoner)}
                  className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left hover:bg-accent cursor-pointer transition-colors"
                >
                  <span className="text-white">{summoner.summoner_name || "Unknown summoner"}</span>
                  <span className="text-xs text-gray-400">#{summoner.tagline || ""}{summoner.region ? ` · ${summoner.region}` : ""}</span>
                </button>
              ))}
            </>
          )}
          {!hasResults && searchTerm.trim().length >= 2 && (
            <div className="px-3 py-3 text-sm text-gray-400">No matching champions or summoners</div>
          )}
          {searchingSummoners && (
            <div className="px-3 py-2 text-xs text-gray-500">Searching summoners…</div>
          )}
        </div>
      )}
    </div>
  );
}
