function TeamChampCard({
  champ,
  align = "left",
  player,
  scores,
  name
}) {
  const isPlayer = parseInt(champ.key) === player.championId;
  const score = scores?.[name];
  
  return (
    <div
      className={`flex items-center gap-3 p-2.5 rounded-lg w-full border transition-colors duration-150
        ${isPlayer
          ? "bg-[#1f2e2b] border-emerald-500/60"
          : "bg-[#232336] border-[#34344a] hover:bg-[#2a2a40] hover:border-[#464663]"}
        ${align === "right" ? "flex-row-reverse text-right" : ""}`}
    >
      <img
        src={champ.image}
        alt={champ.name}
        className={`w-12 h-12 rounded-md object-cover border shrink-0 ${
          isPlayer ? "border-emerald-500/60" : "border-[#3f3f58]"
        }`}
      />

      <div className="flex flex-col min-w-0 flex-1">
        <div className={`flex items-center gap-1.5 ${align === "right" ? "flex-row-reverse" : ""}`}>
          <span className="truncate text-sm font-semibold text-white">
            {champ.name}
          </span>
          {isPlayer && (
            <span className="shrink-0 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              You
            </span>
          )}
        </div>

        <span className="truncate text-xs text-gray-400">
          {name}
        </span>

        <div className={`flex items-center gap-1.5 mt-0.5 ${align === "right" ? "justify-end" : ""}`}>
          <span className="text-[11px] font-medium text-gray-400">MVP</span>
          <span className={`text-xs font-semibold tabular-nums ${
            score && score > 50 ? "text-amber-400" : "text-gray-200"
          }`}>
            {score ?? "--"}
          </span>
        </div>
      </div>
    </div>
  );
}

export default TeamChampCard;