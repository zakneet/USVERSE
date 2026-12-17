/**
 * Parallel Day: the same small mission for both partners each day, done
 * separately in each person's own day and revealed together once both answered.
 * Mission texts live in the locale files as `parallel.m.<n>`.
 */
export type MissionKind = 'photo' | 'text';

export const MISSIONS: readonly MissionKind[] = [
  'photo',
  'text',
  'photo',
  'text',
  'photo',
  'text',
  'text',
  'photo',
  'text',
  'photo',
  'text',
  'photo',
  'text',
  'text',
  'photo',
  'text',
  'photo',
  'text',
  'photo',
  'text',
  'photo',
  'text',
  'text',
  'photo',
  'text',
  'photo',
  'text',
  'photo',
  'text',
  'text',
];

export const ANSWER_MAX = 280;

export type Entry = { id: string; day: string; user_id: string; created_at: string; updated_at: string };
export type Answer = { entry_id: string; day: string; user_id: string; body: string | null; photo_path: string | null };
export type DayState = 'todo' | 'waiting' | 'yourTurn' | 'revealed';

/** Whole days since 1970-01-01 for a YYYY-MM-DD calendar day. */
export const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000);

/** The calendar day n days after a YYYY-MM-DD day. */
export const shiftDay = (day: string, n: number) => new Date((dayNumber(day) + n) * 86400000).toISOString().slice(0, 10);

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** A fixed shuffle of the deck for each couple, so missions never repeat within a cycle. */
function order(coupleId: string) {
  const deck = MISSIONS.map((_, i) => i);
  let seed = hash(coupleId) || 1;
  for (let i = deck.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** The mission both partners get on a calendar day. */
export function missionFor(coupleId: string, day: string) {
  const deck = order(coupleId);
  const n = ((dayNumber(day) % deck.length) + deck.length) % deck.length;
  return deck[n];
}

export function stateOf(entries: Entry[], me: string, day: string): DayState {
  const mine = entries.some((e) => e.day === day && e.user_id === me);
  const theirs = entries.some((e) => e.day === day && e.user_id !== me);
  return mine && theirs ? 'revealed' : mine ? 'waiting' : theirs ? 'yourTurn' : 'todo';
}

/** Yesterday's day, if my partner answered it and I can still match it. */
export function catchUpDay(entries: Entry[], me: string, today: string) {
  const y = shiftDay(today, -1);
  return stateOf(entries, me, y) === 'yourTurn' ? y : null;
}

/** Days both answered, newest first. */
export function revealedDays(entries: Entry[], me: string) {
  const days = [...new Set(entries.map((e) => e.day))].filter((d) => stateOf(entries, me, d) === 'revealed');
  return days.sort((a, b) => (a < b ? 1 : -1));
}
