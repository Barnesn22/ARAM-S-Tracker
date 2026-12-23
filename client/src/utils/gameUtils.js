export const getWinrate = (champId, winrates) => {
  const champ = winrates.find(c => c.champ_id === Number(champId));
  return champ ? champ.winrate : 0;
};

export const winrateColor = (wr) =>
  wr > 0.52 ? "text-emerald-400" :
  wr < 0.48 ? "text-rose-400" :
  "text-zinc-200";
