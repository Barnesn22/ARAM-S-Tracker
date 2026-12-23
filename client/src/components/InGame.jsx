import TeamChampCard from "./TeamChampCard";
import CenterChampView from "./CenterChampView";
import { getWinrate } from "../utils/gameUtils";

export default function InGame({ 
  player, 
  teamOne, 
  teamTwo, 
  scores, 
  winrates, 
  champByKey, 
  itemMap,
  augmentMap
}) {
  if (!player || !player.championId) {
    return (
      <div className="flex h-full items-center justify-center text-[#8B9BB4] text-sm">
        Waiting for live game data...
      </div>
    );
  }

  const playerChamp = champByKey[player.championId];
  const winrate = getWinrate(player.championId, winrates) || 0;

  return (
    <div className="flex min-h-full flex-col text-[#EDF2F7] bg-primary lg:h-full lg:flex-row lg:overflow-hidden">

      {/* LEFT TEAM */}
      <div className="flex flex-col gap-2 p-3 lg:justify-center lg:w-[24%] lg:border-r lg:border-white/[0.07] lg:p-4">
        <div className="flex items-baseline justify-between pb-2.5 mb-1 border-b border-ice/30">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ice">
            Team Blue
          </h3>
          <span className="font-mono text-[10px] text-[#8B9BB4]">{teamOne.length} players</span>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-col lg:gap-2.5">
          {teamOne.map((participant) => (
            <div key={participant.championId}>
              <TeamChampCard 
                champ={champByKey[participant.championId]} 
                player={player}
                participant={participant}
                itemMap={itemMap}
                scores={scores}
                name={participant.riotIdGameName} 
              />
            </div>
          ))}
        </div>
      </div>

      {/* CENTER */}
      <div className="order-first flex min-w-0 flex-col items-center justify-center p-3 lg:order-none lg:flex-1 lg:p-5">
        <div className="w-full h-full flex items-center">
          <CenterChampView 
            champ={playerChamp}
            winrate={winrate}
            itemMap={itemMap}
            augmentMap={augmentMap}
          />
        </div>
      </div>

      {/* RIGHT TEAM */}
      <div className="flex flex-col gap-2 p-3 lg:justify-center lg:w-[24%] lg:border-l lg:border-white/[0.07] lg:p-4">
        <div className="flex items-baseline justify-between pb-2.5 mb-1 border-b border-brass/30 text-right">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-brass">
            Team Red
          </h3>
          <span className="font-mono text-[10px] text-[#8B9BB4]">{teamTwo.length} players</span>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-col lg:gap-2.5">
          {teamTwo.map((participant) => (
            <div key={participant.championId}>
              <TeamChampCard 
                champ={champByKey[participant.championId]}
                player={player}
                participant={participant}
                itemMap={itemMap}
                align="right"
                scores={scores}
                name={participant.riotIdGameName} 
              />
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
