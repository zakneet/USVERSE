/** Best times on each way, kept on this device. */
const KEY = 'usverse.world.race';
export type Times = Record<string, number>;

export function times(): Times {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Times;
    return all && typeof all === 'object' ? all : {};
  } catch {
    return {};
  }
}
/** Keeps a time if it was better; tells the best one and whether it is new. */
export function keepTime(id: string, time: number) {
  const all = times();
  const old = typeof all[id] === 'number' ? all[id] : null;
  const best = old === null ? time : Math.min(old, time);
  // Yesterday's race of the day is over.
  if (id.startsWith('daily')) for (const k of Object.keys(all)) if (k.startsWith('daily') && k !== id) delete all[k];
  all[id] = best;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // A full or locked storage: the race was still flown.
  }
  return { best, record: old !== null && time < old };
}
