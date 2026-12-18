import React, { useState, useEffect, useCallback } from "react";
import ProfileStats from "../components/ProfileStats.jsx";
import MatchHistory from "../components/MatchHistory.jsx";
import ChampionFilterDropdown from "../components/ChampionFilterDropdown.jsx";
import apiClient from "../api/client.js";
import * as db from "../api/db.js";
import { isStatic } from "../utils/staticMode.js";
import { useLocation } from "react-router-dom";

const ProfilePage = ({ champByKey }) => {
  const location = useLocation();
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

  const handleParticipantSelect = useCallback(async (participant) => {
    if (!participant?.puuid) {
      setError("This participant does not have a linked account.");
      return;
    }

    setLoading(true);
    setError("");
    setSelectedChampion("");
    setProfileMatches(null);
    setProfileStats(null);
    setCurrentPuuid(participant.puuid);
    if (participant.summoner_name) setGameName(participant.summoner_name);
    if (participant.tagline) setTagLine(participant.tagline);

    try {
      const validMatches = await db.getSummonerMatches(participant.puuid);
      setProfileMatches(validMatches);
      if (validMatches.length > 0) {
        const wins = validMatches.filter((m) => m.player?.win === 1).length;
        setProfileStats({ winrate: wins / validMatches.length, games_played: validMatches.length });
      }
    } catch (err) {
      console.error("Error loading participant history:", err);
      setError(err.message || "Failed to fetch participant match history");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const summoner = location.state?.summoner;
    if (summoner?.puuid) handleParticipantSelect(summoner);
  }, [location.state, handleParticipantSelect]);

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
    if (!gameName || !currentPuuid) return;
    const effectiveTagLine = tagLine || "NA1";

    setIsUpdating(true);
    setError("");

    try {
        if (window.electronAPI?.fetchMatchHistory) {
          console.log("Fetching latest matches via LCU for:", `${gameName}#${effectiveTagLine}`);
          const lcuMatches = await window.electronAPI.fetchMatchHistory(currentPuuid, 100);
          if (window.electronAPI?.db?.ingestLcuMatches) {
            const ingestResult = await window.electronAPI.db.ingestLcuMatches(lcuMatches);
            console.log("Parquet ingestion result:", ingestResult);
          }
        } else if (!isStatic()) {
          console.log("Starting ingestion for:", `${gameName}#${effectiveTagLine}`);
          const ingestionResult = await apiClient.ingestSummonerData(gameName, effectiveTagLine);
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
    <div className="p-6 flex flex-col items-center custom-scrollbar min-h-full">
      <div className="w-full max-w-5xl mb-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-secondary border border-accent rounded-lg p-4">
          <div>
            <h1 className="font-header text-xl font-bold text-white tracking-tight">
              Summoner Profile
            </h1>
            <p className="text-xs text-gray-400 mt-0.5">
              Search a Riot ID to view ARAM Mayhem stats and match history
            </p>
          </div>

          <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              className="w-44 sm:w-52 px-3 py-2 text-sm rounded-md border border-accent bg-primary text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 transition-colors"
              value={gameName}
              onChange={(e) => setGameName(e.target.value)}
              placeholder="Game Name"
            />
            <div className="flex items-center">
              <span className="text-gray-500 text-sm mr-1.5 font-mono">#</span>
              <input
                type="text"
                className="w-24 px-3 py-2 text-sm rounded-md border border-accent bg-primary text-white placeholder-gray-500 font-mono focus:outline-none focus:border-blue-500 transition-colors"
                value={tagLine}
                onChange={(e) => setTagLine(e.target.value)}
                placeholder="NA1"
              />
            </div>
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-500 text-white font-header text-sm font-medium px-4 py-2 rounded-md border border-transparent transition-colors cursor-pointer"
            >
              Search
            </button>
            {!isStatic() && (
              <button
                type="button"
                onClick={handleUpdate}
                disabled={!currentPuuid || isUpdating}
                className="bg-primary hover:border-gray-400 text-gray-200 font-header text-sm font-medium px-4 py-2 rounded-md border border-accent transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {isUpdating ? "Updating..." : "Update"}
              </button>
            )}
          </form>
        </div>

        {loading && (
          <div className="mt-4 px-4 py-3 rounded-lg bg-secondary border border-accent text-sm text-gray-300">
            Loading summoner matches...
          </div>
        )}
        {error && (
          <div className="mt-4 px-4 py-3 rounded-lg bg-red-950/40 border border-red-500/40 text-sm text-red-300">
            {error}
          </div>
        )}
      </div>

      {(profileStats || profileMatches) && (
        <div className="w-full max-w-5xl flex flex-col lg:flex-row gap-5 items-start">
          {profileStats && (
            <ProfileStats
              stats={profileStats}
              filteredStats={selectedChampion ? filteredStats : null}
              selectedChampion={selectedChampion}
              champByKey={champByKey}
              matches={filteredMatches}
              onChampionSelect={setSelectedChampion}
            />
          )}

          {profileMatches && (
            <div className="flex-1 min-w-0 w-full p-4 flex flex-col rounded-lg bg-secondary border border-accent">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-accent/60">
                <div>
                  <h2 className="font-header text-base font-bold text-white">
                    Match History
                  </h2>
                  <p className="text-xs text-gray-400 font-mono tabular-nums mt-0.5">
                    {selectedChampion
                      ? `${filteredMatches.length} ${filteredMatches.length === 1 ? "match" : "matches"} on ${champByKey?.[selectedChampion]?.name || "Champion"}`
                      : `${filteredMatches.length} ${filteredMatches.length === 1 ? "match" : "matches"} recorded`}
                  </p>
                </div>

                <div className="w-56">
                  <ChampionFilterDropdown
                    champByKey={champByKey}
                    selectedChampion={selectedChampion}
                    onChampionSelect={setSelectedChampion}
                  />
                </div>
              </div>

              {filteredMatches.length > 0 ? (
                <MatchHistory
                  matches={filteredMatches}
                  champByKey={champByKey}
                  onParticipantSelect={handleParticipantSelect}
                />
              ) : (
                <div className="py-10 text-center text-sm text-gray-400">
                  No matches found for this filter.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ProfilePage;
