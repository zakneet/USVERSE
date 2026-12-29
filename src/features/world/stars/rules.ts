import { type Circle, clamp, dist, type Point, random } from '../island/map';

/** Falling stars: be there when they land. */
export const SECONDS = 75;
export const FALL = 2.8;
export const TOP = 26;
export type StarKind = 'star' | 'gold' | 'heart' | 'comet';
export type Star = Point & { i: number; kind: StarKind; at: number };
export const WORTH: Record<StarKind, number> = { star: 1, gold: 3, heart: 5, comet: 2 };
/** How long they wait on the ground. */
export const REST: Record<StarKind, number> = { star: 4.4, gold: 3, heart: 8, comet: 4 };
export const REACH = 1.25;
export const PAIR_REACH = 2.1;
/** Seconds without a star after which the chain breaks. */
export const CHAIN = 4;
/** What a comet gives: quick feet, for a while. */
export const COMET = 6;
/** The meadow around the square, near enough to run across. */
export const ARENA = { x: 0.5, z: 3.5, r: 13.5 };

/** All stars of a shower; the same on both phones. */
export function makeShower(seed: number, duo: boolean, blocks: readonly Circle[]): Star[] {
  const rnd = random(seed);
  const out: Star[] = [];
  const place = (near: Point, reach: number): Point => {
    let last = { x: ARENA.x, z: ARENA.z + 4 };
    for (let k = 0; k < 60; k++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * reach;
      const p = { x: near.x + Math.sin(a) * d, z: near.z + Math.cos(a) * d };
      if (dist(p, ARENA) > ARENA.r || blocks.some((b) => dist(p, b) < b.r + 0.75)) continue;
      last = p;
      if (out.length < 1 || dist(p, out[out.length - 1]) > 2.4) return p;
    }
    return last;
  };
  let t = 0.4;
  let heart = 0;
  let comet = 0;
  let near: Point = ARENA;
  while (t < SECONDS - FALL - 1.5) {
    heart++;
    comet++;
    const late = t > SECONDS - 18;
    let kind: StarKind = rnd() < (late ? 0.42 : 0.17) ? 'gold' : 'star';
    if (duo && heart >= 9) {
      kind = 'heart';
      heart = 0;
    } else if (comet >= 14) {
      kind = 'comet';
      comet = 0;
    }
    // Alone, the next one is never far; together, they fall everywhere.
    const p = place(near, duo ? ARENA.r * 1.4 : 9);
    near = duo ? ARENA : p;
    out.push({ i: out.length, kind, at: Math.round(t * 100) / 100, ...p });
    const k = t / SECONDS;
    t += (duo ? 1.25 - 0.62 * k : 1.75 - 0.85 * k) * (late ? 0.82 : 1) + rnd() * 0.3;
  }
  return out;
}

/** Height over the ground, or null when it is not there. */
export function heightOf(s: Star, t: number): number | null {
  const age = t - s.at;
  if (age < 0 || age > FALL + REST[s.kind]) return null;
  return TOP * Math.max(0, 1 - age / FALL);
}
/** Seconds until it goes out; less than zero while it still falls. */
export const waited = (s: Star, t: number) => t - s.at - FALL;

/** The star I catch now, and whether I caught it before it touched the ground. */
export function reach(s: Star, t: number, me: Point & { up: number }, you: Point | null): { flight: boolean } | null {
  const h = heightOf(s, t);
  if (h === null || h > 1.9 + me.up) return null;
  if (s.kind === 'heart' ? !you || dist(me, s) > PAIR_REACH || dist(you, s) > PAIR_REACH : dist(me, s) > REACH) return null;
  return { flight: h > 0 || waited(s, t) < 0.12 };
}
export const times = (chain: number) => clamp(1 + Math.floor(chain / 5), 1, 4);
export const gain = (kind: StarKind, flight: boolean, chain: number) => WORTH[kind] * (flight ? 2 : 1) * times(chain);
/** Points for one, two and three stars. */
export const GOALS = { solo: [50, 120, 200], duo: [100, 220, 360] } as const;
export const starsFor = (score: number, duo: boolean) => GOALS[duo ? 'duo' : 'solo'].filter((g) => score >= g).length;

const KEY = 'usverse.world.stars';
export function best(): { solo: number; duo: number } {
  try {
    const b = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    return { solo: Number(b.solo) || 0, duo: Number(b.duo) || 0 };
  } catch {
    return { solo: 0, duo: 0 };
  }
}
export function keepBest(score: number, duo: boolean) {
  const b = best();
  const k = duo ? 'duo' : 'solo';
  const record = score > b[k];
  if (record) {
    b[k] = score;
    try {
      localStorage.setItem(KEY, JSON.stringify(b));
    } catch {
      // Private browsing.
    }
  }
  return { best: b[k], record: record && score > 0 };
}
