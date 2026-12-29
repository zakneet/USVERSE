import { daily, today } from '../match';
import { times } from './best';
import { type Course, COURSES, courseOf, type CourseId } from './track';

export type Pick = { course: CourseId | 'daily'; back: boolean };
/** Reads what travelled with the invitation. */
export const pickOf = (o: Record<string, unknown>): Pick => ({ course: o.course === 'daily' ? 'daily' : courseOf(o.course).id, back: o.back === true });

/** The race of the day: a way, a direction, and what waits on it. */
export function ofToday(d = new Date()) {
  const seed = daily('race', d);
  return { course: COURSES[seed % COURSES.length].id, back: (seed >>> 5) % 2 === 1, seed };
}
export const keyOf = (p: Pick) => (p.course === 'daily' ? `daily ${today()}` : `${p.course}${p.back ? '-' : ''}`);
export const starsFor = (c: Course, time: number | null) => (time === null ? 0 : time <= c.stars[0] ? 3 : time <= c.stars[1] ? 2 : 1);
/** The first way that still has stars to give. */
export function firstWay(): Record<string, unknown> {
  const all = times();
  const c = COURSES.find((x) => starsFor(x, all[x.id] ?? null) < 3);
  return { course: (c ?? COURSES[0]).id, back: !c };
}
/** Minutes, seconds and tenths. */
export const flown = (s: number) => {
  const t = Math.floor(s * 10);
  return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}.${t % 10}`;
};
/** What comes after a way that went well: the next course, then all of them the other way round. */
export function afterThis(p: Pick): Pick | null {
  if (p.course === 'daily') return null;
  const i = COURSES.findIndex((c) => c.id === p.course) + (p.back ? COURSES.length : 0) + 1;
  return i >= COURSES.length * 2 ? null : { course: COURSES[i % COURSES.length].id, back: i >= COURSES.length };
}
