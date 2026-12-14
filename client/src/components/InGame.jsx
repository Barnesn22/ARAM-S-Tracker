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
      <div className="flex ml-16 h-screen items-center justify-center text-gray-400 text-sm">
        Waiting for live game data...
      </div>
    );
  }

  const playerChamp = champByKey[player.championId];
  const winrate = getWinrate(player.championId, winrates) || 0;

  return (
    <div className="flex ml-16 h-screen text-[#f0f0f0] overflow-hidden">

      {/* LEFT TEAM */}
      <div className="hidden lg:flex lg:flex-col lg:gap-3 lg:p-6 lg:justify-center lg:w-[22%]">
        <div className="pb-2.5 mb-1 border-b border-blue-500/35">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-400">
            Team Blue
          </h3>
        </div>
        <div className="flex flex-col gap-2.5">
          {teamOne.map((participant) => (
            <div key={participant.championId}>
              <TeamChampCard 
                champ={champByKey[participant.championId]} 
                player={player}
                scores={scores}
                name={participant.riotIdGameName} 
              />
            </div>
          ))}
        </div>
      </div>

      {/* CENTER */}
      <div className="flex-1 flex flex-col items-center justify-center p-4 lg:p-6 min-w-0">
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
      <div className="hidden lg:flex lg:flex-col lg:gap-3 lg:p-6 lg:justify-center lg:w-[22%]">
        <div className="pb-2.5 mb-1 border-b border-red-500/35 text-right">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-red-400">
            Team Red
          </h3>
        </div>
        <div className="flex flex-col gap-2.5">
          {teamTwo.map((participant) => (
            <div key={participant.championId}>
              <TeamChampCard 
                champ={champByKey[participant.championId]}
                player={player}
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
