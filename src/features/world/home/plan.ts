import { catalogItem } from '@/features/house/catalog/furniture';
import { deriveLevels, type LevelInfo, metaOf, wallTop } from '@/features/house/model/derive';
import { bounds, centroid, openingSpan, pointInPolygon, polygonArea, signedArea, wallDir, wallLeft, wallPieces } from '@/features/house/model/geometry';
import type { Area, HouseDoc, Item, Opening, OpeningKind, Stair, Vec2, Vec3, Wall } from '@/features/house/model/types';
import type { Point, Seat, Spot } from '../island/map';

/**
 * Our house as one walks through it: where one can stand, sit and lie, which
 * doors open and what the camera must not pass through. Numbers only.
 */

/** Half of a person's width, and how close the camera comes to a wall. */
const BODY = 0.24;
const EYE = 0.14;

type Block = { poly: Vec2[]; /** Middle and reach, to skip most of them. */ x: number; z: number; r: number; y0: number; y1: number };
export type Leaf = {
  /** The hinge, on the floor. */ at: Vec3;
  /** Direction of the closed leaf, from the hinge. */ yaw: number;
  /** Which way it turns. */ turn: 1 | -1;
  w: number;
  h: number;
  opening: Opening;
  slides?: number;
};
export type Climb = { from: number; to: number; /** Where one steps on, and where one arrives. */ foot: Point & { yaw: number }; top: Point & { yaw: number } };
export type Lamp = { at: Vec3; kind: 'lamp' | 'fire' };
export type Storey = { info: LevelInfo; index: number; y: number; /** From the floor to the ceiling. */ top: number; blocks: Block[] };
export type Plan = {
  storeys: Storey[];
  /** Walls and window panes as the camera meets them. */
  walls: Block[];
  seats: (Seat & { y: number })[];
  spots: Spot[];
  climbs: Climb[];
  leaves: Leaf[];
  lamps: Lamp[];
  /** In front of our door. */
  start: Point & { yaw: number; y: number };
  half: Vec2;
};

export const PASSES: readonly OpeningKind[] = ['door', 'double-door', 'sliding-door', 'french-door', 'arch'];
/** How high one stands on what lies in the garden. */
export const THICK: Record<Area['kind'], number> = { terrace: 0.12, pool: 0, driveway: 0.04, lawn: 0.03, path: 0.05, balcony: 0.02, deck: 0.18, 'garden-bed': 0.32 };
export const WARM_FIRE = ['fireplace', 'fire-pit', 'candles'];

export const sizeOf = (it: Item): Vec3 => it.size ?? catalogItem(it.cat)?.size ?? [0.5, 0.5, 0.5];
/** From the item's own space to the storey's. */
export const spin = (x: number, z: number, rot: number): Vec2 => [x * Math.cos(rot) + z * Math.sin(rot), -x * Math.sin(rot) + z * Math.cos(rot)];
const corners = (x: number, z: number, w: number, d: number, rot: number): Vec2[] =>
  (
    [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ] as Vec2[]
  ).map(([a, b]) => {
    const [px, pz] = spin(a, b, rot);
    return [x + px, z + pz];
  });

function block(poly: Vec2[], y0: number, y1: number): Block {
  const b = bounds(poly);
  // Always the same way round, so that "outside" is known.
  return { poly: signedArea(poly) < 0 ? [...poly].reverse() : poly, x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, r: Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2, y0, y1 };
}

/** The way out of a corner-shaped block that is grown by `r`; null when one is clear of it. */
function out(b: Block, x: number, z: number, r: number): Vec2 | null {
  if ((x - b.x) ** 2 + (z - b.z) ** 2 > (b.r + r) ** 2) return null;
  const { poly } = b;
  let best = -Infinity;
  let nx = 0;
  let nz = 0;
  let near = Infinity;
  let px = 0;
  let pz = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const c = poly[(i + 1) % poly.length];
    const ex = c[0] - a[0];
    const ez = c[1] - a[1];
    const l = Math.hypot(ex, ez);
    if (l < 1e-6) continue;
    const ox = ez / l;
    const oz = -ex / l;
    const d = (x - a[0]) * ox + (z - a[1]) * oz;
    if (d > best) [best, nx, nz] = [d, ox, oz];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (l * l)));
    const qx = a[0] + ex * t;
    const qz = a[1] + ez * t;
    const q = (x - qx) ** 2 + (z - qz) ** 2;
    if (q < near) [near, px, pz] = [q, qx, qz];
  }
  if (best >= r) return null;
  if (best <= 0) return [nx * (r - best), nz * (r - best)];
  const d = Math.sqrt(near);
  if (d >= r) return null;
  return [((x - px) / d) * (r - d), ((z - pz) / d) * (r - d)];
}

const quad = (w: Wall, t0: number, t1: number): Vec2[] => {
  const d = wallDir(w);
  const l = wallLeft(w);
  const h = w.thickness / 2;
  const at = (t: number, s: number): Vec2 => [w.a[0] + d[0] * t + l[0] * h * s, w.a[1] + d[1] * t + l[1] * h * s];
  return [at(t0, 1), at(t0, -1), at(t1, -1), at(t1, 1)];
};

type Perch = { x: number; z: number; h: number; lie?: boolean };
/** Places on a piece of furniture: across, from back to front, and how high. The front looks along +z. */
export function perches(cat: string, [w, h, d]: Vec3): Perch[] {
  const row = (n: number, gap: number, z: number, high: number): Perch[] => Array.from({ length: n }, (_, i) => ({ x: (i - (n - 1) / 2) * gap, z, h: high }));
  const across = (inner: number) => Math.max(1, Math.min(4, Math.floor(inner / 0.68)));
  switch (cat) {
    case 'sofa-3':
    case 'sofa-2':
    case 'sofa-modular':
    case 'outdoor-sofa': {
      const n = across(w - 0.36);
      return row(n, (w - 0.36) / n, 0.02, h * 0.55);
    }
    case 'sofa-curved':
      return row(2, 0.8, -0.12, h * 0.52);
    case 'sectional': {
      const n = across(w - 0.4);
      return row(n, (w - 0.4) / n, -(d - 0.95) / 2, h * 0.55);
    }
    case 'armchair':
      return row(1, 0, 0.02, h * 0.52);
    case 'lounge-chair':
      return row(1, 0, 0.02, h * 0.45);
    case 'bean-bag':
      return row(1, 0, 0.05, h * 0.6);
    case 'pouf':
      return row(1, 0, 0, h);
    case 'dining-chair':
      return row(1, 0, 0, h * 0.55);
    case 'office-chair':
      return row(1, 0, 0, h * 0.44);
    case 'bench':
      return row(across(w), Math.min(0.7, w / across(w)), 0, h);
    case 'couple-swing':
      return row(2, 0.62, 0.05, h * 0.24);
    case 'sun-lounger':
      return row(1, 0, d * 0.1, h * 0.42);
    case 'bed-double':
    case 'bed-king':
      return [-1, 1].map((s) => ({ x: (s * w) / 4.2, z: 0.02, h: h * 0.55, lie: true }));
    case 'bed-single':
      return [{ x: 0, z: 0.02, h: h * 0.58, lie: true }];
    default:
      return [];
  }
}

/** Foot and head of the stairs, in the stairs' own space. */
function ends(s: Stair): [Vec2, number, Vec2, number] {
  const L = s.length;
  const up = Math.PI;
  if (s.kind === 'l-shape') return [[0, L / 2 + 0.45], up, [s.width / 2 + (L - s.width) + 0.45, -L / 2 + s.width / 2], Math.PI / 2];
  if (s.kind === 'spiral') return [[s.width * 0.6, s.width * 0.75], up, [s.width * 0.75, s.width * 0.75], 0];
  return [[0, L / 2 + 0.45], up, [0, -L / 2 - 0.45], up];
}

export function planOf(doc: HouseDoc): Plan {
  const levels = deriveLevels(doc);
  const [, meta] = metaOf(doc);
  const half: Vec2 = [meta.plot[0] / 2, meta.plot[1] / 2];
  const plan: Plan = { storeys: [], walls: [], seats: [], spots: [], climbs: [], leaves: [], lamps: [], start: { x: 0, z: half[1] - 1, yaw: Math.PI, y: 0 }, half };
  let entrance: { rank: number; at: Point & { yaw: number; y: number } } | null = null;

  levels.forEach((info, index) => {
    const y = info.level.elevation;
    const st: Storey = { info, index, y, top: wallTop(info), blocks: [] };
    plan.storeys.push(st);
    const inside = (p: Vec2) => info.rooms.some((r) => pointInPolygon(p, r.poly));
    for (const [id, w] of info.walls) {
      const fp = info.footprints.get(id);
      if (!fp) continue;
      const open = (info.openings.get(id) ?? []).map(([, o]) => o);
      for (const pc of wallPieces(w, fp, open)) {
        const b = block([...pc.quad], y + pc.y0, y + pc.y1);
        plan.walls.push(b);
        if (pc.y0 < 1.5 && pc.y1 > 0.3) st.blocks.push(b);
      }
      const d = wallDir(w);
      const l = wallLeft(w);
      const yaw = Math.atan2(-d[1], d[0]);
      for (const o of open) {
        const s = openingSpan(w, o);
        const c: Vec2 = [w.a[0] + d[0] * s.center, w.a[1] + d[1] * s.center];
        const wide = s.end - s.start;
        if (!PASSES.includes(o.kind)) {
          const pane = block(quad(w, s.start, s.end), y + o.sill, y + o.sill + o.height);
          plan.walls.push(pane);
          st.blocks.push(pane);
          continue;
        }
        const leaf = (from: number, dir: 1 | -1, w1: number, slides?: number) => {
          const [ox, oz] = spin(from, 0, yaw);
          const turn = (dir * (o.flip ? -1 : 1)) as 1 | -1;
          plan.leaves.push({ at: [c[0] + ox, y + o.sill, c[1] + oz], yaw: dir > 0 ? yaw : yaw + Math.PI, turn, w: w1, h: o.height - 0.05, opening: o, slides });
        };
        const cw = wide - 0.1;
        if (o.kind === 'door') leaf(-cw / 2, 1, cw);
        else if (o.kind === 'double-door' || o.kind === 'french-door') {
          leaf(-cw / 2, 1, cw / 2);
          leaf(cw / 2, -1, cw / 2);
        } else if (o.kind === 'sliding-door') {
          leaf(-cw / 2, 1, cw / 2 + 0.04, cw / 2 - 0.04);
          // Half of it stays where it is, if there is room enough next to it.
          if (cw > 1.5) st.blocks.push(block(quad(w, s.center, s.end), y, y + o.height));
        }
        const side = [1, -1].map((k) => inside([c[0] + l[0] * 0.5 * k, c[1] + l[1] * 0.5 * k]));
        if (index === 0 && side[0] !== side[1]) {
          const k = side[0] ? -1 : 1;
          const rank = { 'double-door': 5, door: 4, 'french-door': 2, 'sliding-door': 1, arch: 3 }[o.kind as 'door'] + Math.min(0.9, wide / 4);
          if (!entrance || rank > entrance.rank) {
            const far = 3.4;
            const lim = (v: number, m: number) => Math.max(0.6 - m, Math.min(m - 0.6, v));
            entrance = { rank, at: { x: lim(c[0] + l[0] * k * far, half[0]), z: lim(c[1] + l[1] * k * far, half[1]), yaw: Math.atan2(-l[0] * k, -l[1] * k), y } };
          }
        }
      }
    }
    // In a fixed order, so that both phones mean the same chair.
    [...info.items]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .forEach(([, it], n) => {
        const c = catalogItem(it.cat);
        if (!c) return;
        const size = sizeOf(it);
        const [w, h, d] = size;
        const [px, py, pz] = it.pos;
        if (c.light) {
          const at = c.lightAt ?? [0, 0.8, 0];
          const [lx, lz] = spin(at[0] * w, at[2] * d, it.rot);
          plan.lamps.push({ at: [px + lx, y + py + at[1] * h, pz + lz], kind: WARM_FIRE.includes(it.cat) ? 'fire' : 'lamp' });
        }
        if (c.pet || c.walkable || c.flat || c.mount === 'ceiling' || c.mount === 'wall' || py > 1.3 || h < 0.08) return;
        // Small things on a table are not in the way; the table is.
        if (py < 0.3 || py + h > 0.5) {
          const seat = perches(it.cat, size);
          st.blocks.push(block(corners(px, pz, w * 0.94, d * 0.94, it.rot), y + py, y + py + h));
          seat.forEach((p, i) => {
            const [sx, sz] = spin(p.x, p.z, it.rot);
            const id = `h${index}-${n}${'abcd'[i]}`;
            plan.seats.push({ id, x: px + sx, z: pz + sz, yaw: it.rot, h: py + p.h, y, lie: p.lie });
            const reach = p.lie ? w / 2 + 0.6 : d / 2 + 0.55;
            const [fx, fz] = p.lie ? spin(p.x + Math.sign(p.x || 1) * (w / 4 + 0.35), p.z, it.rot) : spin(p.x, d / 2 + 0.25, it.rot);
            plan.spots.push({ id, kind: 'seat', x: px + fx, z: pz + fz, r: Math.max(0.75, reach * 0.8), y });
          });
        }
      });
    for (const [, a] of info.areas) if (a.kind === 'pool' || a.kind === 'garden-bed') for (const p of convex(a.poly)) st.blocks.push(block(p, y - 1, y + 0.4));
  });

  if (entrance) plan.start = (entrance as { at: Plan['start'] }).at;
  else if (plan.storeys[0]?.info.rooms.length) {
    const r = [...plan.storeys[0].info.rooms].sort((a, b) => b.area - a.area)[0];
    plan.start = { x: r.label[0], z: r.label[1], yaw: 0, y: plan.storeys[0].y };
  }
  Object.assign(plan.start, settleIn(plan, plan.start, plan.start, plan.start.y));

  // Up and down: by the stairs, or, in a house without any, from room to room.
  plan.storeys.forEach((st, i) => {
    const next = plan.storeys[i + 1];
    if (!next) return;
    const places = st.info.stairs.map(([, s]): Climb => {
      const [a, ya, b, yb] = ends(s);
      const [ax, az] = spin(a[0], a[1], s.rot);
      const [bx, bz] = spin(b[0], b[1], s.rot);
      return { from: i, to: i + 1, foot: { x: s.pos[0] + ax, z: s.pos[1] + az, yaw: s.rot + ya }, top: { x: s.pos[0] + bx, z: s.pos[1] + bz, yaw: s.rot + yb } };
    });
    if (!places.length) {
      const big = (s: Storey) => [...s.info.rooms].sort((a, b) => b.area - a.area)[0]?.label;
      const [a, b] = [big(st), big(next)];
      if (a && b) places.push({ from: i, to: i + 1, foot: { x: a[0], z: a[1], yaw: 0 }, top: { x: b[0], z: b[1], yaw: 0 } });
    }
    for (const c of places) {
      Object.assign(c.foot, beside(plan, st, c.foot));
      Object.assign(c.top, beside(plan, next, c.top));
      const n = plan.climbs.push(c) - 1;
      plan.spots.push({ id: `up${n}`, kind: 'stairs', index: n, x: c.foot.x, z: c.foot.z, r: 1.25, y: st.y }, { id: `down${n}`, kind: 'stairs', index: n, x: c.top.x, z: c.top.z, r: 1.25, y: next.y });
    }
  });
  return plan;
}

/** Cuts a shape with corners pointing inwards into triangles; others stay whole. */
function convex(poly: readonly Vec2[]): Vec2[][] {
  const p = signedArea(poly) < 0 ? [...poly].reverse() : [...poly];
  const turn = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  const bent = p.some((_, i) => turn(p[i], p[(i + 1) % p.length], p[(i + 2) % p.length]) < -1e-6);
  if (!bent) return [p];
  const parts: Vec2[][] = [];
  const rest = [...p];
  for (let guard = 0; rest.length > 3 && guard < 200; guard++) {
    const i = rest.findIndex((b, k) => {
      const a = rest[(k + rest.length - 1) % rest.length];
      const c = rest[(k + 1) % rest.length];
      return turn(a, b, c) > 1e-6 && !rest.some((q) => q !== a && q !== b && q !== c && pointInPolygon(q, [a, b, c]));
    });
    if (i < 0) break;
    parts.push([rest[(i + rest.length - 1) % rest.length], rest[i], rest[(i + 1) % rest.length]]);
    rest.splice(i, 1);
  }
  return [...parts, rest];
}

/** The storey someone at this height is on. */
export function storeyAt(plan: Plan, y: number): Storey {
  let at = plan.storeys[0];
  for (const s of plan.storeys) if (s.y <= y + 0.9) at = s;
  return at;
}
export const roomOf = (st: Storey, p: Point) => st.info.rooms.find((r) => pointInPolygon([p.x, p.z], r.poly)) ?? null;
const ledge = (st: Storey, p: Point) => st.info.areas.find(([, a]) => a.kind !== 'pool' && a.kind !== 'garden-bed' && pointInPolygon([p.x, p.z], a.poly))?.[1] ?? null;

export function floorOf(plan: Plan, x: number, z: number, y: number): number {
  const st = storeyAt(plan, y);
  if (!st) return 0;
  const p = { x, z };
  if (roomOf(st, p)) return st.y;
  const a = ledge(st, p);
  if (a) return (st.index ? st.y : 0) + THICK[a.kind];
  return st.index ? st.y : 0;
}

/** The nearest room, for someone who would stand in the air. */
function indoors(st: Storey, p: Point & { yaw: number }): Point & { yaw: number } {
  if (!st.info.rooms.length || roomOf(st, p)) return p;
  const r = [...st.info.rooms].sort((a, b) => Math.hypot(a.label[0] - p.x, a.label[1] - p.z) - Math.hypot(b.label[0] - p.x, b.label[1] - p.z))[0];
  return { ...p, x: r.label[0], z: r.label[1] };
}

/** The nearest place there where one really stands in a room, and not behind the wall. */
function beside(plan: Plan, st: Storey, p: Point & { yaw: number }): Point & { yaw: number } {
  for (let r = 0; r < 2.6; r += 0.25)
    for (let i = 0; i < (r ? 12 : 1); i++) {
      const a = p.yaw + (i * Math.PI) / 6;
      const to = { x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r };
      const q = settleIn(plan, to, to, st.y);
      if (roomOf(st, q) && Math.hypot(q.x - to.x, q.z - to.z) < 0.4) return { ...p, ...q };
    }
  const home = indoors(st, p);
  return { ...home, ...settleIn(plan, home, home, st.y) };
}

/** Where one gets to on the way there: past furniture and walls, never through them. */
export function settleIn(plan: Plan, to: Point, from: Point, y: number): Point {
  const st = storeyAt(plan, y);
  if (!st) return { x: to.x, z: to.z };
  const way = Math.hypot(to.x - from.x, to.z - from.z);
  const n = Math.min(400, Math.max(1, Math.ceil(way / 0.08)));
  const sx = (to.x - from.x) / n;
  const sz = (to.z - from.z) / n;
  let x = way < 1e-9 ? to.x : from.x;
  let z = way < 1e-9 ? to.z : from.z;
  const near = st.blocks.filter((b) => (x - b.x) ** 2 + (z - b.z) ** 2 < (b.r + BODY + way + 0.6) ** 2);
  for (let i = 0; i < n; i++) {
    const [ox, oz] = [x, z];
    x += sx;
    z += sz;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const b of near) {
        const o = out(b, x, z, BODY);
        if (!o) continue;
        x += o[0];
        z += o[1];
        moved = true;
      }
      if (!moved) break;
    }
    x = Math.max(0.35 - plan.half[0], Math.min(plan.half[0] - 0.35, x));
    z = Math.max(0.35 - plan.half[1], Math.min(plan.half[1] - 0.35, z));
    // Upstairs nobody walks out into the air.
    if (st.index && way > 1e-9 && !roomOf(st, { x, z }) && !ledge(st, { x, z }) && !doorway(st, x, z)) [x, z] = [ox, oz];
  }
  return { x, z };
}
/** On the threshold between a room and a balcony. */
const doorway = (st: Storey, x: number, z: number) =>
  st.info.walls.some(([id, w]) =>
    (st.info.openings.get(id) ?? []).some(([, o]) => {
      if (!PASSES.includes(o.kind)) return false;
      const s = openingSpan(w, o);
      const d = wallDir(w);
      const l = wallLeft(w);
      const t = (x - w.a[0]) * d[0] + (z - w.a[1]) * d[1];
      const side = Math.abs((x - w.a[0]) * l[0] + (z - w.a[1]) * l[1]);
      if (t < s.start || t > s.end || side > w.thickness / 2 + 0.35) return false;
      // Only where there is something to step on behind it.
      const c: Vec2 = [w.a[0] + d[0] * s.center, w.a[1] + d[1] * s.center];
      return [1, -1].every((k) => {
        const q = { x: c[0] + l[0] * 0.6 * k, z: c[1] + l[1] * 0.6 * k };
        return !!roomOf(st, q) || !!ledge(st, q);
      });
    }),
  );

/** How far the camera can go back from there before it meets a wall, a floor or a ceiling. */
export function viewOf(plan: Plan, at: Vec3, dir: Vec3, far: number): number {
  const st = storeyAt(plan, at[1] - 1);
  const room = st ? roomOf(st, { x: at[0], z: at[2] }) : null;
  const roof = room && room.tag?.ceiling !== false ? st.y + st.top - EYE : Infinity;
  const low = (st?.index ? st.y : room ? st.y : 0) + 0.25;
  const near = plan.walls.filter((b) => (at[0] - b.x) ** 2 + (at[2] - b.z) ** 2 < (b.r + far + 0.3) ** 2);
  for (let s = 0.2; s <= far; s += 0.07) {
    const x = at[0] + dir[0] * s;
    const y = at[1] + dir[1] * s;
    const z = at[2] + dir[2] * s;
    if (y > roof || y < low || near.some((b) => y > b.y0 - EYE && y < b.y1 + EYE && out(b, x, z, EYE))) return Math.max(0.2, s - 0.07);
  }
  return far;
}

export const middleOf = (plan: Plan): Vec2 => {
  const rooms = plan.storeys[0]?.info.rooms ?? [];
  if (!rooms.length) return [0, 0];
  const big = rooms.reduce((a, b) => (polygonArea(b.poly) > polygonArea(a.poly) ? b : a));
  return centroid(big.poly);
};
