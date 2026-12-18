/**
 * Editing intents → operations. Pure functions over the document; the sync
 * engine applies, persists and shares the ops they return. Nothing here
 * mutates the document.
 */
import { catalogItem, defaultElevation, type CatalogItem } from '../catalog/furniture';
import type { LevelInfo, RoomInfo } from '../model/derive';
import {
  add,
  bounds,
  dist,
  dot,
  fitOpening,
  nodeKey,
  openingSpan,
  pointInPolygon,
  projectOnSegment,
  rectCorners,
  scale,
  sub,
  wallDir,
  wallLeft,
  wallLength,
  DEFAULT_WALL_FINISH,
} from '../model/geometry';
import { dependents } from '../model/ops';
import type { Area, AreaKind, Entity, Finish, HouseDoc, HouseOp, Item, Level, Opening, OpeningKind, Roof, RoofKind, RoomKind, RoomTag, Stair, StairKind, Vec2, Vec3, Wall } from '../model/types';

export const newId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

const create = (id: string, data: Entity): HouseOp => ({ k: 'create', id, data, base: 0 });
const update = (id: string, patch: Record<string, unknown>): HouseOp => ({ k: 'update', id, patch, base: 0 });
const remove = (id: string): HouseOp => ({ k: 'delete', id, base: 0 });

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const p2 = (p: Vec2): Vec2 => [r3(p[0]), r3(p[1])];

export const WALL_DEFAULTS = { thickness: 0.2, height: 2.7, exterior: 0.3 };

// ───────────────────────────────── levels
export function addLevelOps(levels: readonly LevelInfo[], name: string, copyWalls: boolean): { id: string; ops: HouseOp[] } {
  const top = levels[levels.length - 1];
  const id = newId();
  const level: Level = top
    ? { type: 'level', name, index: top.level.index + 1, elevation: r3(top.level.elevation + top.level.height + 0.25), height: top.level.height, slab: 0.25 }
    : { type: 'level', name, index: 0, elevation: 0.15, height: 2.7, slab: 0.3 };
  const ops: HouseOp[] = [create(id, level)];
  if (top && copyWalls) for (const [, w] of top.walls) ops.push(create(newId(), { ...w, level: id }));
  return { id, ops };
}

// ───────────────────────────────── walls
export type WallStyle = { thickness: number; height: number; left: Finish; right: Finish };

export function defaultWallStyle(level: Level): WallStyle {
  return { thickness: WALL_DEFAULTS.thickness, height: level.height, left: DEFAULT_WALL_FINISH, right: DEFAULT_WALL_FINISH };
}

/** Is the segment a→b already covered by an existing wall on the level? */
function covered(walls: readonly [string, Wall][], a: Vec2, b: Vec2) {
  for (const [, w] of walls) {
    const pa = projectOnSegment(a, w.a, w.b);
    const pb = projectOnSegment(b, w.a, w.b);
    if (pa.dist < 0.03 && pb.dist < 0.03) return true;
  }
  return false;
}

/** Walls along a polyline (optionally closed). Skips zero-length and duplicate segments. */
export function wallChainOps(info: LevelInfo, points: readonly Vec2[], style: WallStyle, closed = false): { ops: HouseOp[]; ids: string[] } {
  const ops: HouseOp[] = [];
  const ids: string[] = [];
  const n = points.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = p2(points[i]);
    const b = p2(points[(i + 1) % n]);
    if (dist(a, b) < 0.05 || covered(info.walls, a, b)) continue;
    const id = newId();
    ids.push(id);
    ops.push(create(id, { type: 'wall', level: info.id, a, b, thickness: style.thickness, height: style.height, left: style.left, right: style.right }));
  }
  return { ops, ids };
}

/** A rectangular room: four walls plus a named room tag with a floor finish. */
export function roomRectOps(info: LevelInfo, a: Vec2, b: Vec2, style: WallStyle, kind: RoomKind, name: string, floor: Finish) {
  const corners = rectCorners(a, b);
  const { ops } = wallChainOps(info, corners, style, true);
  const bb = bounds(corners);
  if (bb.w < 0.6 || bb.d < 0.6) return [];
  const tag: RoomTag = { type: 'room', level: info.id, at: p2([(bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2]), name, kind, floor, ceiling: true };
  ops.push(create(newId(), tag));
  return ops;
}

/** Moves every wall endpoint sitting on `from` (a corner drag keeps corners joined). */
export function moveNodeOps(info: LevelInfo, from: Vec2, to: Vec2): HouseOp[] {
  const key = nodeKey(from);
  const ops: HouseOp[] = [];
  for (const [id, w] of info.walls) {
    const patch: Record<string, unknown> = {};
    if (nodeKey(w.a) === key) patch.a = p2(to);
    if (nodeKey(w.b) === key) patch.b = p2(to);
    if (Object.keys(patch).length) ops.push(update(id, patch));
  }
  return ops;
}

/** Translates a wall; walls joined at its ends stretch to follow. */
export function moveWallOps(info: LevelInfo, id: string, delta: Vec2): HouseOp[] {
  const w = info.walls.find(([wid]) => wid === id)?.[1];
  if (!w) return [];
  const ka = nodeKey(w.a);
  const kb = nodeKey(w.b);
  const na = p2(add(w.a, delta));
  const nb = p2(add(w.b, delta));
  const ops: HouseOp[] = [update(id, { a: na, b: nb })];
  for (const [oid, o] of info.walls) {
    if (oid === id) continue;
    const patch: Record<string, unknown> = {};
    for (const end of ['a', 'b'] as const) {
      const k = nodeKey(o[end]);
      if (k === ka) patch[end] = na;
      else if (k === kb) patch[end] = nb;
    }
    if (Object.keys(patch).length) ops.push(update(oid, patch));
  }
  return ops;
}

/** Splits a wall at a point (keeps finishes; openings stay on the piece that contains them). */
export function splitWallOps(doc: HouseDoc, id: string, at: Vec2): HouseOp[] {
  const w = doc[id];
  if (!w || w.type !== 'wall') return [];
  const pr = projectOnSegment(at, w.a, w.b);
  const L = wallLength(w);
  const cut = pr.t * L;
  if (cut < 0.2 || cut > L - 0.2) return [];
  const p = p2(pr.point);
  const nid = newId();
  const ops: HouseOp[] = [update(id, { b: p }), create(nid, { ...w, a: p })];
  for (const [oid, e] of Object.entries(doc)) {
    if (e.type !== 'opening' || e.wall !== id) continue;
    if (e.offset > cut) ops.push(update(oid, { wall: nid, offset: r3(e.offset - cut) }));
  }
  return ops;
}

// ───────────────────────────────── openings
export const OPENING_DEFAULTS: Record<OpeningKind, { width: number; height: number; sill: number; frame: string }> = {
  door: { width: 0.9, height: 2.1, sill: 0, frame: 'wood-white' },
  'double-door': { width: 1.6, height: 2.2, sill: 0, frame: 'oak-natural' },
  'sliding-door': { width: 2.4, height: 2.2, sill: 0, frame: 'aluminium' },
  'french-door': { width: 1.5, height: 2.2, sill: 0, frame: 'wood-white' },
  window: { width: 1.2, height: 1.3, sill: 0.9, frame: 'wood-white' },
  'full-window': { width: 2.2, height: 2.3, sill: 0.05, frame: 'metal-black' },
  'bay-window': { width: 1.8, height: 1.4, sill: 0.5, frame: 'wood-white' },
  arch: { width: 1.2, height: 2.3, sill: 0, frame: 'plaster' },
};

export function openingOps(doc: HouseDoc, wallId: string, kind: OpeningKind, offset: number): { id: string; ops: HouseOp[] } | null {
  const wall = doc[wallId];
  if (!wall || wall.type !== 'wall') return null;
  const d = OPENING_DEFAULTS[kind];
  const others = Object.values(doc).filter((e): e is Opening => e.type === 'opening' && e.wall === wallId);
  const o: Opening = { type: 'opening', wall: wallId, kind, offset, width: d.width, height: d.height, sill: d.sill, frame: { mat: d.frame }, flip: false };
  // Try the requested spot, then slide left/right to the nearest free one.
  for (const shift of [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.5, -1.5]) {
    const fitted = fitOpening(wall, { ...o, offset: offset + shift }, others);
    if (fitted) {
      const id = newId();
      return { id, ops: [create(id, { ...fitted, offset: r3(fitted.offset), width: r3(fitted.width) })] };
    }
  }
  return null;
}

/** Moves an opening along its wall, refusing overlaps. */
export function slideOpeningOps(doc: HouseDoc, id: string, offset: number): HouseOp[] {
  const o = doc[id];
  if (!o || o.type !== 'opening') return [];
  const wall = doc[o.wall];
  if (!wall || wall.type !== 'wall') return [];
  const others = Object.entries(doc)
    .filter(([oid, e]) => oid !== id && e.type === 'opening' && e.wall === o.wall)
    .map(([, e]) => e as Opening);
  const fitted = fitOpening(wall, { ...o, offset }, others);
  return fitted ? [update(id, { offset: r3(fitted.offset) })] : [];
}

// ───────────────────────────────── furniture
/** Puts an item's back against the closest wall face, facing into the room. */
export function snapToWall(info: LevelInfo, p: Vec2, depth: number, maxDist: number): { pos: Vec2; rot: number; wall: string } | null {
  let best: { pos: Vec2; rot: number; wall: string; d: number } | null = null;
  for (const [id, w] of info.walls) {
    const pr = projectOnSegment(p, w.a, w.b);
    const gap = pr.dist - w.thickness / 2 - depth / 2;
    if (gap > maxDist || (best && pr.dist >= best.d)) continue;
    const l = wallLeft(w);
    const side = dot(sub(p, pr.point), l) >= 0 ? 1 : -1;
    const n: Vec2 = scale(l, side);
    const pos = add(pr.point, scale(n, w.thickness / 2 + depth / 2 + 0.005));
    best = { pos: p2(pos), rot: r3(Math.atan2(n[0], n[1])), wall: id, d: pr.dist };
  }
  return best ? { pos: best.pos, rot: best.rot, wall: best.wall } : null;
}

export function itemOps(info: LevelInfo, cat: string, at: Vec2, rot = 0): { id: string; ops: HouseOp[] } | null {
  const c = catalogItem(cat);
  if (!c) return null;
  const y = defaultElevation(c, info.level.height);
  let pos: Vec2 = at;
  let r = rot;
  if (c.mount === 'wall') {
    const s = snapToWall(info, at, c.size[2], 3);
    if (s) {
      pos = s.pos;
      r = s.rot;
    }
  }
  const id = newId();
  const item: Item = { type: 'item', level: info.id, cat, pos: [r3(pos[0]), r3(y), r3(pos[1])], rot: r3(r) };
  return { id, ops: [create(id, item)] };
}

/** Where a dragged item lands: wall-mounted pieces stick to walls, others snap when backed up to one. */
export function dragItemTarget(info: LevelInfo, item: Item, p: Vec2, grid = 0.05): { pos: Vec3; rot: number } {
  const c = catalogItem(item.cat);
  const size = item.size ?? c?.size ?? [0.5, 0.5, 0.5];
  const snapped: Vec2 = grid > 0 ? [Math.round(p[0] / grid) * grid, Math.round(p[1] / grid) * grid] : p;
  if (c?.mount === 'wall') {
    const s = snapToWall(info, p, size[2], 2);
    if (s) return { pos: [s.pos[0], item.pos[1], s.pos[1]], rot: s.rot };
  } else if (c && !c.flat && c.mount !== 'ceiling') {
    const s = snapToWall(info, p, size[2], 0.18);
    if (s) {
      // Only snap when the item already roughly faces away from that wall.
      const diff = Math.abs(((s.rot - item.rot + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (diff > Math.PI * 0.6) return { pos: [s.pos[0], item.pos[1], s.pos[1]], rot: s.rot };
    }
  }
  return { pos: [r3(snapped[0]), item.pos[1], r3(snapped[1])], rot: item.rot };
}

export function duplicateOps(doc: HouseDoc, id: string): { id: string; ops: HouseOp[] } | null {
  const e = doc[id];
  if (!e || e.type !== 'item') return null;
  const nid = newId();
  return { id: nid, ops: [create(nid, { ...e, pos: [r3(e.pos[0] + 0.3), e.pos[1], r3(e.pos[2] + 0.3)], locked: false })] };
}

/** Deletes entities and everything that depends on them (openings of a wall, contents of a level). */
export function deleteOps(doc: HouseDoc, ids: readonly string[]): HouseOp[] {
  const all = new Set<string>();
  for (const id of ids) {
    if (!doc[id]) continue;
    all.add(id);
    for (const d of dependents(doc, id)) all.add(d);
  }
  return [...all].map(remove);
}

export function patchOps(id: string, patch: Record<string, unknown>): HouseOp[] {
  return [update(id, patch)];
}

// ───────────────────────────────── outdoor, roofs, stairs
export const AREA_FINISH: Record<AreaKind, string> = {
  terrace: 'travertine',
  pool: 'limestone',
  driveway: 'gravel',
  lawn: 'grass',
  path: 'paving',
  balcony: 'deck-wood',
  deck: 'deck-wood',
  'garden-bed': 'soil',
};

export function areaOps(levelId: string, kind: AreaKind, a: Vec2, b: Vec2): HouseOp[] {
  const poly = rectCorners(a, b).map(p2);
  const bb = bounds(poly);
  if (bb.w < 0.5 || bb.d < 0.5) return [];
  const area: Area = { type: 'area', level: levelId, kind, poly, finish: { mat: AREA_FINISH[kind] }, depth: kind === 'pool' ? 1.5 : kind === 'balcony' ? 0.2 : null };
  return [create(newId(), area)];
}

export function roofOps(levelId: string, kind: RoofKind): HouseOp[] {
  const roof: Roof = {
    type: 'roof',
    level: levelId,
    kind,
    pitch: kind === 'flat' ? 2 : kind === 'shed' ? 15 : 32,
    overhang: kind === 'flat' ? 0.1 : 0.45,
    finish: { mat: kind === 'flat' ? 'concrete-raw' : 'roof-terracotta' },
    poly: null,
  };
  return [create(newId(), roof)];
}

export function stairOps(levelId: string, kind: StairKind, at: Vec2): HouseOp[] {
  const st: Stair = {
    type: 'stair',
    level: levelId,
    kind,
    pos: p2(at),
    rot: 0,
    width: kind === 'spiral' ? 1.6 : 1.0,
    length: kind === 'spiral' ? 1.6 : kind === 'l-shape' ? 3.4 : 3.6,
    finish: { mat: 'oak-natural' },
  };
  return [create(newId(), st)];
}

// ───────────────────────────────── the furnishing helper
type Side = 'n' | 's' | 'w' | 'e';

type RoomFrame = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Door ranges along each side (absolute coordinate along the side). */
  doors: Record<Side, [number, number][]>;
  windows: Record<Side, [number, number][]>;
};

function roomFrame(doc: HouseDoc, info: LevelInfo, room: RoomInfo): RoomFrame {
  const bb = bounds(room.poly);
  const f: RoomFrame = { minX: bb.minX + 0.12, maxX: bb.maxX - 0.12, minZ: bb.minZ + 0.12, maxZ: bb.maxZ - 0.12, doors: { n: [], s: [], w: [], e: [] }, windows: { n: [], s: [], w: [], e: [] } };
  for (const [wid, w] of info.walls) {
    const ops = info.openings.get(wid);
    if (!ops) continue;
    const d = wallDir(w);
    const horizontal = Math.abs(d[1]) < 0.2;
    const vertical = Math.abs(d[0]) < 0.2;
    let side: Side | null = null;
    if (horizontal && Math.abs(w.a[1] - bb.minZ) < 0.15) side = 'n';
    else if (horizontal && Math.abs(w.a[1] - bb.maxZ) < 0.15) side = 's';
    else if (vertical && Math.abs(w.a[0] - bb.minX) < 0.15) side = 'w';
    else if (vertical && Math.abs(w.a[0] - bb.maxX) < 0.15) side = 'e';
    if (!side) continue;
    for (const [, o] of ops) {
      const span = openingSpan(w, o);
      const p0 = add(w.a, scale(d, span.start));
      const p1 = add(w.a, scale(d, span.end));
      const k = side === 'n' || side === 's' ? 0 : 1;
      const r: [number, number] = [Math.min(p0[k], p1[k]) - 0.15, Math.max(p0[k], p1[k]) + 0.15];
      if (o.sill < 0.3) f.doors[side].push([r[0] - 0.45, r[1] + 0.45]);
      else f.windows[side].push(r);
    }
  }
  void doc;
  return f;
}

const sideLen = (f: RoomFrame, s: Side) => (s === 'n' || s === 's' ? f.maxX - f.minX : f.maxZ - f.minZ);
const sideStart = (f: RoomFrame, s: Side) => (s === 'n' || s === 's' ? f.minX : f.minZ);

/** Longest free stretch on a side (avoiding doors and, optionally, windows). */
function freeSpan(f: RoomFrame, s: Side, avoidWindows: boolean): [number, number] {
  const a = sideStart(f, s);
  const b = a + sideLen(f, s);
  const blocks = [...f.doors[s], ...(avoidWindows ? f.windows[s] : [])].sort((x, y) => x[0] - y[0]);
  let best: [number, number] = [a, a];
  let cursor = a;
  for (const [x0, x1] of blocks) {
    if (x0 - cursor > best[1] - best[0]) best = [cursor, Math.min(x0, b)];
    cursor = Math.max(cursor, x1);
  }
  if (b - cursor > best[1] - best[0]) best = [cursor, b];
  return best;
}

const SIDE_ROT: Record<Side, number> = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 };

function opposite(s: Side): Side {
  return s === 'n' ? 's' : s === 's' ? 'n' : s === 'w' ? 'e' : 'w';
}

/**
 * Rule-based interior layout for one room. Runs fully on the device: no
 * personal data leaves the phone. Returns create ops for a proposal that the
 * partner approves before it lands in the shared house.
 */
export function furnishRoomOps(doc: HouseDoc, info: LevelInfo, room: RoomInfo, kindOverride?: RoomKind): HouseOp[] {
  const kind = kindOverride ?? room.tag?.kind ?? 'living';
  const f = roomFrame(doc, info, room);
  const W = f.maxX - f.minX;
  const D = f.maxZ - f.minZ;
  if (W < 1.2 || D < 1.2) return [];
  const cx = (f.minX + f.maxX) / 2;
  const cz = (f.minZ + f.maxZ) / 2;
  const ops: HouseOp[] = [];
  const taken: { x0: number; x1: number; z0: number; z1: number }[] = [];
  const level = info.level;

  const put = (cat: string, x: number, z: number, rot: number, size?: Vec3, y?: number, over = false) => {
    const c: CatalogItem | undefined = catalogItem(cat);
    if (!c) return;
    const s = size ?? c.size;
    const quarter = Math.abs(Math.sin(rot)) > 0.7;
    const hw = (quarter ? s[2] : s[0]) / 2;
    const hd = (quarter ? s[0] : s[2]) / 2;
    const box = { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd };
    if (!c.flat && c.mount !== 'ceiling' && c.mount !== 'wall') {
      if (box.x0 < f.minX - 0.02 || box.x1 > f.maxX + 0.02 || box.z0 < f.minZ - 0.02 || box.z1 > f.maxZ + 0.02) return;
      if (!over && taken.some((t) => box.x0 < t.x1 - 0.01 && box.x1 > t.x0 + 0.01 && box.z0 < t.z1 - 0.01 && box.z1 > t.z0 + 0.01)) return;
      if (!pointInPolygon([x, z], room.poly)) return;
      if (!over) taken.push(box);
    }
    const item: Item = { type: 'item', level: info.id, cat, pos: [r3(x), r3(y ?? defaultElevation(c, level.height)), r3(z)], rot: r3(rot), size: size ?? null };
    ops.push(create(newId(), item));
  };

  /** Places a piece against a side at a given position along it. */
  const against = (cat: string, side: Side, along: number, size?: Vec3, y?: number, gap = 0) => {
    const c = catalogItem(cat);
    if (!c) return;
    const d = (size ?? c.size)[2];
    const rot = SIDE_ROT[side];
    const off = d / 2 + gap;
    if (side === 'n') put(cat, along, f.minZ + off, rot, size, y);
    else if (side === 's') put(cat, along, f.maxZ - off, rot, size, y);
    else if (side === 'w') put(cat, f.minX + off, along, rot, size, y);
    else put(cat, f.maxX - off, along, rot, size, y);
  };

  /** Point `dist` metres into the room from the middle of a side. */
  const inward = (side: Side, along: number, distIn: number): Vec2 =>
    side === 'n' ? [along, f.minZ + distIn] : side === 's' ? [along, f.maxZ - distIn] : side === 'w' ? [f.minX + distIn, along] : [f.maxX - distIn, along];

  const sides: Side[] = ['n', 's', 'w', 'e'];
  const byFree = (avoidWindows: boolean) =>
    [...sides].sort((a, b) => {
      const fa = freeSpan(f, a, avoidWindows);
      const fb = freeSpan(f, b, avoidWindows);
      return fb[1] - fb[0] - (fa[1] - fa[0]);
    });
  const mid = (s: Side, avoidWindows: boolean) => {
    const sp = freeSpan(f, s, avoidWindows);
    return (sp[0] + sp[1]) / 2;
  };
  const spanLen = (s: Side, avoidWindows: boolean) => {
    const sp = freeSpan(f, s, avoidWindows);
    return sp[1] - sp[0];
  };

  switch (kind) {
    case 'bedroom':
    case 'kids': {
      const s = byFree(false)[0];
      const m = mid(s, false);
      const bed = kind === 'kids' ? 'bed-single' : W * D > 11 ? 'bed-king' : 'bed-double';
      const bw = catalogItem(bed)!.size[0];
      against(bed, s, m);
      const ns = s === 'n' || s === 's';
      for (const k of [-1, 1]) against('nightstand', s, m + k * (bw / 2 + 0.3));
      const [bx, bz] = inward(s, m, 1.3);
      if (kind !== 'kids') put('rug', bx, bz, SIDE_ROT[s], [Math.min(bw + 1.0, ns ? W - 0.3 : D - 0.3), 0.012, 1.7]);
      against('wall-art', s, m, undefined, 1.35);
      const o = byFree(true).find((x) => x !== s && spanLen(x, true) > 1.7);
      if (o) against(kind === 'kids' ? 'toy-chest' : 'wardrobe', o, mid(o, true));
      if (kind === 'kids') {
        const corner = inward(opposite(s), sideStart(f, opposite(s)) + 0.9, 0.9);
        put('teepee', corner[0], corner[1], 0);
        put('rug-round', cx, cz, 0, [1.4, 0.012, 1.4]);
        put('teddy', bx + 0.3, bz, 0);
      } else {
        const p = inward(opposite(s), sideStart(f, opposite(s)) + 0.45, 0.45);
        put('monstera', p[0], p[1], 0);
      }
      put('ceiling-light', cx, cz, 0);
      break;
    }
    case 'living': {
      const s = byFree(false)[0];
      const m = mid(s, false);
      const ns = s === 'n' || s === 's';
      const long = ns ? W : D;
      // The biggest sofa that fits the longest free stretch of wall.
      const free = spanLen(s, false);
      const sofa = free > 3.1 && long > 4.2 && (ns ? D : W) > 5 ? 'sectional' : free > 3.1 ? 'sofa-modular' : free > 2.3 ? 'sofa-3' : 'sofa-2';
      against(sofa, s, m);
      const depth = catalogItem(sofa)!.size[2];
      const t = inward(s, m, depth + 0.75);
      put('rug', t[0], t[1] - (ns ? 0 : 0), SIDE_ROT[s], [Math.min(2.6, long - 0.6), 0.012, 1.9]);
      put('coffee-table', t[0], t[1], SIDE_ROT[s]);
      const o = opposite(s);
      if (spanLen(o, false) > 1.9) {
        against('tv-unit', o, mid(o, false));
        against('tv', o, mid(o, false), undefined, 1.05);
      }
      const sw = catalogItem(sofa)!.size[0];
      // Which way the pieces' own x axis runs along this wall.
      const dir = s === 'n' || s === 'e' ? 1 : -1;
      if (sofa === 'sofa-modular') {
        // An arc lamp stands past one end and leans its shade over the sofa.
        const lamp = catalogItem('lamp-arc')!.size;
        const at = inward(s, m - dir * (sw / 2 + 0.3 - lamp[0] / 2 + 0.15), lamp[2] / 2 + 0.05);
        put('lamp-arc', at[0], at[1], SIDE_ROT[s], undefined, undefined, true);
        against('side-table', s, m + dir * (sw / 2 + 0.3));
      } else {
        against('floor-lamp', s, m + sw / 2 + 0.3);
        against('side-table', s, m - sw / 2 - 0.3);
      }
      const side2 = ns ? (spanLen('w', false) > spanLen('e', false) ? 'w' : 'e') : spanLen('n', false) > spanLen('s', false) ? 'n' : 's';
      const ap = inward(side2 as Side, ns ? (f.minZ + f.maxZ) / 2 : (f.minX + f.maxX) / 2, 0.7);
      put(sofa === 'sofa-modular' ? 'lounge-chair' : 'armchair', ap[0], ap[1], SIDE_ROT[side2 as Side]);
      if (spanLen(side2 as Side, true) > 2.6) against('bookshelf', side2 as Side, mid(side2 as Side, true) + 0.9);
      const corner = inward(o, sideStart(f, o) + 0.45, 0.45);
      put(sofa === 'sofa-modular' ? 'monstera' : 'fiddle-leaf', corner[0], corner[1], 0);
      put('pendant', cx, cz, 0);
      break;
    }
    case 'kitchen': {
      const s = byFree(false)[0];
      const [a0, a1] = freeSpan(f, s, false);
      const run = ['fridge', 'kitchen-drawers', 'kitchen-sink', 'kitchen-base', 'kitchen-cooktop', 'kitchen-drawers', 'kitchen-base', 'kitchen-tall'];
      let x = a0 + 0.02;
      for (const cat of run) {
        const w = catalogItem(cat)!.size[0];
        if (x + w > a1 - 0.02) break;
        against(cat, s, x + w / 2);
        if (cat !== 'fridge' && cat !== 'kitchen-tall' && !f.windows[s].some(([w0, w1]) => x + w > w0 && x < w1)) {
          against(cat === 'kitchen-cooktop' ? 'range-hood' : 'kitchen-wall', s, x + w / 2, cat === 'kitchen-cooktop' ? undefined : [w, 0.72, 0.35], cat === 'kitchen-cooktop' ? 1.55 : 1.45);
        }
        x += w;
      }
      const ns = s === 'n' || s === 's';
      if ((ns ? D : W) > 3.4 && (ns ? W : D) > 3.0) {
        const p = inward(s, (a0 + a1) / 2, 0.6 + 1.1 + 0.5);
        put('kitchen-island', p[0], p[1], SIDE_ROT[s], [Math.min(2.2, (ns ? W : D) - 1.4), 0.92, 1.0]);
        const q = inward(s, (a0 + a1) / 2, 0.6 + 1.1 + 1.25);
        for (const k of [-0.55, 0, 0.55]) put('bar-stool', q[0] + (ns ? k : 0), q[1] + (ns ? 0 : k), SIDE_ROT[s]);
      }
      put('pendant', cx, cz, 0);
      break;
    }
    case 'dining': {
      const along = W >= D;
      const tl = Math.min(2.2, Math.max(1.2, (along ? W : D) - 1.8));
      const rot = along ? 0 : Math.PI / 2;
      put('dining-table', cx, cz, rot, [tl, 0.75, 0.9]);
      const n = Math.max(1, Math.floor(tl / 0.6));
      for (let i = 0; i < n; i++) {
        const o = -tl / 2 + (tl / n) * (i + 0.5);
        if (along) {
          put('dining-chair', cx + o, cz - 0.62, 0);
          put('dining-chair', cx + o, cz + 0.62, Math.PI);
        } else {
          put('dining-chair', cx - 0.62, cz + o, Math.PI / 2);
          put('dining-chair', cx + 0.62, cz + o, -Math.PI / 2);
        }
      }
      put('pendant', cx, cz, 0);
      const s = byFree(true)[0];
      if (spanLen(s, true) > 1.8) against('sideboard', s, mid(s, true));
      against('vase-flowers', s, mid(s, true), undefined, 0.8);
      break;
    }
    case 'bathroom': {
      const short: Side = W < D ? 'n' : 'w';
      const sorted = byFree(false);
      const tubSide = sorted.includes(short) && spanLen(short, false) > 1.65 ? short : sorted[0];
      if (spanLen(tubSide, false) > 1.65) against('bathtub', tubSide, mid(tubSide, false));
      else against('shower', tubSide, sideStart(f, tubSide) + 0.45);
      const o = sorted.find((x) => x !== tubSide) ?? opposite(tubSide);
      const m = mid(o, false);
      against('vanity-sink', o, m - 0.4);
      against('bath-mirror', o, m - 0.4, undefined, 1.15);
      against('toilet', o, m + 0.6);
      against('towel-rail', opposite(o), mid(opposite(o), false), undefined, 0.5);
      const c = inward(opposite(tubSide), sideStart(f, opposite(tubSide)) + 0.3, 0.3);
      put('small-plant', c[0], c[1], 0);
      put('ceiling-light', cx, cz, 0);
      break;
    }
    case 'office': {
      const withWindow = sides.find((x) => f.windows[x].length && spanLen(x, false) > 1.5);
      const s = withWindow ?? byFree(false)[0];
      const m = mid(s, false);
      against('desk', s, m);
      const c = inward(s, m, 0.95);
      put('office-chair', c[0], c[1], SIDE_ROT[s] + Math.PI);
      against('monitor', s, m, undefined, 0.75, 0.15);
      against('table-lamp', s, m + 0.5, undefined, 0.75);
      const o = byFree(true).find((x) => x !== s);
      if (o && spanLen(o, true) > 1) against('bookcase', o, mid(o, true));
      const p = inward(opposite(s), sideStart(f, opposite(s)) + 0.4, 0.4);
      put('monstera', p[0], p[1], 0);
      put('ceiling-light', cx, cz, 0);
      break;
    }
    case 'hall': {
      const s = byFree(true)[0];
      if (spanLen(s, true) > 1.2) {
        against('sideboard', s, mid(s, true), [1.1, 0.8, 0.35]);
        against('mirror-round', s, mid(s, true), undefined, 1.25);
      }
      put('ceiling-light', cx, cz, 0);
      break;
    }
    default: {
      const p = inward('n', f.minX + 0.45, 0.45);
      put('monstera', p[0], p[1], 0);
      put('ceiling-light', cx, cz, 0);
    }
  }
  return ops;
}
