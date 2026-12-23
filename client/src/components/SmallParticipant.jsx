import ChampionDisplay from "./ChampionDisplay";

const SmallParticipant = ({ participant, champByKey, isSelf = false, onParticipantSelect }) => {
  const canOpenProfile = Boolean(participant.puuid && onParticipantSelect);
  const handleClick = (event) => {
    event.stopPropagation();
    if (canOpenProfile) onParticipantSelect(participant);
  };
  const handleKeyDown = (event) => {
    if (canOpenProfile && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      event.stopPropagation();
      onParticipantSelect(participant);
    }
  };
    
  return (
    <div className="flex items-center gap-2 text-xs w-[120px]" onClick={handleClick}>
      <ChampionDisplay
        champId={participant.champ_id}
        champByKey={champByKey}
        size={20}
      />
      <span
        className={`${isSelf ? "font-bold text-amber-300" : "text-white"} truncate ${canOpenProfile ? "cursor-pointer hover:underline" : ""}`}
        role={canOpenProfile ? "button" : undefined}
        tabIndex={canOpenProfile ? 0 : undefined}
        onKeyDown={handleKeyDown}
        title={canOpenProfile ? `View ${participant.summoner_name || "player"}'s match history` : undefined}
      >
        {participant.summoner_name}
      </span>
    </div>
  );
};

export default SmallParticipant;
