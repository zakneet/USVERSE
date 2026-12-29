/** Best times out of the tower, kept on this device. Alone and together count apart. */
const KEY = 'usverse.world.escape';
export type Times = Record<string, { time: number; stars: number }>;

export function times(): Times {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Times;
    return all && typeof all === 'object' ? all : {};
  } catch {
    return {};
  }
}
export function keepTime(id: string, time: number, stars: number, duo: boolean) {
  const all = times();
  const k = `${id}${duo ? '+' : ''}`;
  const old = typeof all[k]?.time === 'number' ? all[k] : null;
  // Yesterday's tower is closed.
  if (id.startsWith('daily')) for (const o of Object.keys(all)) if (o.startsWith('daily') && !o.startsWith(id)) delete all[o];
  all[k] = { time: old ? Math.min(old.time, time) : time, stars: Math.max(old?.stars ?? 0, stars) };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // A full or locked storage: we still got out.
  }
  return { best: all[k].time, record: old !== null && time < old.time };
}
export const starsOf = (all: Times, id: string) => Math.max(all[id]?.stars ?? 0, all[`${id}+`]?.stars ?? 0);
