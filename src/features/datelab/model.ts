/**
 * Date Lab ideas. Texts live in the locale files as `dates.idea.<n>`; this list
 * holds what the filters need. Append new ideas at the end: hearts and plans
 * refer to an idea by its index.
 */
export type Vibe = 'cozy' | 'outside' | 'food' | 'culture' | 'adventure';
export type Budget = 0 | 1 | 2 | 3;
export type Idea = { vibe: Vibe; budget: Budget; apart: boolean; /** One for Tunisia, where we come from. */ here: boolean };

export const VIBES: readonly Vibe[] = ['cozy', 'outside', 'food', 'culture', 'adventure'];
export const VIBE_EMOJI: Record<Vibe, string> = { cozy: '🕯️', outside: '🌿', food: '🍝', culture: '🎭', adventure: '🧭' };

const i = (vibe: Vibe, budget: Budget, apart = false): Idea => ({ vibe, budget, apart, here: false });
const tn = (vibe: Vibe, budget: Budget, apart = false): Idea => ({ vibe, budget, apart, here: true });
export const IDEAS: readonly Idea[] = [
  i('cozy', 0),
  i('food', 1),
  i('outside', 0),
  i('outside', 1),
  i('culture', 1),
  i('cozy', 0, true),
  i('cozy', 0, true),
  i('food', 1, true),
  i('adventure', 2),
  i('culture', 2),
  i('outside', 0),
  i('food', 2),
  i('cozy', 0),
  i('adventure', 1),
  i('cozy', 0, true),
  i('outside', 0),
  i('food', 1),
  i('culture', 0, true),
  i('adventure', 3),
  i('cozy', 1),
  i('food', 3),
  i('culture', 1),
  i('outside', 1),
  i('adventure', 1),
  i('cozy', 0, true),
  i('culture', 0),
  i('food', 0, true),
  i('outside', 0),
  i('adventure', 2),
  i('cozy', 0),
  i('outside', 1),
  i('culture', 0, true),
  i('food', 1),
  i('adventure', 0, true),
  i('cozy', 0),
  i('outside', 2),
  tn('outside', 1),
  tn('food', 1),
  tn('culture', 1),
  tn('outside', 0),
  tn('food', 1),
  tn('adventure', 1),
  tn('adventure', 3),
  tn('adventure', 3),
  tn('culture', 2),
  tn('outside', 2),
  tn('culture', 1),
  tn('food', 1),
  tn('outside', 2),
  tn('cozy', 0),
  tn('cozy', 0, true),
  tn('food', 1),
];

export type Filters = { vibe: Vibe | null; maxBudget: Budget; apart: boolean; here: boolean };
export const NO_FILTERS: Filters = { vibe: null, maxBudget: 3, apart: false, here: false };

/** Indexes of the ideas that fit the filters. */
export function filterIdeas(f: Filters): number[] {
  return IDEAS.flatMap((idea, n) => ((f.vibe === null || idea.vibe === f.vibe) && idea.budget <= f.maxBudget && (!f.apart || idea.apart) && (!f.here || idea.here) ? [n] : []));
}

/** A random idea from the list, never the one just shown when there is a choice. */
export function drawIdea(list: number[], previous: number | null, random = Math.random): number | null {
  const pool = list.length > 1 ? list.filter((n) => n !== previous) : list;
  return pool.length ? pool[Math.floor(random() * pool.length)] : null;
}

export type Like = { couple_id: string; idea: number; user_id: string; created_at: string };

/** Ideas both of us hearted (RLS only shows my partner's heart on those). */
export const matches = (likes: Like[], me: string) => [...new Set(likes.filter((l) => l.user_id !== me).map((l) => l.idea))].filter((n) => likes.some((l) => l.idea === n && l.user_id === me));

export type PlannedDate = {
  id: string;
  couple_id: string;
  created_by: string | null;
  title: string;
  idea: number | null;
  notes: string | null;
  planned_on: string | null;
  place: string | null;
  budget: number | null;
  currency: string | null;
  status: 'planned' | 'done' | 'skipped';
  done_at: string | null;
  created_at: string;
  updated_at: string;
};

/** Upcoming dates (soonest first), then undated "someday" plans, then lived ones (latest first). */
export function groupDates(dates: PlannedDate[], today: string) {
  const planned = dates.filter((d) => d.status === 'planned');
  const upcoming = planned.filter((d) => d.planned_on && d.planned_on >= today).sort((a, b) => (a.planned_on! < b.planned_on! ? -1 : 1));
  const past = planned.filter((d) => d.planned_on && d.planned_on < today).sort((a, b) => (a.planned_on! < b.planned_on! ? 1 : -1));
  const someday = planned.filter((d) => !d.planned_on).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const lived = dates.filter((d) => d.status === 'done').sort((a, b) => ((a.done_at ?? '') < (b.done_at ?? '') ? 1 : -1));
  return { upcoming, past, someday, lived };
}

/** Parses a budget typed in any locale ("25", "25,50", "1 200.5"). Null when empty, NaN when not a number. */
export function parseBudget(text: string): number | null {
  const s = text.replace(/[\s\u00a0\u202f']/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (!s) return null;
  const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'), s.lastIndexOf('٫'));
  const decimals = lastSep >= 0 && s.length - lastSep - 1 <= 2 ? s.slice(lastSep + 1) : '';
  const whole = (decimals ? s.slice(0, lastSep) : s).replace(/[.,٬٫]/g, '');
  if (!/^\d+$/.test(whole) || (decimals && !/^\d+$/.test(decimals))) return NaN;
  return Number(decimals ? `${whole}.${decimals}` : whole);
}

/**
 * A plan made from an idea stores the idea's text in the planner's language. While the
 * title is still one of those texts, show it in the reader's language instead.
 */
export function planTitle(d: Pick<PlannedDate, 'title' | 'idea'>, ideaText: (idea: number, lang: string) => string | undefined, lang: string, langs: readonly string[]): string {
  if (d.idea == null) return d.title;
  const title = d.title.trim();
  return langs.some((l) => ideaText(d.idea!, l)?.trim() === title) ? (ideaText(d.idea, lang) ?? d.title) : d.title;
}
