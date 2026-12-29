import { type Circle, clamp, dist, edgeAt, type Point, random } from '../island/map';

/** One hides a gift, the other finds it by hot and cold; then the other way round. */
export const HIDE = 45;
export const SEEK = 120;
export const REACH = 1.35;
/** Gifts the island hides for someone alone. */
export const GIFTS = 3;
export const NOTE_MAX = 140;
export type Warmth = 0 | 1 | 2 | 3 | 4;
/** 0 icy … 4 burning. */
export const warmth = (d: number): Warmth => (d < 2.6 ? 4 : d < 6 ? 3 : d < 11 ? 2 : d < 18 ? 1 : 0);
/** The same without steps, for the gauge: 0 far away, 1 on the spot. */
export const heat = (d: number) => clamp(1 - (d / 30) ** 0.62, 0, 1);
/** Seconds between two beats of the heart. */
export const pulse = (d: number) => clamp(0.24 + d * 0.055, 0.24, 1.5);

/** A free place on the island, some way from the last one. */
export function spotFor(seed: number, i: number, from: Point, blocks: readonly Circle[]): Point {
  const rnd = random(seed ^ (i * 7919 + 11));
  let last = { x: 3, z: 10 };
  for (let k = 0; k < 200; k++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * (edgeAt(a) - 3);
    const p = { x: Math.sin(a) * d, z: Math.cos(a) * d };
    if (blocks.some((b) => dist(p, b) < b.r + 0.7)) continue;
    last = p;
    const far = dist(p, from);
    if (far > 11 && far < 30) return p;
  }
  return last;
}
/** Seconds for all three gifts. */
export const starsFor = (seconds: number) => (seconds <= 80 ? 3 : seconds <= 150 ? 2 : 1);
/** Whoever needed less time. */
export const winner = (mine: number, theirs: number): 'me' | 'you' | 'both' => (Math.abs(mine - theirs) < 0.5 ? 'both' : mine < theirs ? 'me' : 'you');

const KEY = 'usverse.world.hunt';
export function keepBest(seconds: number) {
  let old = 0;
  try {
    old = Number(localStorage.getItem(KEY)) || 0;
  } catch {
    // Private browsing.
  }
  const best = old ? Math.min(old, seconds) : seconds;
  try {
    localStorage.setItem(KEY, String(best));
  } catch {
    // It holds for this visit.
  }
  return { best, record: old > 0 && seconds < old };
}
