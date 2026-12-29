import type { CoupleEvent } from '@/lib/types';

/** Evenings that deserve fireworks. */
export type Special = { id: 'eve' | 'newyear' | 'valentine' | 'anniversary' | 'event'; /** The year, or how many years. */ n: number; title?: string; hearts: boolean };

type Day = Pick<CoupleEvent, 'title' | 'starts_on' | 'yearly'>;

export function special(now: Date, since: string | null, events: readonly Day[] = []): Special | null {
  const [y, m, d] = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const same = (iso: string) => Number(iso.slice(5, 7)) === m && Number(iso.slice(8, 10)) === d;
  if (since && same(since) && y > Number(since.slice(0, 4))) return { id: 'anniversary', n: y - Number(since.slice(0, 4)), hearts: true };
  const event = events.find((e) => same(e.starts_on) && (e.yearly ? y >= Number(e.starts_on.slice(0, 4)) : y === Number(e.starts_on.slice(0, 4))));
  if (event) return { id: 'event', n: 0, title: event.title, hearts: false };
  if (m === 12 && d === 31) return { id: 'eve', n: y + 1, hearts: false };
  if (m === 1 && d === 1) return { id: 'newyear', n: y, hearts: false };
  if (m === 2 && d === 14) return { id: 'valentine', n: 0, hearts: true };
  return null;
}

/** Whether it is dark outside, so that fireworks show. */
export const evening = (d: Date) => d.getHours() >= 18 || d.getHours() < 5;

/** Seconds left until the new year, during its last hour. */
export function toMidnight(now: Date): number | null {
  if (now.getMonth() !== 11 || now.getDate() !== 31 || now.getHours() < 23) return null;
  return (new Date(now.getFullYear() + 1, 0, 1).getTime() - now.getTime()) / 1000;
}
