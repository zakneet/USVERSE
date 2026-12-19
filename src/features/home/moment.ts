import type { CalendarDate } from '@/i18n/format';
import type { Moment } from '@/features/story/model';

export const SPARKS = 40;

/** Same line for both partners all day, a new one tomorrow, shuffled per couple. */
export function sparkOfDay(coupleId: string, day: CalendarDate, n = SPARKS): number {
  let h = 2166136261;
  for (const ch of `${coupleId}:${day}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % n) + 1;
}

const WORTH: Moment['kind'][] = ['place', 'date', 'event', 'letter', 'capsuleOpened', 'dream', 'house', 'parallel', 'games', 'began', 'joined'];

/** Something you shared on this calendar day in an earlier year: places and dates first, the oldest first. */
export function onThisDay(moments: Moment[], today: CalendarDate): { moment: Moment; years: number } | null {
  const md = today.slice(5);
  const year = Number(today.slice(0, 4));
  const hits = moments.filter((m) => m.day.slice(5) === md && Number(m.day.slice(0, 4)) < year && WORTH.includes(m.kind));
  if (!hits.length) return null;
  hits.sort((a, b) => WORTH.indexOf(a.kind) - WORTH.indexOf(b.kind) || a.day.localeCompare(b.day));
  const m = hits[0];
  return { moment: m, years: year - Number(m.day.slice(0, 4)) };
}
