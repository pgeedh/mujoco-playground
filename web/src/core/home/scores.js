// Best score per mission, kept in this browser only.
const KEY = "mujoco-playground-best";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const bestScore = (id) => read()[id];
export function saveScore(id, score) {
  const all = read(), record = !(all[id] >= score);
  if (record) { all[id] = score; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage blocked in some iframes */ } }
  return record;
}
