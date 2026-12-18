/**
 * Starting points for a new dream house. Templates are produced with the same
 * edit functions as manual work, so everything they create is editable.
 */
import { deriveLevels } from '../model/derive';
import { projectOnSegment, wallLength } from '../model/geometry';
import { applyOps } from '../model/ops';
import type { AreaKind, Finish, HouseDoc, HouseOp, Meta, OpeningKind, RoomKind, Vec2, Wall } from '../model/types';
import { addLevelOps, areaOps, furnishRoomOps, itemOps, newId, openingOps, roofOps, stairOps, wallChainOps } from './actions';

export type TemplateId = 'empty' | 'cottage' | 'villa';
export const TEMPLATES: TemplateId[] = ['empty', 'cottage', 'villa'];

/** Localised labels the template needs (room and level names). */
export type TemplateNames = { ground: string; upper: string; rooms: Record<RoomKind, string> };

export const ROOM_KINDS: RoomKind[] = ['living', 'kitchen', 'dining', 'bedroom', 'bathroom', 'office', 'hall', 'kids', 'laundry', 'garage', 'other'];

export function templateNames(t: (k: string) => string): TemplateNames {
  const rooms = Object.fromEntries(ROOM_KINDS.map((k) => [k, t(`house.room.${k}`)])) as Record<RoomKind, string>;
  return { ground: t('house.levelGround'), upper: t('house.levelUpper'), rooms };
}

class DocBuilder {
  doc: HouseDoc = {};
  ops: HouseOp[] = [];
  apply(ops: HouseOp[]) {
    this.ops.push(...ops);
    this.doc = applyOps(this.doc, ops);
  }
  level(id: string) {
    return deriveLevels(this.doc).find((l) => l.id === id)!;
  }
  walls(level: string, points: Vec2[], closed: boolean, thickness: number, left: Finish, right: Finish) {
    const info = this.level(level);
    const { ops } = wallChainOps(info, points, { thickness, height: info.level.height, left, right }, closed);
    this.apply(ops);
  }
  /** Places an opening on whichever wall passes through `at`. */
  opening(level: string, at: Vec2, kind: OpeningKind, patch?: Partial<{ width: number; height: number; sill: number; flip: boolean; frame: Finish }>) {
    let best: { id: string; w: Wall; t: number; d: number } | null = null;
    for (const [id, e] of Object.entries(this.doc)) {
      if (e.type !== 'wall' || e.level !== level) continue;
      const pr = projectOnSegment(at, e.a, e.b);
      if (pr.dist < 0.2 && (!best || pr.dist < best.d)) best = { id, w: e, t: pr.t, d: pr.dist };
    }
    if (!best) return;
    const res = openingOps(this.doc, best.id, kind, best.t * wallLength(best.w));
    if (!res) return;
    const op = res.ops[0];
    if (patch && op.k === 'create' && op.data.type === 'opening') op.data = { ...op.data, ...patch };
    this.apply(res.ops);
  }
  room(level: string, at: Vec2, kind: RoomKind, name: string, floor: string) {
    this.apply([{ k: 'create', id: newId(), base: 0, data: { type: 'room', level, at, name, kind, floor: { mat: floor }, ceiling: true } }]);
  }
  area(level: string, kind: AreaKind, a: Vec2, b: Vec2, finish?: string) {
    const ops = areaOps(level, kind, a, b);
    if (finish && ops[0]?.k === 'create' && ops[0].data.type === 'area') ops[0].data = { ...ops[0].data, finish: { mat: finish } };
    this.apply(ops);
  }
  item(level: string, cat: string, at: Vec2, rot = 0) {
    const res = itemOps(this.level(level), cat, at, rot);
    if (res) this.apply(res.ops);
  }
  furnish(level: string, skip: string[] = []) {
    const info = this.level(level);
    for (const r of info.rooms) if (r.tag && !skip.includes(r.tag.kind ?? '')) this.apply(furnishRoomOps(this.doc, this.level(level), r));
  }
}

const PAINT: Finish = { mat: 'paint-warm-white' };

export function templateOps(id: TemplateId, names: TemplateNames): HouseOp[] {
  const b = new DocBuilder();
  const meta: Meta = { type: 'meta', lighting: 'golden', plot: id === 'villa' ? [36, 28] : [30, 24], northDeg: 0 };
  b.apply([{ k: 'create', id: newId(), base: 0, data: meta }]);
  const g = addLevelOps([], names.ground, false);
  b.apply(g.ops);
  if (id === 'empty') return b.ops;
  if (id === 'cottage') cottage(b, g.id, names);
  else villa(b, g.id, names);
  return b.ops;
}

function cottage(b: DocBuilder, L: string, n: TemplateNames) {
  const ext: Finish = { mat: 'paint-cream' };
  b.walls(
    L,
    [
      [-6, -4.5],
      [6, -4.5],
      [6, 4.5],
      [-6, 4.5],
    ],
    true,
    0.3,
    ext,
    PAINT,
  );
  const part = (pts: Vec2[], left: Finish = PAINT, right: Finish = PAINT) => b.walls(L, pts, false, 0.12, left, right);
  part([
    [-6, 0],
    [-2, 0],
    [1, 0],
  ]);
  part([
    [-2, -4.5],
    [-2, 0],
  ]);
  part([
    [1, -4.5],
    [1, 0],
    [1, 4.5],
  ]);
  part([
    [2.8, -4.5],
    [2.8, -1.5],
    [2.8, 0.5],
    [2.8, 4.5],
  ]);
  part([
    [2.8, -1.5],
    [6, -1.5],
  ]);
  part(
    [
      [2.8, 0.5],
      [6, 0.5],
    ],
    { mat: 'zellige-sage' },
    PAINT,
  );
  // openings
  b.opening(L, [1.9, 4.5], 'door', { width: 1.0, frame: { mat: 'oak-natural' } });
  b.opening(L, [-2.8, 4.5], 'french-door');
  b.opening(L, [-5.0, 4.5], 'window');
  b.opening(L, [-6, 2.2], 'sliding-door');
  b.opening(L, [-6, -2.5], 'window');
  b.opening(L, [-4, -4.5], 'window', { width: 1.6 });
  b.opening(L, [-0.5, -4.5], 'window');
  b.opening(L, [4.4, -4.5], 'window');
  b.opening(L, [6, -0.5], 'window', { width: 0.7, height: 0.8, sill: 1.4 });
  b.opening(L, [6, 2.5], 'bay-window');
  b.opening(L, [4.4, 4.5], 'window');
  b.opening(L, [-4, 0], 'arch', { width: 1.8 });
  b.opening(L, [-0.5, 0], 'arch', { width: 1.6 });
  b.opening(L, [-2, -2.2], 'arch', { width: 1.6 });
  b.opening(L, [1, 2.2], 'double-door', { width: 1.4 });
  b.opening(L, [1, -2.6], 'door');
  b.opening(L, [2.8, -3.6], 'door', { flip: true });
  b.opening(L, [2.8, -0.5], 'door', { flip: true });
  b.opening(L, [2.8, 1.4], 'door', { flip: true });
  // rooms
  b.room(L, [-2.5, 2.25], 'living', n.rooms.living, 'oak-herringbone');
  b.room(L, [-4, -2.25], 'kitchen', n.rooms.kitchen, 'cement-hex');
  b.room(L, [-0.5, -2.25], 'dining', n.rooms.dining, 'oak-natural');
  b.room(L, [1.9, 0], 'hall', n.rooms.hall, 'travertine');
  b.room(L, [4.4, 2.5], 'bedroom', n.rooms.bedroom, 'oak-light');
  b.room(L, [4.4, -0.5], 'bathroom', n.rooms.bathroom, 'terrazzo');
  b.room(L, [4.4, -3], 'kids', n.rooms.kids, 'oak-light');
  b.apply(roofOps(L, 'gable'));
  // garden
  b.area(L, 'terrace', [-6.3, 4.7], [-0.4, 7.6]);
  b.area(L, 'pool', [-5.5, 9.0], [0.5, 11.2]);
  b.area(L, 'path', [1.25, 4.7], [2.55, 12]);
  b.area(L, 'driveway', [7, -1], [10.2, 12]);
  b.area(L, 'garden-bed', [-14.5, -11.5], [-7, -10]);
  b.furnish(L);
  b.item(L, 'outdoor-sofa', [-3.2, 5.6], 0);
  b.item(L, 'parasol', [-1.4, 6.6]);
  b.item(L, 'fire-pit', [-3.2, 7.2]);
  b.item(L, 'sun-lounger', [2.5, 9.8], -Math.PI / 2);
  b.item(L, 'palm', [-7.8, 10.5]);
  b.item(L, 'tree', [-11, -6]);
  b.item(L, 'tree', [12, -8]);
  b.item(L, 'olive-tree', [3.6, 6]);
  b.item(L, 'couple-swing', [-11, 4], Math.PI / 2);
  b.item(L, 'car', [8.6, 6.5]);
  b.item(L, 'lamp-post', [2.9, 11]);
  b.item(L, 'hedge', [-10, -11.2]);
  b.item(L, 'hedge', [-12.2, -11.2]);
}

function villa(b: DocBuilder, L: string, n: TemplateNames) {
  const ext: Finish = { mat: 'stone-stacked' };
  b.walls(
    L,
    [
      [-7, -4.5],
      [7, -4.5],
      [7, 4.5],
      [-7, 4.5],
    ],
    true,
    0.3,
    ext,
    PAINT,
  );
  const part = (pts: Vec2[], left: Finish = PAINT, right: Finish = PAINT) => b.walls(L, pts, false, 0.12, left, right);
  part([
    [0, -4.5],
    [0, 0],
    [0, 4.5],
  ]);
  part([
    [-7, 0],
    [0, 0],
    [4, 0],
    [7, 0],
  ]);
  part([
    [4, -4.5],
    [4, 0],
    [4, 4.5],
  ]);
  b.opening(L, [-3.5, 4.5], 'full-window', { width: 4.2 });
  b.opening(L, [-7, 2.2], 'sliding-door', { width: 2.6 });
  b.opening(L, [-3.5, -4.5], 'window', { width: 2.4 });
  b.opening(L, [-7, -2.2], 'window');
  b.opening(L, [2, 4.5], 'door', { width: 1.1, frame: { mat: 'walnut' } });
  b.opening(L, [2, -4.5], 'window');
  b.opening(L, [5.5, -4.5], 'window', { width: 0.8, height: 0.8, sill: 1.4 });
  b.opening(L, [5.5, 4.5], 'window');
  b.opening(L, [7, 2.2], 'window');
  b.opening(L, [-3.5, 0], 'arch', { width: 3.2 });
  b.opening(L, [0, 2.6], 'arch', { width: 1.4 });
  b.opening(L, [2, 0], 'door');
  b.opening(L, [4, -2.2], 'door', { flip: true });
  b.opening(L, [4, 2.2], 'door', { flip: true });
  b.room(L, [-3.5, 2.25], 'living', n.rooms.living, 'travertine');
  b.room(L, [-3.5, -2.25], 'kitchen', n.rooms.kitchen, 'terrazzo');
  b.room(L, [2, 2.25], 'hall', n.rooms.hall, 'travertine');
  b.room(L, [2, -2.25], 'office', n.rooms.office, 'oak-herringbone');
  b.room(L, [5.5, -2.25], 'bathroom', n.rooms.bathroom, 'marble-carrara');
  b.room(L, [5.5, 2.25], 'bedroom', n.rooms.bedroom, 'oak-light');
  b.apply(stairOps(L, 'floating', [2.9, 2.3]));
  // upper floor
  const u = addLevelOps(deriveLevels(b.doc), n.upper, false);
  b.apply(u.ops);
  b.walls(
    u.id,
    [
      [-7, -4.5],
      [7, -4.5],
      [7, 4.5],
      [-7, 4.5],
    ],
    true,
    0.3,
    { mat: 'render-white' },
    PAINT,
  );
  const up = (pts: Vec2[], left: Finish = PAINT, right: Finish = PAINT) => b.walls(u.id, pts, false, 0.12, left, right);
  up([
    [0, -4.5],
    [0, 0],
    [0, 4.5],
  ]);
  up([
    [0, 0],
    [4, 0],
    [7, 0],
  ]);
  up([
    [4, -4.5],
    [4, 0],
    [4, 4.5],
  ]);
  b.opening(u.id, [-3.5, 4.5], 'full-window', { width: 3.6 });
  b.opening(u.id, [-3.5, -4.5], 'window', { width: 2 });
  b.opening(u.id, [-7, 0], 'window');
  b.opening(u.id, [5.5, -4.5], 'window', { width: 0.8, height: 0.8, sill: 1.4 });
  b.opening(u.id, [5.5, 4.5], 'french-door');
  b.opening(u.id, [0, -2.2], 'door', { flip: true });
  b.opening(u.id, [4, -2.2], 'door', { flip: true });
  b.opening(u.id, [4, 2.2], 'door', { flip: true });
  b.room(u.id, [-3.5, 0], 'bedroom', n.rooms.bedroom, 'oak-natural');
  b.room(u.id, [2, 2.25], 'hall', n.rooms.hall, 'oak-natural');
  b.room(u.id, [2, -2.25], 'kids', n.rooms.kids, 'oak-light');
  b.room(u.id, [5.5, -2.25], 'bathroom', n.rooms.bathroom, 'zellige-blush');
  b.room(u.id, [5.5, 2.25], 'office', n.rooms.office, 'oak-light');
  b.area(u.id, 'balcony', [4.2, 4.65], [6.85, 6.2]);
  b.apply(roofOps(u.id, 'flat'));
  // garden
  b.area(L, 'terrace', [-7.3, 4.7], [1, 8]);
  b.area(L, 'pool', [-6.5, 9.5], [3.5, 13]);
  b.area(L, 'deck', [-9.5, 9.5], [-6.8, 13], 'deck-wood');
  b.area(L, 'driveway', [8, -3], [11.5, 14]);
  b.area(L, 'path', [1.4, 4.7], [2.6, 14]);
  b.furnish(L, ['living']);
  b.furnish(u.id);
  // Living room arranged by hand: a curved sofa facing the glass wall and the pool.
  b.item(L, 'sofa-curved', [-3.5, 1.3], 0);
  b.item(L, 'rug-round', [-3.5, 2.7], 0);
  b.item(L, 'coffee-table-round', [-3.5, 2.6], 0);
  b.item(L, 'lounge-chair', [-5.5, 2.9], Math.PI / 2 - 0.4);
  b.item(L, 'lounge-chair', [-1.5, 2.9], -Math.PI / 2 + 0.4);
  b.item(L, 'lamp-arc', [-4.4, 0.5], 0);
  b.item(L, 'monstera', [-6.3, 0.6], 0);
  b.item(L, 'monstera', [-0.7, 4.0], 1);
  b.item(L, 'pet-cat', [-2.6, 3.4], -0.5);
  b.item(L, 'outdoor-sofa', [-4.5, 6], 0);
  b.item(L, 'outdoor-dining', [-1, 6.3], 0);
  b.item(L, 'bbq', [0.4, 7.4], Math.PI);
  for (const x of [-5, -3.5, -2]) b.item(L, 'sun-lounger', [x, 14.6], Math.PI);
  b.item(L, 'parasol', [-8.2, 11.2]);
  b.item(L, 'palm', [5, 11]);
  b.item(L, 'palm', [-12, 12]);
  b.item(L, 'tree', [-13, -9]);
  b.item(L, 'tree', [13, -10]);
  b.item(L, 'car', [9.75, 6]);
  b.item(L, 'lamp-post', [3, 13.5]);
  b.item(L, 'fairy-lights', [-1.5, 4.8], 0);
  b.item(L, 'pet-dog', [-2.7, 5.3], 0.5);
}
