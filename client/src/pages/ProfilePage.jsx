import React, { useState, useEffect, useCallback } from "react";
import ProfileStats from "../components/ProfileStats.jsx";
import MatchHistory from "../components/MatchHistory.jsx";
import ChampionFilterDropdown from "../components/ChampionFilterDropdown.jsx";
import apiClient from "../api/client.js";
import * as db from "../api/db.js";
import { isStatic } from "../utils/staticMode.js";

const ProfilePage = ({ champByKey }) => {
  const [gameName, setGameName] = useState("");
  const [tagLine, setTagLine] = useState("");
  const [profileMatches, setProfileMatches] = useState(null);
  const [profileStats, setProfileStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState([]);
  const [isUpdating, setIsUpdating] = useState(false);
  const [currentPuuid, setCurrentPuuid] = useState(null);
  const [selectedChampion, setSelectedChampion] = useState("");

  const handleSearch = useCallback(async (e) => {
    if (e) e.preventDefault();
    if (!gameName) return;

    setLoading(true);
    setError("");
    setProfileMatches(null);
    setProfileStats(null);

    try {
        // inside handleSearch's try block:
        const summoner = await window.electronAPI.fetchSummonerInfo(gameName, tagLine || "NA1");
        const puuid = summoner.puuid;
        setCurrentPuuid(puuid);

        const validMatches = await db.getSummonerMatches(puuid);
        setProfileMatches(validMatches);

        if (validMatches.length > 0) {
          const wins = validMatches.filter(m => m.player?.win === 1).length;
          setProfileStats({ winrate: wins / validMatches.length, games_played: validMatches.length });
        }
        console.log("Final matches from database:", validMatches);
        
    } catch (err) {
        console.error("Error in handleSearch:", err);
        setError(err.message || 'Failed to fetch summoner data');
    } finally {
        setLoading(false);
    }
    }, [gameName, tagLine]);

  // Filter matches based on selected champion
  const filteredMatches = profileMatches ? profileMatches.filter(match => {
    if (!selectedChampion) return true;
    return match.player.champ_id.toString() === selectedChampion;
  }) : [];

  // Calculate filtered statistics
  const filteredStats = React.useMemo(() => {
    if (!filteredMatches || filteredMatches.length === 0) {
      return { winrate: 0, games_played: 0 };
    }
    
    const wins = filteredMatches.filter(match => match.player?.win === 1).length;
    const totalGames = filteredMatches.length;
    const winRate = wins / totalGames;
    
    return { winrate: winRate, games_played: totalGames };
  }, [filteredMatches]);

  const handleUpdate = useCallback(async () => {
    console.log("searching")
    if (!gameName || !tagLine || !currentPuuid) return;

    setIsUpdating(true);
    setError("");

    try {
        if (window.electronAPI?.fetchMatchHistory) {
          console.log("Fetching latest matches via LCU for:", `${gameName}#${tagLine}`);
          const lcuMatches = await window.electronAPI.fetchMatchHistory(currentPuuid, 100);
          if (window.electronAPI?.db?.ingestLcuMatches) {
            const ingestResult = await window.electronAPI.db.ingestLcuMatches(lcuMatches);
            console.log("Parquet ingestion result:", ingestResult);
          }
        } else if (!isStatic()) {
          console.log("Starting ingestion for:", `${gameName}#${tagLine}`);
          const ingestionResult = await apiClient.ingestSummonerData(gameName, tagLine);
          console.log("Ingestion result:", ingestionResult);
        }

        // Refresh data from DuckDB / API
        await handleSearch();
        
    } catch (err) {
        console.error("Error in handleUpdate:", err);
        setError(err.message || 'Failed to update summoner data');
    } finally {
        setIsUpdating(false);
    }
  }, [gameName, tagLine, currentPuuid, handleSearch]);

  return (
    <div className="p-5 flex flex-col items-center custom-scrollbar">
      <div className="p-5">
        <h1 className="font-header text-2xl font-bold">Search Profile</h1>

        <form onSubmit={handleSearch} className="flex mt-2 gap-5">
          <input
            type="text"
            className="w-1/2 p-2 rounded-lg border border-accent bg-secondary"
            value={gameName}
            onChange={(e) => setGameName(e.target.value)}
            placeholder="Enter game name"
          />
          <input
            type="text"
            className="w-1/4 p-2 rounded-lg border border-accent bg-secondary"
            value={tagLine}
            onChange={(e) => setTagLine(e.target.value)}
            placeholder="Enter tag line"
          />
          <button type="submit" className="!bg-black font-header font-medium px-4 py-2 rounded-lg hover:bg-gray-800 transition-colors">Search</button>
          {!isStatic() && (
            <button type="button" onClick={handleUpdate} disabled={!currentPuuid || isUpdating} /* ... */>
              {isUpdating ? 'Updating...' : 'Update'}
            </button>
          )}
        </form>
      </div>

      {loading && <p>Loading...</p>}
      {error && <p className="text-red-500 pl-20">{error}</p>}

      <div className="w-3/4 flex">

        {profileStats && 
            <ProfileStats 
              stats={profileStats}
              filteredStats={selectedChampion ? filteredStats : null}
              selectedChampion={selectedChampion}
              champByKey={champByKey}
            />
        }

        {profileMatches && (
          <div className="p-4 flex-col w-2/3 flex rounded-lg bg-secondary border border-accent">
            {/* Champion Filter Dropdown */}
            <div className="mb-4">
              <label className="block text-sm font-medium mb-2">Filter by Champion:</label>
              <ChampionFilterDropdown
                champByKey={champByKey}
                selectedChampion={selectedChampion}
                onChampionSelect={setSelectedChampion}
              />
              {selectedChampion && (
                <div className="mt-2 text-sm text-gray-400">
                  Showing {filteredMatches.length} {filteredMatches.length === 1 ? 'match' : 'matches'} for {champByKey[selectedChampion]?.name}
                </div>
              )}
            </div>
            <MatchHistory
              matches={filteredMatches}
              champByKey={champByKey}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default ProfilePage;