import { dist, freePoint, random, type Point } from './model';

/**
 * The two games played on the island. Both phones run the same rules from the
 * same few messages; nothing is stored on the server.
 */

// ───────────────────────────────── Star Shower: catch falling stars together
export type StarKind = 'star' | 'gold' | 'heart';
export type Star = Point & { i: number; kind: StarKind; at: number };
export const STAR_POINTS: Record<StarKind, number> = { star: 1, gold: 3, heart: 5 };
export const COUNTDOWN = 3;
export const SHOWER_SECONDS = 60;
export const FALL_SECONDS = 2.6;
const REST_SECONDS: Record<StarKind, number> = { star: 4.5, gold: 3, heart: 7 };
export const FALL_HEIGHT = 12;
/** How near one must be; a heart needs both of you there. */
export const CATCH_REACH = 0.95;
export const HEART_REACH = 1.7;

export function makeShower(seed: number, duo: boolean, blocks: readonly (Point & { r: number })[]): Star[] {
  const rnd = random(seed);
  const out: Star[] = [];
  let t = 0.6;
  let sinceHeart = 0;
  while (t < SHOWER_SECONDS - 5) {
    const i = out.length;
    sinceHeart++;
    let kind: StarKind = rnd() < 0.17 ? 'gold' : 'star';
    if (duo && sinceHeart >= 8) {
      kind = 'heart';
      sinceHeart = 0;
    }
    out.push({ i, kind, at: t, ...freePoint(rnd, blocks, 0.3) });
    // A gentle start, then faster and faster.
    t += (duo ? 1.15 : 1.7) - (t / SHOWER_SECONDS) * (duo ? 0.55 : 0.75) + rnd() * 0.35;
  }
  return out;
}

/** Height above the ground, or null when the star is not there. */
export function starHeight(s: Star, t: number): number | null {
  const age = t - s.at;
  if (age < 0 || age > FALL_SECONDS + REST_SECONDS[s.kind]) return null;
  const p = Math.min(1, age / FALL_SECONDS);
  return FALL_HEIGHT * (1 - p) ** 1.25;
}

/** The stars I catch right now. `partner` is null when they are not there. */
export function catches(stars: readonly Star[], caught: ReadonlySet<number>, t: number, me: Point, partner: Point | null): number[] {
  return stars
    .filter((s) => {
      if (caught.has(s.i)) return false;
      const h = starHeight(s, t);
      if (h === null || h > 1.5) return false;
      if (s.kind === 'heart') return !!partner && dist(me, s) < HEART_REACH && dist(partner, s) < HEART_REACH;
      return dist(me, s) < CATCH_REACH;
    })
    .map((s) => s.i);
}

export const scoreOf = (stars: readonly Star[], caught: ReadonlySet<number>) => stars.reduce((n, s) => (caught.has(s.i) ? n + STAR_POINTS[s.kind] : n), 0);

// ───────────────────────────────── Treasure Hunt: hide a gift, find it by hot and cold
export const HIDE_SECONDS = 60;
export const SEEK_SECONDS = 120;
export const FIND_REACH = 1.25;
export const NOTE_MAX = 140;
export type Warmth = 0 | 1 | 2 | 3 | 4;

/** 0 icy … 4 burning. */
export function warmth(d: number): Warmth {
  return d < 2.2 ? 4 : d < 4.5 ? 3 : d < 7.5 ? 2 : d < 12 ? 1 : 0;
}

// ───────────────────────────────── what is being played
export type Play =
  | { kind: 'none' }
  | { kind: 'stars'; id: string; seed: number; duo: boolean; since: number; caught: ReadonlySet<number> }
  | {
      kind: 'hunt';
      id: string;
      /** null when the island itself hides the gift */ hider: string | null;
      phase: 'hide' | 'seek' | 'found' | 'missed';
      since: number;
      spot: Point | null;
      note: string;
      took: number;
    };

export type GameMessage =
  | { g: 'stars'; id: string; seed: number; duo: boolean }
  | { g: 'catch'; id: string; i: number }
  | { g: 'hunt'; id: string; hider: string | null }
  | { g: 'hidden'; id: string; x: number; z: number; note: string }
  | { g: 'found'; id: string; took: number }
  | { g: 'missed'; id: string }
  | { g: 'stop'; id: string };

/** One step of the game, for my own actions and my partner's alike. `now` is this phone's clock, in seconds. */
export function play(state: Play, m: GameMessage, now: number): Play {
  if (m.g === 'stars' || m.g === 'hunt') {
    // Both pressed start at the same moment: the same one wins on both phones.
    if (state.kind !== 'none' && state.id !== m.id && now - state.since < 2 && state.id < m.id) return state;
    if (state.kind !== 'none' && state.id === m.id) return state;
    if (m.g === 'stars') return { kind: 'stars', id: m.id, seed: m.seed, duo: m.duo, since: now, caught: new Set() };
    return { kind: 'hunt', id: m.id, hider: m.hider, phase: 'hide', since: now, spot: null, note: '', took: 0 };
  }
  if (state.kind === 'none' || state.id !== m.id) return state;
  if (m.g === 'stop') return { kind: 'none' };
  if (m.g === 'catch') return state.kind === 'stars' && !state.caught.has(m.i) ? { ...state, caught: new Set(state.caught).add(m.i) } : state;
  if (state.kind !== 'hunt') return state;
  if (m.g === 'hidden') return state.phase === 'hide' ? { ...state, phase: 'seek', since: now, spot: { x: m.x, z: m.z }, note: m.note } : state;
  if (state.phase !== 'seek') return state;
  return m.g === 'found' ? { ...state, phase: 'found', took: m.took } : { ...state, phase: 'missed' };
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Accepts only well-formed messages from the channel. */
export function readMessage(v: unknown): GameMessage | null {
  const m = v as Record<string, unknown> | null;
  if (!m || typeof m.id !== 'string' || m.id.length > 40) return null;
  const id = m.id;
  switch (m.g) {
    case 'stars':
      return finite(m.seed) ? { g: 'stars', id, seed: m.seed, duo: m.duo === true } : null;
    case 'catch':
      return Number.isInteger(m.i) && (m.i as number) >= 0 && (m.i as number) < 200 ? { g: 'catch', id, i: m.i as number } : null;
    case 'hunt':
      return typeof m.hider === 'string' || m.hider === null ? { g: 'hunt', id, hider: m.hider as string | null } : null;
    case 'hidden':
      return finite(m.x) && finite(m.z) && Math.hypot(m.x, m.z) < 20 ? { g: 'hidden', id, x: m.x, z: m.z, note: typeof m.note === 'string' ? m.note.slice(0, NOTE_MAX) : '' } : null;
    case 'found':
      return finite(m.took) ? { g: 'found', id, took: Math.max(0, Math.min(SEEK_SECONDS, m.took)) } : null;
    case 'missed':
    case 'stop':
      return { g: m.g, id };
    default:
      return null;
  }
}
