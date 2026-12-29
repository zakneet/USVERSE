import { clamp } from '../island/map';

/** How the duels against the cat went, and the quickest hand: kept on this device. */
const KEY = 'usverse.world.duel';
export type Kept = { wins: number; losses: number; reflex: number | null };

export function kept(): Kept {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kept>;
    return { wins: Number(k.wins) || 0, losses: Number(k.losses) || 0, reflex: typeof k.reflex === 'number' ? k.reflex : null };
  } catch {
    return { wins: 0, losses: 0, reflex: null };
  }
}
export function keep(change: Partial<Kept>) {
  const next = { ...kept(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // A full or locked storage: the duel was still played.
  }
  return next;
}
/** The cat wakes up as one gets better, and dozes when it wins too much. */
export const skillOf = (k: Kept) => clamp(0.32 + (k.wins - k.losses) * 0.07, 0.12, 0.96);
/** The same, as a level to show: 1 to 10. */
export const rankOf = (k: Kept) => Math.round(1 + ((skillOf(k) - 0.12) / 0.84) * 9);
