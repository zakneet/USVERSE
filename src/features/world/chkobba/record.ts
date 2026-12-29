/** How the games against the cat went: kept on this device. */
const KEY = 'usverse.world.chkobba';
export type Record_ = { wins: number; losses: number };

export function kept(): Record_ {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record_>;
    return { wins: Number(k.wins) || 0, losses: Number(k.losses) || 0 };
  } catch {
    return { wins: 0, losses: 0 };
  }
}
export function keep(won: boolean) {
  const k = kept();
  const next = { wins: k.wins + (won ? 1 : 0), losses: k.losses + (won ? 0 : 1) };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // A full or locked storage: the game was still played.
  }
  return next;
}
