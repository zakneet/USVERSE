import { angleDelta } from '../island/map';
import { cellX, cellZ, CELL, COLS, type Item, job, joins, type Kitchen, ROWS, type Spot, useOf, type Who } from './rules';

/** How a cook moves, what is within reach, and where a throw goes. Plain numbers, the same for people and for tests. */
export type Cook = { x: number; z: number; yaw: number; vx: number; vz: number; speed: number; dash: number };
export const cook = (x: number, z: number, yaw = Math.PI): Cook => ({ x, z, yaw, vx: 0, vz: 0, speed: 0, dash: 0 });

export const RADIUS = 0.25;
export const PACE = 3.35;
export const DASH = { speed: 7.2, for: 0.2, rest: 0.55 };
const EDGE_X = (COLS / 2) * CELL - RADIUS;
const EDGE_Z = (ROWS / 2) * CELL - RADIUS + 0.05;

/** Which cells are furniture. */
export function solidOf(k: Kitchen): boolean[] {
  const s = new Array<boolean>(COLS * ROWS).fill(false);
  for (const x of k.spots) s[x.row * COLS + x.col] = true;
  return s;
}
export const colAt = (x: number) => Math.floor(x / CELL + COLS / 2);
export const rowAt = (z: number) => Math.floor(z / CELL + ROWS / 2);

/** Where each of us begins: free places near the middle. */
export function startFor(solid: boolean[], who: Who): Cook {
  const free: { c: number; r: number; k: number }[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (!solid[r * COLS + c]) free.push({ c, r, k: Math.abs(c - (who === 'a' ? 2 : 5)) + Math.abs(r - 4) * 0.8 });
  free.sort((a, b) => a.k - b.k);
  return cook(cellX(free[0].c), cellZ(free[0].r));
}

/** One step: `wx`, `wz` is the way wished for, at most one long. */
export function step(c: Cook, wx: number, wz: number, dt: number, solid: boolean[], slip: boolean, other: { x: number; z: number } | null = null) {
  // Long pictures in short steps, so that a dash never lands inside a cupboard.
  const n = Math.max(1, Math.ceil((dt * DASH.speed) / 0.14));
  for (let i = 0; i < n; i++) walk(c, wx, wz, dt / n, solid, slip, other);
}
function walk(c: Cook, wx: number, wz: number, dt: number, solid: boolean[], slip: boolean, other: { x: number; z: number } | null) {
  const l = Math.hypot(wx, wz);
  const k = l > 1 ? 1 / l : 1;
  c.dash = Math.max(-DASH.rest, c.dash - dt);
  const fast = c.dash > 0;
  const top = fast ? DASH.speed : slip ? PACE * 1.12 : PACE;
  const [dx, dz] = fast && l < 0.1 ? [Math.sin(c.yaw), Math.cos(c.yaw)] : [wx * k, wz * k];
  const grip = 1 - Math.exp(-dt * (slip ? 2.1 : fast ? 30 : 15));
  c.vx += (dx * top - c.vx) * grip;
  c.vz += (dz * top - c.vz) * grip;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
  if (l > 0.12) c.yaw += angleDelta(c.yaw, Math.atan2(wx, wz)) * (1 - Math.exp(-dt * 16));
  c.x = Math.max(-EDGE_X, Math.min(EDGE_X, c.x));
  c.z = Math.max(-EDGE_Z, Math.min(EDGE_Z, c.z));
  // Out of the furniture, sliding along its sides.
  for (let turn = 0; turn < 3; turn++) {
    const c0 = colAt(c.x);
    const r0 = rowAt(c.z);
    for (let r = r0 - 1; r <= r0 + 1; r++)
      for (let q = c0 - 1; q <= c0 + 1; q++) {
        if (r < 0 || q < 0 || r >= ROWS || q >= COLS || !solid[r * COLS + q]) continue;
        const h = CELL / 2;
        const px = Math.max(cellX(q) - h, Math.min(cellX(q) + h, c.x));
        const pz = Math.max(cellZ(r) - h, Math.min(cellZ(r) + h, c.z));
        let ox = c.x - px;
        let oz = c.z - pz;
        let d = Math.hypot(ox, oz);
        if (d >= RADIUS) continue;
        if (d < 1e-6) {
          // Inside: out through the nearest side.
          ox = c.x - cellX(q);
          oz = c.z - cellZ(r);
          if (Math.abs(ox) > Math.abs(oz)) {
            c.x = cellX(q) + Math.sign(ox) * (h + RADIUS);
            c.vx = 0;
          } else {
            c.z = cellZ(r) + Math.sign(oz || 1) * (h + RADIUS);
            c.vz = 0;
          }
          continue;
        }
        ox /= d;
        oz /= d;
        d = RADIUS - d;
        c.x += ox * d;
        c.z += oz * d;
        const into = c.vx * ox + c.vz * oz;
        if (into < 0) {
          c.vx -= into * ox;
          c.vz -= into * oz;
        }
      }
  }
  if (other) {
    const ox = c.x - other.x;
    const oz = c.z - other.z;
    const d = Math.hypot(ox, oz);
    if (d < RADIUS * 2 && d > 1e-4) {
      // The two of us squeeze past each other instead of blocking a passage.
      const push = Math.min((RADIUS * 2 - d) * 14, 1.5) * dt;
      c.x += (ox / d) * push;
      c.z += (oz / d) * push;
    }
  }
  c.speed = Math.hypot(c.vx, c.vz);
}

const REACH = 0.62;
/** The place in front of a cook; the one where something can be done comes first. */
export function reach(k: Kitchen, c: Cook, who: Who, t: number): Spot | null {
  const fx = Math.sin(c.yaw);
  const fz = Math.cos(c.yaw);
  const hand = k.hands[who];
  let best: Spot | null = null;
  let low = Infinity;
  for (const s of k.spots) {
    const h = CELL / 2;
    const px = Math.max(s.x - h, Math.min(s.x + h, c.x));
    const pz = Math.max(s.z - h, Math.min(s.z + h, c.z));
    const d = Math.hypot(px - c.x, pz - c.z);
    if (d > REACH) continue;
    const mx = s.x - c.x;
    const mz = s.z - c.z;
    const cos = (mx * fx + mz * fz) / Math.max(1e-4, Math.hypot(mx, mz));
    if (cos < 0.25) continue;
    let v = d * 1.3 + (1 - cos) * 1.5;
    if (useOf(k, s, hand, t) || job(s, hand)) v -= 0.22;
    if (v < low) {
      low = v;
      best = s;
    }
  }
  return best;
}
/** Something on the floor close enough to pick up. */
export function near(k: Kitchen, c: Cook): number | null {
  let best: number | null = null;
  let low = 0.8;
  for (const l of k.loose) {
    const d = Math.hypot(l.x - c.x - Math.sin(c.yaw) * 0.25, l.z - c.z - Math.cos(c.yaw) * 0.25);
    if (d < low) {
      low = d;
      best = l.item.id;
    }
  }
  return best;
}

export type Aim = { x1: number; z1: number; to?: Who; spot?: number };
/** Where a throw goes: to my partner, onto a pizza or a free place, or simply ahead. */
export function aim(k: Kitchen, c: Cook, who: Who, hand: Item, other: { x: number; z: number } | null, solid: boolean[]): Aim {
  const off = (x: number, z: number) => Math.abs(angleDelta(c.yaw, Math.atan2(x - c.x, z - c.z)));
  const you: Who = who === 'a' ? 'b' : 'a';
  if (other && !k.hands[you]) {
    const d = Math.hypot(other.x - c.x, other.z - c.z);
    if (d > 0.7 && d < 6 && off(other.x, other.z) < 0.42) return { x1: other.x, z1: other.z, to: you };
  }
  let best: Spot | null = null;
  let low = 0.36;
  for (const s of k.spots) {
    const d = Math.hypot(s.x - c.x, s.z - c.z);
    if (d < 1.2 || d > 4.2 || s.fire) continue;
    const holds = s.kind === 'counter' || s.kind === 'board' || s.kind === 'belt';
    if (!holds) continue;
    const fits = s.item ? joins(hand, s.item) : true;
    if (!fits) continue;
    const v = off(s.x, s.z) - (s.item ? 0.14 : 0) - (s.kind === 'board' && !hand.cut && ['cheese', 'mushroom', 'pepper'].includes(hand.kind) ? 0.12 : 0) + d * 0.02;
    if (v < low) {
      low = v;
      best = s;
    }
  }
  if (best) return { x1: best.x, z1: best.z, spot: best.i };
  // Ahead, as far as there is floor.
  for (let d = 2.6; d > 0.3; d -= 0.15) {
    const x = c.x + Math.sin(c.yaw) * d;
    const z = c.z + Math.cos(c.yaw) * d;
    if (Math.abs(x) > EDGE_X || Math.abs(z) > EDGE_Z || solid[rowAt(z) * COLS + colAt(x)]) continue;
    return { x1: x, z1: z };
  }
  return { x1: c.x, z1: c.z };
}
