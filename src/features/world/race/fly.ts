import { clamp } from '../island/map';
import { roomAt, spot, type Thing, type Track } from './track';

export type Item = 'turbo' | 'puff' | 'kiss' | 'bubble';
export type Hit = 'rock' | 'storm' | 'puff' | 'kiss';
/** What happened to a pilot: for sounds, sparks and the other phone. */
export type News =
  | { n: 'heart' | 'ring' | 'gift'; i: number; row?: number }
  | { n: 'hit' | 'saved'; by: Hit; i?: number }
  | { n: 'turbo' | 'roll' | 'launch' | 'charged' | 'bubble' }
  | { n: 'puff' | 'kiss' }
  | { n: 'lap'; lap: number }
  | { n: 'done'; at: number };

/** A little cloud left behind for the other. */
export type Puff = { id: string; s: number; u: number; v: number; until: number; mine: boolean };

export type Racer = {
  /** Metres flown since the start line, over all laps. */
  s: number;
  /** Metres right of and above the middle of the way, and how fast they change. */
  u: number;
  v: number;
  du: number;
  dv: number;
  speed: number;
  /** Seconds of extra speed left, and how much. */
  boost: number;
  push: number;
  /** Seconds of tumbling left. */
  stun: number;
  /** Seconds during which nothing can happen to them. */
  safe: number;
  /** A quick roll to one side: seconds left, side, seconds until the next. */
  roll: number;
  side: number;
  rest: number;
  shield: number;
  hearts: number;
  /** Rings flown through without missing one. */
  row: number;
  item: Item | null;
  /** In the other's slipstream. */
  wake: number;
  done: number | null;
  /** When things were taken, to show them gone for a while. */
  got: Map<number, number>;
  /** A little faster or slower than others by nature. */
  pace: number;
  launched: boolean;
};
/** Everyone waits a little behind the line. */
export const START = -15;
export const racer = (u = 0, v = 0): Racer => ({
  s: START,
  u,
  v,
  du: 0,
  dv: 0,
  speed: 0,
  boost: 0,
  push: 0,
  stun: 0,
  safe: 0,
  roll: 0,
  side: 1,
  rest: 0,
  shield: 0,
  hearts: 0,
  row: 0,
  item: null,
  wake: 0,
  done: null,
  got: new Map(),
  pace: 1,
  launched: false,
});

export type Wish = { x: number; y: number; turbo?: boolean; use?: boolean; roll?: -1 | 0 | 1 };

export const CRUISE = 25;
/** Hearts for one turbo, and how many turbos can be saved up. */
export const CHARGE = 5;
export const FULL = CHARGE * 3;
export const ROLL = 0.6;
const BODY = 0.75;

/** Something hits; a bubble, a roll or a moment of grace may save the pilot. */
export function hurt(r: Racer, by: Hit, tell: (n: News) => void, i?: number): 'hit' | 'saved' | 'miss' {
  if (r.done !== null || r.safe > 0 || (r.roll > 0 && by !== 'rock')) return 'miss';
  if (r.shield > 0) {
    r.shield = 0;
    r.safe = 1.2;
    tell({ n: 'saved', by, i });
    return 'saved';
  }
  r.stun = by === 'kiss' ? 1.25 : by === 'puff' ? 0.75 : 0.95;
  r.safe = r.stun + 1.3;
  r.boost = 0;
  r.speed *= by === 'puff' ? 0.62 : 0.5;
  r.hearts = Math.max(0, r.hearts - 2);
  tell({ n: 'hit', by, i });
  return 'hit';
}

const f = spot();
type Air = {
  track: Track;
  things: readonly Thing[];
  laps: number;
  puffs: Puff[];
  /** Metres the other is ahead; null when flying alone. */
  gap: number | null;
  /** How far beside each other. */
  apart: number;
  rnd: () => number;
  tell: (n: News) => void;
};

/** One moment of flight. `t` counts from the start signal; before it, everyone waits at the line. */
export function fly(r: Racer, w: Wish, dt: number, t: number, a: Air) {
  const { track, tell } = a;
  track.at(r.s, f);
  const free = r.done === null;
  // Engines may roar just before the signal: a well timed touch throws one ahead.
  if (free && w.turbo && !r.launched && t > -1.2 && t < 0.35) {
    r.launched = true;
    if (Math.abs(t) < 0.3) {
      r.boost = 1.3;
      r.push = 12;
      tell({ n: 'launch' });
    }
    w = { ...w, turbo: false };
  }
  if (t < 0) {
    return;
  }

  r.stun = Math.max(0, r.stun - dt);
  r.safe = Math.max(0, r.safe - dt);
  r.boost = Math.max(0, r.boost - dt);
  r.shield = Math.max(0, r.shield - dt);
  r.roll = Math.max(0, r.roll - dt);
  r.rest = Math.max(0, r.rest - dt);

  // ── what the pilot wants
  if (free && r.stun <= 0) {
    if (w.roll && r.rest <= 0) {
      r.roll = ROLL;
      r.side = w.roll;
      r.rest = 1.25;
      r.du = w.roll * 17;
      tell({ n: 'roll' });
    }
    if (w.turbo && r.hearts >= CHARGE && r.boost < 0.5) {
      r.hearts -= CHARGE;
      r.boost = 1.7;
      r.push = 13;
      tell({ n: 'turbo' });
    }
    if (w.use && r.item) {
      const { item } = r;
      r.item = null;
      if (item === 'turbo') {
        r.boost = 2.1;
        r.push = 14;
        tell({ n: 'turbo' });
      } else if (item === 'bubble') {
        r.shield = 8;
        tell({ n: 'bubble' });
      } else tell({ n: item });
    }
  }

  // ── sideways and up
  const k = r.stun > 0 ? 0.25 : 1;
  const ease = 1 - Math.exp(-dt * (r.stun > 0 ? 1.6 : r.roll > 0 ? 2.2 : 6));
  r.du += (clamp(w.x, -1, 1) * 12.5 * k - r.du) * ease;
  r.dv += (clamp(w.y, -1, 1) * 11 * k - r.dv) * ease;
  // The bend carries one outwards.
  r.u += (r.du - f.k * r.speed * r.speed * 0.055) * dt;
  r.v += r.dv * dt;
  const room = roomAt(track, r.s, f.r) - 0.8;
  const d = Math.hypot(r.u, r.v);
  if (d > room) {
    const over = d - room;
    const back = 1 - (over * (1 - Math.exp(-dt * 14))) / d;
    r.u *= back;
    r.v *= back;
    const out = (r.du * r.u + r.dv * r.v) / d;
    if (out > 0) {
      r.du -= (out * r.u) / d;
      r.dv -= (out * r.v) / d;
    }
  }

  // ── ahead
  const near = a.gap !== null && a.gap > 2.5 && a.gap < 15 && a.apart < 2.8;
  r.wake += ((near && free ? 1 : 0) - r.wake) * (1 - Math.exp(-dt * 3));
  const band = a.gap !== null && free ? clamp(a.gap / 55, 0, 1) * 1.6 : 0;
  let want = (free ? CRUISE : 17) * r.pace + band + r.wake * 3 - f.ty * 7 + (r.boost > 0 ? r.push : 0);
  if (r.stun > 0) want *= 0.42;
  r.speed += (want - r.speed) * (1 - Math.exp(-dt * (r.boost > 0 ? 5 : want < r.speed ? 1.5 : 2.1)));
  // Inside of a bend the way is shorter.
  const from = r.s;
  r.s += (r.speed * dt) / clamp(1 - r.u * f.k, 0.62, 1.5);

  // ── what was flown through
  const L = track.length;
  if (free) {
    const lap = Math.floor(from / L);
    for (const base of from % L > r.s % L ? [lap * L, (lap + 1) * L] : [lap * L])
      for (const q of a.things) {
        const at = base + q.s;
        if (at <= from) continue;
        if (at > r.s) break;
        const apart = Math.hypot(r.u - q.u, r.v - q.v);
        if (q.kind === 'heart') {
          if (apart > q.r + 0.35) continue;
          r.got.set(q.i, t);
          const was = Math.floor(r.hearts / CHARGE);
          r.hearts = Math.min(FULL, r.hearts + 1);
          tell({ n: 'heart', i: q.i });
          if (Math.floor(r.hearts / CHARGE) > was) tell({ n: 'charged' });
        } else if (q.kind === 'ring') {
          if (apart > q.r) {
            r.row = 0;
            continue;
          }
          r.row++;
          r.boost = Math.max(r.boost, 1.15);
          r.push = Math.max(r.boost > 1.16 ? r.push : 0, 9 + Math.min(3, r.row) * 0.8);
          tell({ n: 'ring', i: q.i, row: r.row });
        } else if (q.kind === 'gift') {
          if (apart > q.r + 0.3) continue;
          r.got.set(q.i, t);
          if (!r.item) {
            const x = a.rnd();
            // Whoever is behind finds more to catch up with; alone, nobody to tease.
            r.item =
              a.gap === null ? (x < 0.7 ? 'turbo' : 'bubble') : a.gap > 0 ? (x < 0.42 ? 'turbo' : x < 0.86 ? 'kiss' : 'bubble') : x < 0.4 ? 'puff' : x < 0.72 ? 'bubble' : x < 0.9 ? 'kiss' : 'turbo';
          }
          tell({ n: 'gift', i: q.i });
        } else if (apart < q.r + BODY) {
          const how = hurt(r, q.kind, tell, q.i);
          if (how !== 'miss') r.got.set(q.i, t);
        }
      }
    for (const p of a.puffs) {
      if (p.until < t) continue;
      let at = p.s - (from % L);
      if (at < -L / 2) at += L;
      if (at > 0 && at <= r.s - from + 0.6 && Math.hypot(r.u - p.u, r.v - p.v) < 2.5 && hurt(r, 'puff', tell) !== 'miss') p.until = 0;
    }
    const now = Math.floor(r.s / L);
    if (now > lap) {
      if (now >= a.laps) {
        r.done = t - (r.s - a.laps * L) / Math.max(1, r.speed);
        r.boost = r.stun = r.shield = 0;
        tell({ n: 'done', at: r.done });
      } else if (now > 0) tell({ n: 'lap', lap: now });
    }
  }
}
