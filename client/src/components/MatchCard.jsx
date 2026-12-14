import { useState } from "react";
import React from "react";
import ChampionDisplay from "./ChampionDisplay.jsx";
import SmallParticipant from "./SmallParticipant.jsx";

const MatchCard = React.memo(({ match, champByKey }) => {
  const [expanded, setExpanded] = useState(false);
  const player = match.player;

  const team1 = match.participants.filter(p => p.team_id === 100);
  const team2 = match.participants.filter(p => p.team_id === 200);

  function formatDuration(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;

    return `${mins}m ${secs}s`;
  }

  function formatDate(timestamp) {
    if (!timestamp) return "";
    return new Date(timestamp).toLocaleDateString("en-US", {
      month: "2-digit",
      day: "2-digit",
      year: "2-digit",
    });
  }

  const maxDamage = Math.max(
    1,
    ...(match.participants || []).map(p => Number(p.total_damage_dealt || 0))
  );

  const renderTeamTable = (team, teamLabel) => {
    const isWin = team[0]?.win === 1 || team[0]?.win === true;
    const totalKills = team.reduce((sum, p) => sum + Number(p.kills || 0), 0);
    const totalGold = team.reduce((sum, p) => sum + Number(p.gold_earned || 0), 0);

    return (
      <div className="mb-3 last:mb-0 rounded-md overflow-hidden border border-white/10">
        {/* Team Header */}
        <div
          className={`flex items-center justify-between px-3 py-1.5 text-xs font-semibold ${
            isWin ? "bg-blue-950/70 text-blue-300" : "bg-red-950/70 text-red-300"
          }`}
        >
          <span>
            {isWin ? "Victory" : "Defeat"} ({teamLabel})
          </span>
          <div className="flex items-center gap-4 text-gray-300 font-normal">
            <span>Kills: <strong className="text-white">{totalKills}</strong></span>
            <span>Gold: <strong className="text-amber-300">{(totalGold / 1000).toFixed(1)}k</strong></span>
          </div>
        </div>

        {/* Column Headers */}
        <div className="grid grid-cols-12 gap-2 px-3 py-1 text-[11px] text-gray-400 bg-black/30 border-b border-white/5">
          <div className="col-span-4">Player</div>
          <div className="col-span-2 text-center">KDA</div>
          <div className="col-span-3">Damage Dealt</div>
          <div className="col-span-2 text-right">Taken / Heal</div>
          <div className="col-span-1 text-right">Gold</div>
        </div>

        {/* Participant Rows */}
        <div className="divide-y divide-white/5">
          {team.map((p, idx) => {
            const k = Number(p.kills || 0);
            const d = Number(p.deaths || 0);
            const a = Number(p.assists || 0);
            const kda = d > 0 ? (k + a) / d : k + a;
            const dmg = Number(p.total_damage_dealt || 0);
            const dmgPct = Math.min(100, (dmg / maxDamage) * 100);
            const taken = Number(p.total_damage_taken || 0);
            const heal = Number(p.total_heal || 0);
            const gold = Number(p.gold_earned || 0);
            const isSelf = p.puuid && player.puuid && p.puuid === player.puuid;

            return (
              <div
                key={p.puuid || `${p.champ_id}-${idx}`}
                className={`grid grid-cols-12 gap-2 items-center px-3 py-1.5 text-xs ${
                  isSelf
                    ? isWin
                      ? "bg-blue-500/20"
                      : "bg-red-500/20"
                    : "bg-black/15 hover:bg-white/5"
                }`}
              >
                {/* Champion + Name */}
                <div className="col-span-4 flex items-center gap-2 min-w-0">
                  <ChampionDisplay
                    champId={p.champ_id}
                    champByKey={champByKey}
                    size={28}
                  />
                  <span
                    className={`truncate ${
                      isSelf ? "font-bold text-white" : "text-gray-200"
                    }`}
                    title={p.summoner_name || "Unknown"}
                  >
                    {p.summoner_name || "Unknown"}
                  </span>
                </div>

                {/* KDA */}
                <div className="col-span-2 text-center">
                  <div className="text-gray-200 font-medium">
                    {k}/{d}/{a}
                  </div>
                  <div className="text-[10px] text-gray-400">
                    {kda.toFixed(2)}:1
                  </div>
                </div>

                {/* Damage Dealt + Bar */}
                <div className="col-span-3">
                  <div className="text-[11px] text-gray-200 mb-0.5">
                    {dmg.toLocaleString()}
                  </div>
                  <div className="w-full h-1.5 bg-black/40 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        isWin ? "bg-blue-500" : "bg-red-500"
                      }`}
                      style={{ width: `${dmgPct}%` }}
                    />
                  </div>
                </div>

                {/* Taken / Heal */}
                <div className="col-span-2 text-right text-[11px]">
                  <div className="text-gray-300">{(taken / 1000).toFixed(1)}k</div>
                  <div className="text-emerald-400/90">{(heal / 1000).toFixed(1)}k</div>
                </div>

                {/* Gold */}
                <div className="col-span-1 text-right text-[11px] text-amber-300 font-medium">
                  {(gold / 1000).toFixed(1)}k
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const isPlayerWin = player.win === 1 || player.win === true;
  const pKills = Number(player.kills || 0);
  const pDeaths = Number(player.deaths || 0);
  const pAssists = Number(player.assists || 0);
  const pKda = pDeaths > 0 ? (pKills + pAssists) / pDeaths : pKills + pAssists;

  return (
    <div
      className={`flex flex-col rounded-lg overflow-hidden my-2.5 border border-accent border-l-4 ${
        isPlayerWin
          ? "border-l-blue-500 bg-blue-950/20"
          : "border-l-red-500 bg-red-950/20"
      }`}
    >
      {/* CLICKABLE COLLAPSED VIEW */}
      <div
        className="flex items-center gap-4 px-4 py-3 cursor-pointer hover:bg-white/[0.04] transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        {/* Game Info */}
        <div className="w-24 shrink-0">
          <div
            className={`text-xs font-bold uppercase tracking-wider ${
              isPlayerWin ? "text-blue-400" : "text-red-400"
            }`}
          >
            {isPlayerWin ? "Victory" : "Defeat"}
          </div>
          <div className="text-xs font-mono tabular-nums text-gray-300 mt-1">
            {formatDate(match.game_creation)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-gray-400">
            {formatDuration(match.game_duration)}
          </div>
        </div>

        {/* Big Champion + KDA */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="big-champ shrink-0">
            <ChampionDisplay
              champId={player.champ_id}
              champByKey={champByKey}
              size={56}
            />
          </div>

          <div className="min-w-0">
            <div className="font-mono font-bold text-base tabular-nums text-white">
              {pKills} / <span className="text-red-400">{pDeaths}</span> / {pAssists}
            </div>
            <div className="text-xs font-mono tabular-nums text-gray-300">
              {pKda.toFixed(2)}:1 <span className="font-sans text-gray-400">KDA</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-gray-400 mt-0.5">
              {Number(player.total_damage_dealt || 0).toLocaleString()} dmg
            </div>
          </div>
        </div>

        {/* Team Columns */}
        <div className="hidden sm:flex gap-5 ml-auto">
          <div className="flex flex-col gap-1">
            {team1.map(p => (
              <SmallParticipant
                key={p.puuid}
                participant={p}
                champByKey={champByKey}
              />
            ))}
          </div>

          <div className="flex flex-col gap-1">
            {team2.map(p => (
              <SmallParticipant
                key={p.puuid}
                participant={p}
                champByKey={champByKey}
              />
            ))}
          </div>
        </div>

        {/* Expand Chevron */}
        <div className="ml-auto sm:ml-2 text-gray-400 shrink-0">
          <svg
            className={`w-4 h-4 transition-transform duration-150 ${expanded ? "rotate-180" : ""}`}
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fillRule="evenodd"
              d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
              clipRule="evenodd"
            />
          </svg>
        </div>
      </div>

      {/* EXPANDED VIEW */}
      {expanded && (
        <div className="p-3 pt-2.5 border-t border-accent bg-primary/60">
          {renderTeamTable(team1, "Blue Team")}
          {renderTeamTable(team2, "Red Team")}
        </div>
      )}
    </div>
  );
});

export default MatchCard;