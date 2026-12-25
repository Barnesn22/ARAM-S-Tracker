import ChampionDisplay from "./ChampionDisplay";

const SmallParticipant = ({ participant, champByKey, isSelf = false, onParticipantSelect }) => {
  const canOpenProfile = Boolean(participant.puuid && onParticipantSelect);
  const handleClick = (event) => {
    event.stopPropagation();
    if (canOpenProfile) onParticipantSelect(participant);
  };
    
  return (
    <div className="flex items-center gap-2 text-xs w-[120px]">
      <ChampionDisplay
        champId={participant.champ_id}
        champByKey={champByKey}
        size={20}
      />
      {canOpenProfile ? (
        <button
          type="button"
          onClick={handleClick}
          className={`p-0 bg-transparent border-0 text-left ${isSelf ? "font-bold text-amber-300" : "text-white"} truncate cursor-pointer hover:underline focus-visible:outline-2 focus-visible:outline-ice rounded`}
          title={`View ${participant.summoner_name || "player"}'s match history`}
        >
          {participant.summoner_name}
        </button>
      ) : (
        <span className={`${isSelf ? "font-bold text-amber-300" : "text-white"} truncate`}>
          {participant.summoner_name}
        </span>
      )}
    </div>
  );
};

export default SmallParticipant;
