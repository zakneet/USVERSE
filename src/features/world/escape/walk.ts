import { angleDelta } from '../island/map';

/** Walking in a small place: walls all around, furniture as boxes on the floor. */
export type Box = { x0: number; z0: number; x1: number; z1: number };
export type Body = { x: number; z: number; yaw: number; speed: number };
export const PACE = 3.1;
const WIDE = 0.27;

function settle(b: Body, room: Box, boxes: readonly Box[]) {
  for (let turn = 0; turn < 3; turn++) {
    for (const q of boxes) {
      const nx = Math.max(q.x0, Math.min(q.x1, b.x));
      const nz = Math.max(q.z0, Math.min(q.z1, b.z));
      const dx = b.x - nx;
      const dz = b.z - nz;
      const d = Math.hypot(dx, dz);
      if (d >= WIDE) continue;
      if (d > 1e-6) {
        b.x = nx + (dx / d) * WIDE;
        b.z = nz + (dz / d) * WIDE;
        continue;
      }
      // Right inside: out by the shortest way.
      const out = [b.x - q.x0, q.x1 - b.x, b.z - q.z0, q.z1 - b.z];
      const i = out.indexOf(Math.min(...out));
      if (i === 0) b.x = q.x0 - WIDE;
      else if (i === 1) b.x = q.x1 + WIDE;
      else if (i === 2) b.z = q.z0 - WIDE;
      else b.z = q.z1 + WIDE;
    }
    b.x = Math.max(room.x0 + WIDE, Math.min(room.x1 - WIDE, b.x));
    b.z = Math.max(room.z0 + WIDE, Math.min(room.z1 - WIDE, b.z));
  }
}

/** One step the way someone wishes to go; `way` is at most one long. */
export function walk(b: Body, way: { x: number; z: number }, dt: number, room: Box, boxes: readonly Box[]) {
  const want = Math.min(1, Math.hypot(way.x, way.z));
  const goal = want < 0.05 ? 0 : want * PACE;
  b.speed += (goal - b.speed) * (1 - Math.exp(-dt * (goal > b.speed ? 9 : 13)));
  if (b.speed < 0.03 && !goal) b.speed = 0;
  const [x, z] = [b.x, b.z];
  if (goal) {
    b.yaw += angleDelta(b.yaw, Math.atan2(way.x, way.z)) * (1 - Math.exp(-dt * 12));
    b.x += (way.x / want) * b.speed * dt;
    b.z += (way.z / want) * b.speed * dt;
  } else {
    b.x += Math.sin(b.yaw) * b.speed * dt;
    b.z += Math.cos(b.yaw) * b.speed * dt;
  }
  settle(b, room, boxes);
  // Legs do not run on the spot in front of a wall.
  if (dt > 0) b.speed = Math.min(b.speed, Math.hypot(b.x - x, b.z - z) / dt + 0.25);
}

/** Whether the straight way from one place to another leads through a box, and how far along. */
function cuts(a: { x: number; z: number }, b: { x: number; z: number }, q: Box, wide: number): number | null {
  let [t0, t1] = [0, 1];
  for (const [p, d, lo, hi] of [
    [a.x, b.x - a.x, q.x0 - wide, q.x1 + wide],
    [a.z, b.z - a.z, q.z0 - wide, q.z1 + wide],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return null;
      continue;
    }
    const [u, w] = d > 0 ? [(lo - p) / d, (hi - p) / d] : [(hi - p) / d, (lo - p) / d];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, w);
    if (t0 >= t1) return null;
  }
  return t0;
}
/** Where to head for now to get somewhere: around the corner of whatever is in the way. */
export function detour(from: { x: number; z: number }, to: { x: number; z: number }, room: Box, boxes: readonly Box[]) {
  const wide = WIDE - 0.02;
  let first: Box | null = null;
  let least = Infinity;
  for (const q of boxes) {
    const t = cuts(from, to, q, wide);
    if (t !== null && t < least) [first, least] = [q, t];
  }
  if (!first) return to;
  const q = first;
  const m = WIDE + 0.07;
  let best = to;
  let far = Infinity;
  for (const x of [q.x0 - m, q.x1 + m])
    for (const z of [q.z0 - m, q.z1 + m]) {
      if (x < room.x0 || x > room.x1 || z < room.z0 || z > room.z1) continue;
      const c = { x, z };
      const d0 = Math.hypot(x - from.x, z - from.z);
      if (d0 < 0.05 || cuts(from, c, q, wide) !== null || boxes.some((o) => o !== q && x > o.x0 - wide && x < o.x1 + wide && z > o.z0 - wide && z < o.z1 + wide)) continue;
      // Corners from which the goal can be seen come first.
      const d = d0 + Math.hypot(to.x - x, to.z - z) + (cuts(c, to, q, wide) === null ? 0 : 1.5);
      if (d < far) [best, far] = [c, d];
    }
  return best;
}
