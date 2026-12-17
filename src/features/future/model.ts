/** Our Future: a shared board of dreams and goals, each with a checklist of steps. */
export type FutureCategory = 'travel' | 'home' | 'adventure' | 'growth' | 'creative' | 'celebration' | 'other';
export type FutureStatus = 'dream' | 'planning' | 'done';

export const CATEGORIES: readonly FutureCategory[] = ['travel', 'home', 'adventure', 'growth', 'creative', 'celebration', 'other'];
export const STATUSES: readonly FutureStatus[] = ['dream', 'planning', 'done'];
export const CATEGORY_EMOJI: Record<FutureCategory, string> = { travel: '✈️', home: '🏡', adventure: '🏔️', growth: '🌱', creative: '🎨', celebration: '🎉', other: '✨' };

export type FutureItem = {
  id: string;
  couple_id: string;
  created_by: string | null;
  title: string;
  note: string | null;
  category: FutureCategory;
  target_year: number | null;
  status: FutureStatus;
  done_at: string | null;
  created_at: string;
  updated_at: string;
};
export type FutureStep = { id: string; item_id: string; couple_id: string; title: string; done: boolean; created_at: string };

export function progress(steps: FutureStep[]) {
  const done = steps.filter((s) => s.done).length;
  return { done, total: steps.length, ratio: steps.length ? done / steps.length : 0 };
}

/** Items per status; within a status, the nearest target year first, then the newest. */
export function board(items: FutureItem[]) {
  const sort = (a: FutureItem, b: FutureItem) => (a.target_year ?? 9999) - (b.target_year ?? 9999) || (a.created_at < b.created_at ? 1 : -1);
  return Object.fromEntries(STATUSES.map((s) => [s, items.filter((i) => i.status === s).sort(sort)])) as Record<FutureStatus, FutureItem[]>;
}
