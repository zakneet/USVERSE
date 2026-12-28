import { CELL, cellX, cellZ, COLS, type Kitchen, ROWS, type Trip } from './rules';

/**
 * Mochi's way through the kitchen, worked out from numbers both phones have, so
 * that she is in the same place on both. She walks between the furniture and
 * hops over counters; `OUT + column` is the open side in front of the room.
 */
export const OUT = 1000;
const PACE = { in: 2.5, out: 4.1, wait: 1, cuddle: 1 } as const;
const HOP = 0.2;
const climbs = (k: Kitchen, cell: number) => {
  const s = k.spots.find((x) => x.row * COLS + x.col === cell);
  return !s ? 1 : !s.fire && (s.kind === 'counter' || s.kind === 'board' || s.kind === 'belt') ? 2.3 : Infinity;
};
const tall = (k: Kitchen, cell: number) => cell < OUT && k.spots.some((s) => s.row * COLS + s.col === cell);
const point = (cell: number) => (cell >= OUT ? { x: cellX(cell - OUT), z: cellZ(ROWS) + CELL * 1.1 } : { x: cellX(cell % COLS), z: cellZ(Math.floor(cell / COLS)) });

/** The easiest way from one cell to another, both included; the last one may be anything. */
export function route(k: Kitchen, from: number, to: number): number[] | null {
  const n = COLS * ROWS;
  const cost = new Array<number>(n).fill(Infinity);
  const back = new Array<number>(n).fill(-1);
  const open = new Set([from]);
  cost[from] = 0;
  while (open.size) {
    let c = -1;
    for (const o of open) if (c < 0 || cost[o] < cost[c]) c = o;
    open.delete(c);
    if (c === to) break;
    const [col, row] = [c % COLS, Math.floor(c / COLS)];
    for (const [x, z] of [
      [col - 1, row],
      [col + 1, row],
      [col, row - 1],
      [col, row + 1],
    ]) {
      if (x < 0 || z < 0 || x >= COLS || z >= ROWS) continue;
      const o = z * COLS + x;
      const w = cost[c] + (o === to ? 1 : climbs(k, o));
      if (w < cost[o]) {
        cost[o] = w;
        back[o] = c;
        open.add(o);
      }
    }
  }
  if (cost[to] === Infinity) return null;
  const way = [to];
  while (way[0] !== from) way.unshift(back[way[0]]);
  return way;
}
/** Free places at the open side of the room, where she comes in and goes out. */
const doors = (k: Kitchen) => Array.from({ length: COLS }, (_, c) => (ROWS - 1) * COLS + c).filter((c) => !tall(k, c));

type Leg = { x0: number; z0: number; h0: number; x1: number; z1: number; h1: number; for: number };
function legs(k: Kitchen, path: number[], mode: Trip['mode'], from: Trip['from']): Leg[] {
  return path.slice(1).map((b, i) => {
    const p = i === 0 && from ? from : { ...point(path[i]), up: Number(tall(k, path[i])) };
    const q = point(b);
    const h1 = Number(tall(k, b));
    return { x0: p.x, z0: p.z, h0: p.up, x1: q.x, z1: q.z, h1, for: Math.max(0.05, Math.hypot(p.x - q.x, p.z - q.z) / PACE[mode] + (p.up !== h1 ? HOP : 0)) };
  });
}
export const lasts = (k: Kitchen, path: number[], mode: Trip['mode'], from?: Trip['from']) => legs(k, path, mode, from).reduce((s, l) => s + l.for, 0);
/** The cell under a point, and whether furniture stands there. */
export function under(k: Kitchen, x: number, z: number) {
  const col = Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL + COLS / 2)));
  const row = Math.max(0, Math.min(ROWS - 1, Math.floor(z / CELL + ROWS / 2)));
  const cell = row * COLS + col;
  return { cell, up: Number(tall(k, cell)) };
}

/** From outside to a place in the kitchen. */
export function enter(k: Kitchen, to: number): number[] | null {
  let best: number[] | null = null;
  for (const d of doors(k)) {
    const way = route(k, d, to);
    if (way && (!best || way.length < best.length - 1)) best = [OUT + (d % COLS), ...way];
  }
  return best;
}
export function leave(k: Kitchen, from: number): number[] {
  let best: number[] | null = null;
  for (const d of doors(k)) {
    const way = route(k, from, d);
    if (way && (!best || way.length < best.length - 1)) best = [...way, OUT + (d % COLS)];
  }
  return best ?? [from, OUT + (from % COLS)];
}

/** Where she is now. `up` counts from the floor to the top of the furniture. */
export function catAt(k: Kitchen, t: number): { x: number; z: number; up: number; yaw: number; speed: number; hop: boolean } | null {
  const c = k.cat;
  if (!c) return null;
  let left = Math.max(0, t - c.t0);
  let yaw = 0;
  const way = legs(k, c.path, c.mode, c.from);
  for (const l of way) {
    yaw = Math.atan2(l.x1 - l.x0, l.z1 - l.z0);
    if (left < l.for) {
      const u = left / l.for;
      const hop = l.h0 !== l.h1;
      const s = u * u * (3 - 2 * u);
      return {
        x: l.x0 + (l.x1 - l.x0) * u,
        z: l.z0 + (l.z1 - l.z0) * u,
        up: hop ? l.h0 + (l.h1 - l.h0) * s + Math.sin(u * Math.PI) * 0.3 : l.h0,
        yaw,
        speed: Math.hypot(l.x1 - l.x0, l.z1 - l.z0) / l.for,
        hop,
      };
    }
    left -= l.for;
  }
  const last = c.path[c.path.length - 1];
  const p = !way.length && c.from ? c.from : { ...point(last), up: Number(tall(k, last)) };
  return { x: p.x, z: p.z, up: p.up, yaw, speed: 0, hop: false };
}
