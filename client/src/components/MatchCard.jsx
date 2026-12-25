import { useState } from "react";
import React from "react";
import ChampionDisplay from "./ChampionDisplay.jsx";
import SmallParticipant from "./SmallParticipant.jsx";

const calculateParticipantScores = (participants = []) => {
  if (!participants.length) return new Map();

  const rawScores = participants.map((p) => {
    const kills = Number(p.kills || 0);
    const deaths = Number(p.deaths || 0);
    const assists = Number(p.assists || 0);
    const damage = Number(p.total_damage_dealt || 0);
    const taken = Number(p.total_damage_taken || 0);
    const healing = Number(p.total_heal || 0);
    const gold = Number(p.gold_earned || 0);
    const kda = deaths > 0 ? (kills + assists) / deaths : kills + assists;
    return (Math.min(kda, 10) * 4) + (damage / 1000) + (healing / 2000) + (taken / 4000) + (gold / 1000) + ((p.win === 1 || p.win === true) ? 10 : 0);
  });
  const mean = rawScores.reduce((sum, score) => sum + score, 0) / rawScores.length;
  const variance = rawScores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / rawScores.length;
  const stdDev = Math.sqrt(variance);

  return new Map(participants.map((p, i) => [
    p.puuid || `${p.champ_id}-${i}`,
    Math.max(0, Math.min(100, Math.round(50 + (stdDev ? 15 * (rawScores[i] - mean) / stdDev : 0)))),
  ]));
};

const MatchCard = React.memo(({ match, champByKey, itemMap, augmentMap, onParticipantSelect }) => {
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
  const participantScores = calculateParticipantScores(match.participants);
  const teamMvpKeys = new Set([team1, team2].flatMap((team) => {
    if (!team.length) return [];
    const mvp = team.reduce((best, participant) => {
      const bestScore = participantScores.get(best.puuid || `${best.champ_id}-${match.participants.indexOf(best)}`) ?? 50;
      const score = participantScores.get(participant.puuid || `${participant.champ_id}-${match.participants.indexOf(participant)}`) ?? 50;
      return score > bestScore ? participant : best;
    });
    return [mvp.puuid || `${mvp.champ_id}-${match.participants.indexOf(mvp)}`];
  }));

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

        {/* Column Headers (Desktop >= md) */}
        <div className="hidden md:grid grid-cols-12 gap-2 px-3 py-1 text-[11px] text-gray-400 bg-black/30 border-b border-white/5">
          <div className="col-span-4">Player</div>
          <div className="col-span-2 text-center">KDA</div>
          <div className="col-span-3">Damage Dealt</div>
          <div className="col-span-2 text-right">Taken / Heal</div>
          <div className="col-span-1 text-right">Score</div>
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
            const participantKey = p.puuid || `${p.champ_id}-${match.participants.indexOf(p)}`;
            const score = participantScores.get(participantKey) ?? 50;
            const isTeamMvp = teamMvpKeys.has(participantKey);
            const items = (p.items || []).filter((itemId) => Number(itemId) > 0);

            return (
              <div
                key={p.puuid || `${p.champ_id}-${idx}`}
                role={p.puuid && onParticipantSelect ? "button" : undefined}
                tabIndex={p.puuid && onParticipantSelect ? 0 : undefined}
                onClick={() => p.puuid && onParticipantSelect?.(p)}
                onKeyDown={(event) => {
                  if (p.puuid && onParticipantSelect && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    onParticipantSelect(p);
                  }
                }}
                className={`px-3 py-2 md:py-1.5 text-xs ${
                  isSelf
                    ? isWin
                      ? "bg-blue-500/20"
                      : "bg-red-500/20"
                    : "bg-black/15 hover:bg-white/5"
                } ${p.puuid && onParticipantSelect ? "cursor-pointer" : ""}`}
                title={p.puuid && onParticipantSelect ? `View ${p.summoner_name || "player"}'s match history` : undefined}
              >
                {/* Mobile 2-line + items layout (< md) */}
                <div className="md:hidden flex flex-col gap-1.5">
                  <div className="flex items-start gap-2.5">
                    <div className="shrink-0 pt-0.5">
                      <ChampionDisplay
                        champId={p.champ_id}
                        champByKey={champByKey}
                        size={32}
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="grid grid-cols-[1.1fr_1.2fr_0.9fr_0.5fr] gap-1.5 items-center">
                        {/* KDA */}
                        <div className="text-left">
                          <div className="text-gray-200 font-medium leading-tight">
                            {k}/{d}/{a}
                          </div>
                          <div className="text-[10px] text-gray-400 leading-tight mt-0.5">
                            {kda.toFixed(2)}:1
                          </div>
                        </div>

                        {/* Damage Dealt + Bar */}
                        <div>
                          <div className="text-[11px] text-gray-200 leading-tight mb-1">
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
                        <div className="text-right text-[11px] leading-tight">
                          <div className="text-gray-300">{(taken / 1000).toFixed(1)}k</div>
                          <div className="text-emerald-400/90 mt-0.5">{(heal / 1000).toFixed(1)}k</div>
                        </div>

                        {/* Score */}
                        <div className={`text-right text-[11px] font-bold font-mono tabular-nums ${score >= 75 ? "text-amber-300" : "text-white"}`}>
                          {score}
                        </div>
                      </div>

                      {/* Items row */}
                      <div className="flex items-center justify-between gap-2 mt-1.5">
                        <div className="flex items-center gap-0.5 shrink-0">
                          {Array.from({ length: 6 }).map((_, itemIndex) => {
                            const itemId = items[itemIndex];
                            const item = itemId ? itemMap?.[itemId] : null;
                            return item?.image ? (
                              <img
                                key={`${itemId}-${itemIndex}`}
                                src={item.image}
                                alt={item.name || `Item ${itemId}`}
                                title={item.name || `Item ${itemId}`}
                                className="w-5 h-5 rounded-sm border border-white/10"
                              />
                            ) : (
                              <div
                                key={`empty-${itemIndex}`}
                                className="w-5 h-5 rounded-sm border border-white/10 bg-white/[0.04]"
                              />
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-1 min-w-0">
                          <span className={`text-[10px] truncate ${isSelf ? "font-bold text-white" : "text-gray-400"}`}>
                            {p.summoner_name || "Unknown"}
                          </span>
                          {isTeamMvp && (
                            <span className="shrink-0 text-amber-300 text-[10px] leading-none" title="Team MVP">
                              ★
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Desktop row (>= md) */}
                <div className="hidden md:grid grid-cols-12 gap-2 items-center">
                {/* Champion + Name */}
                <div className="col-span-4 flex items-center gap-2 min-w-0">
                  <ChampionDisplay
                    champId={p.champ_id}
                    champByKey={champByKey}
                    size={28}
                  />
                  <div className="flex items-center gap-1 min-w-0 flex-1">
                    <span
                      className={`truncate ${
                        isSelf ? "font-bold text-white" : "text-gray-200"
                      }`}
                      title={p.summoner_name || "Unknown"}
                    >
                      {p.summoner_name || "Unknown"}
                    </span>
                    {isTeamMvp && (
                      <span
                        className="shrink-0 text-amber-300 text-[10px] leading-none"
                        title="Team MVP"
                        aria-label="Team MVP"
                      >
                        ★
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0 ml-auto">
                    {Array.from({ length: 6 }).map((_, itemIndex) => {
                      const itemId = items[itemIndex];
                      const item = itemId ? itemMap?.[itemId] : null;
                      return item?.image ? (
                        <img
                          key={`${itemId}-${itemIndex}`}
                          src={item.image}
                          alt={item.name || `Item ${itemId}`}
                          title={item.name || `Item ${itemId}`}
                          className="w-5 h-5 rounded-sm border border-white/10"
                        />
                      ) : (
                        <div
                          key={`empty-${itemIndex}`}
                          className="w-5 h-5 rounded-sm border border-white/10 bg-white/[0.04]"
                        />
                      );
                    })}
                  </div>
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

                {/* Player score */}
                <div className={`col-span-1 text-right text-[11px] font-bold font-mono tabular-nums ${score >= 75 ? "text-amber-300" : "text-white"}`} title={`Gold: ${(gold / 1000).toFixed(1)}k`}>
                  {score}
                </div>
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
        className="flex flex-wrap sm:grid sm:grid-cols-[76px_180px_auto_1fr_16px] items-center gap-3 px-4 py-3 cursor-pointer hover:bg-white/[0.04] transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        {/* Game Info */}
        <div className="w-20 shrink-0">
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
              {pKills}/<span className="text-red-400">{pDeaths}</span>/{pAssists}
            </div>
            <div className="text-xs font-mono tabular-nums text-gray-300">
              {pKda.toFixed(2)}:1 <span className="font-sans text-gray-400">KDA</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-gray-400 mt-0.5">
              {Number(player.total_damage_dealt || 0).toLocaleString()} dmg
            </div>
            <div className={`text-[11px] font-mono font-semibold tabular-nums mt-0.5 ${(participantScores.get(player.puuid || `${player.champ_id}-${match.participants.indexOf(player)}`) ?? 50) >= 75 ? "text-amber-300" : "text-white"}`}>
              Score {participantScores.get(player.puuid || `${player.champ_id}-${match.participants.indexOf(player)}`) ?? 50}
            </div>
          </div>
        </div>

        {/* Augments (2x2) + Player Items (6 slots) */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="grid grid-cols-2 gap-1 shrink-0">
            {Array.from({ length: 4 }).map((_, augIndex) => {
              const validAugments = (player.augments || player.player_augments || []).filter((augId) => Number(augId) > 0);
              const augId = validAugments[augIndex];
              const aug = augId ? augmentMap?.[augId] : null;
              return aug?.image ? (
                <img
                  key={`${augId}-${augIndex}`}
                  src={aug.image}
                  alt={aug.name || `Augment ${augId}`}
                  title={aug.name || `Augment ${augId}`}
                  className="w-4 h-4 rounded-sm border border-white/10"
                />
              ) : (
                <div
                  key={`empty-aug-${augIndex}`}
                  className="w-4 h-4 rounded-sm border border-white/10 bg-white/[0.04]"
                />
              );
            })}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {Array.from({ length: 6 }).map((_, itemIndex) => {
              const validItems = (player.items || []).filter((itemId) => Number(itemId) > 0);
              const itemId = validItems[itemIndex];
              const item = itemId ? itemMap?.[itemId] : null;
              return item?.image ? (
                <img
                  key={`${itemId}-${itemIndex}`}
                  src={item.image}
                  alt={item.name || `Item ${itemId}`}
                  title={item.name || `Item ${itemId}`}
                  className="w-7 h-7 sm:w-10 sm:h-10 rounded-sm border border-white/10"
                />
              ) : (
                <div
                  key={`empty-${itemIndex}`}
                  className="w-7 h-7 sm:w-10 sm:h-10 rounded-sm border border-white/10 bg-white/[0.04]"
                />
              );
            })}
          </div>
        </div>

        {/* Team Columns */}
        <div className="hidden md:flex gap-5 ml-auto justify-end">
          <div className="flex flex-col gap-1">
            {team1.map(p => (
              <SmallParticipant
                key={p.puuid}
                participant={p}
                champByKey={champByKey}
                isSelf={Boolean(p.puuid && player.puuid && p.puuid === player.puuid)}
                onParticipantSelect={onParticipantSelect}
              />
            ))}
          </div>

          <div className="flex flex-col gap-1">
            {team2.map(p => (
              <SmallParticipant
                key={p.puuid}
                participant={p}
                champByKey={champByKey}
                isSelf={Boolean(p.puuid && player.puuid && p.puuid === player.puuid)}
                onParticipantSelect={onParticipantSelect}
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
