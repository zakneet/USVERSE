/** The best evening in each kitchen, kept on this device. */
const KEY = 'usverse.world.kitchen';
export type Best = Record<string, { stars: number; score: number }>;

export function bests(): Best {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Best;
    return all && typeof all === 'object' ? all : {};
  } catch {
    return {};
  }
}
/** Keeps an evening if it was better. Alone and together count apart. */
export function keepBest(id: string, stars: number, score: number, duo: boolean): { best: number; record: boolean } {
  const all = bests();
  const k = `${id}${duo ? '+' : ''}`;
  const old = all[k] ?? { stars: 0, score: 0 };
  const record = score > old.score;
  all[k] = { stars: Math.max(stars, old.stars), score: Math.max(score, old.score) };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // A full or locked storage: the evening was still played.
  }
  return { best: all[k].score, record: record && old.score > 0 };
}
export const starsOf = (all: Best, id: string) => Math.max(all[id]?.stars ?? 0, all[`${id}+`]?.stars ?? 0);
