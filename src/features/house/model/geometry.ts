import type { Finish, HouseDoc, Opening, Vec2, Wall } from './types';

export const EPS = 1e-6;
const NODE_SNAP = 0.01; // 1 cm: endpoints closer than this are the same node

// ───────────────────────────────── vector helpers
export const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Vec2, s: number): Vec2 => [a[0] * s, a[1] * s];
export const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
export const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];
export const len = (a: Vec2) => Math.hypot(a[0], a[1]);
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const norm = (a: Vec2): Vec2 => {
  const l = len(a);
  return l < EPS ? [0, 0] : [a[0] / l, a[1] / l];
};
/** Rotate +90° (from +x towards +z). */
export const rotPos = (d: Vec2): Vec2 => [-d[1], d[0]];
/** Rotate −90°. */
export const rotNeg = (d: Vec2): Vec2 => [d[1], -d[0]];
export const lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const round = (v: number, step: number) => Math.round(v / step) * step;
export const nodeKey = (p: Vec2) => `${Math.round(p[0] / NODE_SNAP)}:${Math.round(p[1] / NODE_SNAP)}`;

export function wallLength(w: Pick<Wall, 'a' | 'b'>) {
  return dist(w.a, w.b);
}
export function wallDir(w: Pick<Wall, 'a' | 'b'>): Vec2 {
  return norm(sub(w.b, w.a));
}
/** Normal of the wall's left side (walking a → b). */
export function wallLeft(w: Pick<Wall, 'a' | 'b'>): Vec2 {
  return rotNeg(wallDir(w));
}

/** Intersection of lines p + t·r and q + u·s. */
function lineIntersect(p: Vec2, r: Vec2, q: Vec2, s: Vec2): Vec2 | null {
  const rxs = cross(r, s);
  if (Math.abs(rxs) < 1e-9) return null;
  const t = cross(sub(q, p), s) / rxs;
  return add(p, scale(r, t));
}

export function segmentIntersection(a: Vec2, b: Vec2, c: Vec2, d: Vec2): { p: Vec2; t: number; u: number } | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const rxs = cross(r, s);
  if (Math.abs(rxs) < 1e-12) return null;
  const t = cross(sub(c, a), s) / rxs;
  const u = cross(sub(c, a), r) / rxs;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { p: add(a, scale(r, t)), t, u };
}

export function projectOnSegment(p: Vec2, a: Vec2, b: Vec2) {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  const point = add(a, scale(ab, t));
  return { t, point, dist: dist(p, point) };
}

// ───────────────────────────────── polygons
export function signedArea(poly: readonly Vec2[]) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    s += x1 * z2 - x2 * z1;
  }
  return s / 2;
}
export const polygonArea = (poly: readonly Vec2[]) => Math.abs(signedArea(poly));

export function pointInPolygon(p: Vec2, poly: readonly Vec2[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}

export function centroid(poly: readonly Vec2[]): Vec2 {
  const a = signedArea(poly);
  if (Math.abs(a) < EPS) {
    const s = poly.reduce<Vec2>((acc, p) => add(acc, p), [0, 0]);
    return scale(s, 1 / Math.max(poly.length, 1));
  }
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    const f = x1 * z2 - x2 * z1;
    cx += (x1 + x2) * f;
    cz += (z1 + z2) * f;
  }
  return [cx / (6 * a), cz / (6 * a)];
}

/** A point guaranteed to be inside the polygon (for labels and tags). */
export function labelPoint(poly: readonly Vec2[]): Vec2 {
  const c = centroid(poly);
  if (pointInPolygon(c, poly)) return c;
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    if ((z1 <= c[1] && z2 > c[1]) || (z2 <= c[1] && z1 > c[1])) xs.push(x1 + ((c[1] - z1) / (z2 - z1)) * (x2 - x1));
  }
  xs.sort((a, b) => a - b);
  let best: Vec2 = c;
  let width = -1;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1] - xs[i] > width) {
      width = xs[i + 1] - xs[i];
      best = [(xs[i] + xs[i + 1]) / 2, c[1]];
    }
  }
  return best;
}

export function bounds(points: readonly Vec2[]) {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of points) {
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, minZ, maxX, maxZ, w: maxX - minX, d: maxZ - minZ };
}

// ───────────────────────────────── wall joints
export type WallEnd = 'a' | 'b';

/**
 * Corner points of each wall footprint, with proper miters where walls meet.
 * L = left side, R = right side (walking a → b).
 */
export type WallFootprint = { La: Vec2; Ra: Vec2; Lb: Vec2; Rb: Vec2 };

export type JointCap = { poly: Vec2[]; height: number; level: string };

export function wallsOnLevel(doc: HouseDoc, level: string): [string, Wall][] {
  const out: [string, Wall][] = [];
  for (const [id, e] of Object.entries(doc)) if (e.type === 'wall' && e.level === level) out.push([id, e]);
  return out;
}

export function computeFootprints(walls: readonly [string, Wall][]) {
  const nodes = new Map<string, { id: string; end: WallEnd; away: Vec2; t: number; p: Vec2 }[]>();
  for (const [id, w] of walls) {
    if (wallLength(w) < EPS) continue;
    const d = wallDir(w);
    for (const end of ['a', 'b'] as const) {
      const p = w[end];
      const key = nodeKey(p);
      const list = nodes.get(key) ?? [];
      list.push({ id, end, away: end === 'a' ? d : scale(d, -1), t: w.thickness, p });
      nodes.set(key, list);
    }
  }

  const footprints = new Map<string, WallFootprint>();
  const byId = new Map(walls);
  for (const [id, w] of walls) {
    const l = wallLeft(w);
    const h = w.thickness / 2;
    footprints.set(id, { La: add(w.a, scale(l, h)), Ra: add(w.a, scale(l, -h)), Lb: add(w.b, scale(l, h)), Rb: add(w.b, scale(l, -h)) });
  }

  const caps: JointCap[] = [];
  for (const list of nodes.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((x, y) => Math.atan2(x.away[1], x.away[0]) - Math.atan2(y.away[1], y.away[0]));
    const node = sorted[0].p;
    const corners: Vec2[] = [];
    for (let i = 0; i < sorted.length; i++) {
      const wi = sorted[i];
      const wj = sorted[(i + 1) % sorted.length];
      const pi = add(node, scale(rotPos(wi.away), wi.t / 2));
      const pj = add(node, scale(rotNeg(wj.away), wj.t / 2));
      let corner = lineIntersect(pi, wi.away, pj, wj.away);
      const maxMiter = Math.max(wi.t, wj.t) * 3;
      if (!corner || dist(corner, node) > maxMiter) corner = null;
      const ci = corner ?? pi;
      const cj = corner ?? pj;
      // rotPos(away) side of wi: at end a that is R, at end b that is L.
      const fi = footprints.get(wi.id)!;
      if (wi.end === 'a') fi.Ra = ci;
      else fi.Lb = ci;
      const fj = footprints.get(wj.id)!;
      if (wj.end === 'a') fj.La = cj;
      else fj.Rb = cj;
      corners.push(ci);
      if (!corner) corners.push(cj);
    }
    if (sorted.length >= 3) {
      const height = Math.max(...sorted.map((s) => byId.get(s.id)!.height));
      caps.push({ poly: corners, height, level: byId.get(sorted[0].id)!.level });
    }
  }
  return { footprints, caps };
}

// ───────────────────────────────── wall pieces (3D)
export type WallPiece = {
  /** Footprint quad: [L0, R0, R1, L1]. */
  quad: [Vec2, Vec2, Vec2, Vec2];
  y0: number;
  y1: number;
  t0: number;
  t1: number;
  /** Faces to close at each end (wall ends and opening jambs). */
  capStart: boolean;
  capEnd: boolean;
};

export const OPENING_MARGIN = 0.05;

export function openingSpan(wall: Wall, o: Pick<Opening, 'offset' | 'width'>) {
  const L = wallLength(wall);
  const half = Math.min(o.width, Math.max(L - 2 * OPENING_MARGIN, 0.1)) / 2;
  const c = Math.max(half + OPENING_MARGIN, Math.min(L - half - OPENING_MARGIN, o.offset));
  return { start: c - half, end: c + half, center: c };
}

/** Clamp an opening so it fits on its wall and does not overlap the others. */
export function fitOpening(wall: Wall, o: Opening, others: readonly Opening[]): Opening | null {
  const L = wallLength(wall);
  const width = Math.min(o.width, L - 2 * OPENING_MARGIN);
  if (width < 0.3) return null;
  const height = Math.min(o.height, wall.height - 0.05);
  const sill = Math.max(0, Math.min(o.sill, wall.height - height - 0.02));
  let offset = Math.max(width / 2 + OPENING_MARGIN, Math.min(L - width / 2 - OPENING_MARGIN, o.offset));
  for (const other of others) {
    const s = openingSpan(wall, other);
    const lo = offset - width / 2;
    const hi = offset + width / 2;
    if (hi > s.start - OPENING_MARGIN && lo < s.end + OPENING_MARGIN) return null;
  }
  return { ...o, width, height, sill, offset };
}

export function wallPieces(wall: Wall, fp: WallFootprint, openings: readonly Opening[]): WallPiece[] {
  const L = wallLength(wall);
  if (L < EPS) return [];
  const d = wallDir(wall);
  const l = wallLeft(wall);
  const h = wall.thickness / 2;
  const at = (t: number): [Vec2, Vec2] => {
    if (t <= EPS) return [fp.La, fp.Ra];
    if (t >= L - EPS) return [fp.Lb, fp.Rb];
    const c = add(wall.a, scale(d, t));
    return [add(c, scale(l, h)), add(c, scale(l, -h))];
  };
  const spans = openings.map((o) => ({ o, ...openingSpan(wall, o) })).sort((x, y) => x.start - y.start);

  const pieces: WallPiece[] = [];
  const push = (t0: number, t1: number, y0: number, y1: number, capStart: boolean, capEnd: boolean) => {
    if (t1 - t0 < 1e-4 || y1 - y0 < 1e-4) return;
    const [L0, R0] = at(t0);
    const [L1, R1] = at(t1);
    pieces.push({ quad: [L0, R0, R1, L1], y0, y1, t0, t1, capStart, capEnd });
  };

  let cursor = 0;
  for (const s of spans) {
    push(cursor, s.start, 0, wall.height, true, true);
    const top = Math.min(wall.height, s.o.sill + s.o.height);
    push(s.start, s.end, 0, s.o.sill, false, false);
    push(s.start, s.end, top, wall.height, false, false);
    cursor = s.end;
  }
  push(cursor, L, 0, wall.height, true, true);
  return pieces;
}

// ───────────────────────────────── room detection
export type DetectedRoom = { key: string; poly: Vec2[]; area: number; label: Vec2 };

/**
 * Finds enclosed rooms from the wall centre-lines of one level: walls are
 * split at every crossing and T-junction, then the faces of the resulting
 * planar graph are traced. Interior faces have positive signed area.
 */
export function detectRooms(walls: readonly Wall[]): DetectedRoom[] {
  const segs = walls.filter((w) => wallLength(w) > 0.05).map((w) => [w.a, w.b] as [Vec2, Vec2]);
  const cuts: number[][] = segs.map(() => [0, 1]);
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const [a, b] = segs[i];
      const [c, d] = segs[j];
      const x = segmentIntersection(a, b, c, d);
      if (x) {
        cuts[i].push(x.t);
        cuts[j].push(x.u);
        continue;
      }
      // T-junctions within tolerance
      for (const [p, k, s] of [
        [c, i, segs[i]],
        [d, i, segs[i]],
        [a, j, segs[j]],
        [b, j, segs[j]],
      ] as const) {
        const pr = projectOnSegment(p, s[0], s[1]);
        if (pr.dist < NODE_SNAP * 2 && pr.t > 0 && pr.t < 1) cuts[k].push(pr.t);
      }
    }
  }

  const vertices = new Map<string, Vec2>();
  const adjacency = new Map<string, Set<string>>();
  const link = (p: Vec2, q: Vec2) => {
    const kp = nodeKey(p);
    const kq = nodeKey(q);
    if (kp === kq) return;
    if (!vertices.has(kp)) vertices.set(kp, [round(p[0], NODE_SNAP), round(p[1], NODE_SNAP)]);
    if (!vertices.has(kq)) vertices.set(kq, [round(q[0], NODE_SNAP), round(q[1], NODE_SNAP)]);
    if (!adjacency.has(kp)) adjacency.set(kp, new Set());
    if (!adjacency.has(kq)) adjacency.set(kq, new Set());
    adjacency.get(kp)!.add(kq);
    adjacency.get(kq)!.add(kp);
  };
  segs.forEach(([a, b], i) => {
    const ts = [...new Set(cuts[i].map((t) => Math.round(t * 1e6) / 1e6))].sort((x, y) => x - y);
    for (let k = 0; k + 1 < ts.length; k++) link(lerp2(a, b, ts[k]), lerp2(a, b, ts[k + 1]));
  });

  const angle = (from: string, to: string) => {
    const p = vertices.get(from)!;
    const q = vertices.get(to)!;
    return Math.atan2(q[1] - p[1], q[0] - p[0]);
  };
  const sortedOut = new Map<string, string[]>();
  for (const [k, set] of adjacency) {
    sortedOut.set(
      k,
      [...set].sort((x, y) => angle(k, x) - angle(k, y)),
    );
  }

  const visited = new Set<string>();
  const rooms: DetectedRoom[] = [];
  for (const [u, outs] of sortedOut) {
    for (const v of outs) {
      const startKey = `${u}>${v}`;
      if (visited.has(startKey)) continue;
      const face: string[] = [];
      let a = u;
      let b = v;
      let guard = 0;
      while (guard++ < 10000) {
        const key = `${a}>${b}`;
        if (visited.has(key)) break;
        visited.add(key);
        face.push(a);
        const around = sortedOut.get(b)!;
        const idx = around.indexOf(a);
        const next = around[(idx - 1 + around.length) % around.length];
        a = b;
        b = next;
      }
      if (face.length < 3) continue;
      const poly = face.map((k) => vertices.get(k)!);
      const area = signedArea(poly);
      if (area > 0.25) {
        const cleaned = simplifyCollinear(poly);
        rooms.push({ key: [...face].sort().join('|'), poly: cleaned, area, label: labelPoint(cleaned) });
      }
    }
  }
  return rooms;
}

function simplifyCollinear(poly: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const prev = poly[(i - 1 + poly.length) % poly.length];
    const cur = poly[i];
    const next = poly[(i + 1) % poly.length];
    if (Math.abs(cross(sub(cur, prev), sub(next, cur))) > 1e-6) out.push(cur);
  }
  return out.length >= 3 ? out : poly;
}

// ───────────────────────────────── snapping
export type SnapResult = { p: Vec2; kind: 'node' | 'wall' | 'grid' | 'angle' | 'free'; wallId?: string };

export function snapPoint(p: Vec2, walls: readonly [string, Wall][], opts: { grid: number; radius: number; anchor?: Vec2 | null; angleStepDeg?: number }): SnapResult {
  let best: SnapResult | null = null;
  let bestD = opts.radius;
  for (const [, w] of walls) {
    for (const q of [w.a, w.b]) {
      const d = dist(p, q);
      if (d < bestD) {
        bestD = d;
        best = { p: [q[0], q[1]], kind: 'node' };
      }
    }
  }
  if (best) return best;
  if (opts.anchor && opts.angleStepDeg) {
    const v = sub(p, opts.anchor);
    const r = len(v);
    if (r > EPS) {
      const step = (opts.angleStepDeg * Math.PI) / 180;
      const a = Math.atan2(v[1], v[0]);
      const snapped = Math.round(a / step) * step;
      if (Math.abs(snapped - a) < (4 * Math.PI) / 180) {
        const rr = opts.grid > 0 ? Math.max(opts.grid, round(r, opts.grid)) : r;
        return { p: add(opts.anchor, [Math.cos(snapped) * rr, Math.sin(snapped) * rr]), kind: 'angle' };
      }
    }
  }
  for (const [id, w] of walls) {
    const pr = projectOnSegment(p, w.a, w.b);
    if (pr.dist < bestD * 0.7) {
      bestD = pr.dist;
      best = { p: pr.point, kind: 'wall', wallId: id };
    }
  }
  if (best) return best;
  if (opts.grid > 0) return { p: [round(p[0], opts.grid), round(p[1], opts.grid)], kind: 'grid' };
  return { p, kind: 'free' };
}

export function nearestWall(p: Vec2, walls: readonly [string, Wall][], maxDist = Infinity) {
  let best: { id: string; wall: Wall; t: number; offset: number; dist: number; point: Vec2 } | null = null;
  for (const [id, w] of walls) {
    const pr = projectOnSegment(p, w.a, w.b);
    if (pr.dist < maxDist && (!best || pr.dist < best.dist)) {
      best = { id, wall: w, t: pr.t, offset: pr.t * wallLength(w), dist: pr.dist, point: pr.point };
    }
  }
  return best;
}

/** Rectangle room: 4 corner points, clockwise from top-left. */
export function rectCorners(a: Vec2, b: Vec2): Vec2[] {
  const minX = Math.min(a[0], b[0]);
  const maxX = Math.max(a[0], b[0]);
  const minZ = Math.min(a[1], b[1]);
  const maxZ = Math.max(a[1], b[1]);
  return [
    [minX, minZ],
    [maxX, minZ],
    [maxX, maxZ],
    [minX, maxZ],
  ];
}

export const DEFAULT_WALL_FINISH: Finish = { mat: 'paint-warm-white' };

/**
 * The walls of the main building: the connected group (shared corners or T-junctions)
 * with the largest footprint. Detached sheds, garden walls or a pool house never
 * stretch the main roof over the garden.
 */
export function mainBuilding<W extends Wall>(walls: readonly W[]): W[] {
  const n = walls.length;
  if (n < 2) return [...walls];
  const parent = walls.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const touches = (w: Wall, p: Vec2) => projectOnSegment(p, w.a, w.b).dist <= w.thickness / 2 + 0.03;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const a = walls[i];
      const b = walls[j];
      if (touches(a, b.a) || touches(a, b.b) || touches(b, a.a) || touches(b, a.b)) parent[find(i)] = find(j);
    }
  const groups = new Map<number, W[]>();
  walls.forEach((w, i) => {
    const r = find(i);
    const g = groups.get(r) ?? [];
    g.push(w);
    groups.set(r, g);
  });
  let best: W[] = [];
  let bestArea = -1;
  for (const g of groups.values()) {
    const b = bounds(g.flatMap((w) => [w.a, w.b]));
    const area = b.w * b.d;
    if (area > bestArea) {
      bestArea = area;
      best = g;
    }
  }
  return best;
}
