import { useNavigate } from "react-router-dom";

function isCompletedItem(item, itemMap) {
  if (!item || item.consumable) return false;
  const meta = itemMap?.[item.itemID];
  if (!meta) return false;
  if (meta.tags?.includes("Consumable")) return false;
  const buildsInto = meta.into && meta.into.length > 0;
  const buildsFrom = meta.from && meta.from.length > 0;
  return !buildsInto && buildsFrom;
}

function TeamChampCard({
  champ,
  align = "left",
  player,
  participant,
  itemMap,
  scores,
  name
}) {
  const navigate = useNavigate();
  const isPlayer = parseInt(champ.key) === player.championId;
  const score = scores?.[name];

  const handleExploreClick = async (e) => {
    e.stopPropagation();

    let items = participant?.items || [];
    try {
      if (window.electronAPI?.getPlayerList) {
        const rawList = await window.electronAPI.getPlayerList();
        if (Array.isArray(rawList)) {
          const liveMatch = rawList.find(
            (p) =>
              p.championName === champ.name ||
              (name && (p.riotIdGameName === name || p.summonerName === name))
          );
          if (liveMatch?.items) {
            items = liveMatch.items;
          }
        }
      }
    } catch (err) {
      console.error("Failed to refresh player list for Data Explorer:", err);
    }

    const now = Date.now();
    const initialFilters = [
      {
        id: now + Math.random(),
        type: "champion",
        value: String(champ.key),
        label: champ.name,
        image: champ.image,
        exclude: false
      },
      ...items
        .filter((item) => isCompletedItem(item, itemMap))
        .map((item, idx) => {
          const meta = itemMap?.[item.itemID];
          return {
            id: now + idx + 1 + Math.random(),
            type: "item",
            value: String(item.itemID),
            label: meta?.name || item.displayName,
            image: meta?.image || null,
            exclude: false
          };
        })
    ];

    navigate("/data-explorer", { state: { initialFilters } });
  };
  
  return (
    <div
      className={`flex items-center gap-3 p-2.5 rounded-lg w-full border transition-colors duration-150
        ${isPlayer
          ? "bg-ice/10 border-ice/50"
          : "bg-secondary border-white/[0.07] hover:bg-accent hover:border-white/15"}
        ${align === "right" ? "flex-row-reverse text-right" : ""}`}
    >
      <img
        src={champ.image}
        alt={champ.name}
        className={`w-12 h-12 rounded-md object-cover border shrink-0 ${
          isPlayer ? "border-ice/50" : "border-white/10"
        }`}
      />

      <div className="flex flex-col min-w-0 flex-1">
        <div className={`flex items-center gap-1.5 ${align === "right" ? "flex-row-reverse" : ""}`}>
          <span className="truncate text-sm font-semibold text-white">
            {champ.name}
          </span>
          {isPlayer && (
            <span className="shrink-0 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded bg-ice/15 text-ice border border-ice/30">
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

      <button
        type="button"
        onClick={handleExploreClick}
        title={`Explore ${champ.name} & completed items`}
        className="shrink-0 p-1.5 rounded-md text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
      >
        <i className="fa-regular fa-compass text-sm" />
      </button>
    </div>
  );
}

export default TeamChampCard;
