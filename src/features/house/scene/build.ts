/**
 * Turns the house document into three.js geometry. Everything here is pure
 * geometry (no materials, no React) so it can be cached per entity and reused
 * by the 3D view, snapshots and tests.
 *
 * Plan coordinates [x, z] map to world (x, y, z) with y up. All UVs are in
 * metres, so one material's texture has the same scale on every surface.
 */
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferAttribute,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Part } from '../catalog/furniture';
import { add, bounds, cross, len, norm, scale, signedArea, sub, wallDir, wallLeft, wallLength, type WallPiece } from '../model/geometry';
import type { Opening, Roof, Stair, Vec2, Vec3, Wall } from '../model/types';

export type Quality = 'low' | 'medium' | 'high';
const SEG: Record<Quality, number> = { low: 10, medium: 16, high: 24 };

// ───────────────────────────────── primitive parts → merged geometry per slot
function scaleUv(g: BufferGeometry, fn: (u: number, v: number, i: number) => [number, number]) {
  const uv = g.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = fn(uv.getX(i), uv.getY(i), i);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

function partGeometry(p: Part, q: Quality): BufferGeometry {
  const [w, h, d] = p.d;
  const seg = SEG[q];
  let g: BufferGeometry;
  switch (p.s) {
    case 'box': {
      g = new BoxGeometry(w, h, d);
      // faces: +x, -x, +y, -y, +z, -z (4 vertices each)
      const dims: [number, number][] = [
        [d, h],
        [d, h],
        [w, d],
        [w, d],
        [w, h],
        [w, h],
      ];
      scaleUv(g, (u, v, i) => {
        const f = dims[Math.floor(i / 4)];
        return [u * f[0], v * f[1]];
      });
      break;
    }
    case 'rbox': {
      const rad = Math.max(0.002, p.rad ?? 0.03);
      g = new RoundedBoxGeometry(w, h, d, q === 'low' ? 1 : 2, rad);
      const m = Math.max(w, d);
      scaleUv(g, (u, v) => [u * m, v * h]);
      break;
    }
    case 'cyl': {
      const top = p.top ?? 1;
      g = new CylinderGeometry((w / 2) * top, w / 2, h, seg, 1, false);
      if (Math.abs(d - w) > 1e-6) g.scale(1, 1, d / w);
      const c = Math.PI * Math.max(w, d);
      scaleUv(g, (u, v) => [u * c, v * h]);
      break;
    }
    case 'sphere': {
      g = new SphereGeometry(0.5, seg, Math.max(6, Math.round(seg * 0.6)));
      g.scale(w, h, d);
      const c = Math.PI * Math.max(w, h, d);
      scaleUv(g, (u, v) => [u * c, v * c * 0.5]);
      break;
    }
    case 'torus': {
      const tube = Math.max(0.002, h / 2);
      g = new TorusGeometry(Math.max(tube * 1.01, w / 2 - tube), tube, Math.max(6, seg / 2), seg + 8);
      if (Math.abs(d - w) > 1e-6) g.scale(1, d / w, 1);
      const c = Math.PI * w;
      scaleUv(g, (u, v) => [u * c, v * Math.PI * h]);
      break;
    }
  }
  const m = new Matrix4().compose(new Vector3(...p.p), new Quaternion().setFromEuler(new Euler(...(p.r ?? [0, 0, 0]))), new Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

/** Merges parts into one geometry per material slot (few draw calls per item). */
export function partsGeometry(parts: readonly Part[], q: Quality): Map<string, BufferGeometry> {
  const bySlot = new Map<string, BufferGeometry[]>();
  for (const p of parts) {
    const g = partGeometry(p, q);
    const list = bySlot.get(p.slot) ?? [];
    list.push(g);
    bySlot.set(p.slot, list);
  }
  const out = new Map<string, BufferGeometry>();
  for (const [slot, raw] of bySlot) {
    // mergeGeometries needs all-indexed or all-non-indexed input.
    const mixed = raw.length > 1 && raw.some((g) => g.index) && raw.some((g) => !g.index);
    const list = mixed
      ? raw.map((g) => {
          if (!g.index) return g;
          const flat = g.toNonIndexed();
          g.dispose();
          return flat;
        })
      : raw;
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (merged) {
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      out.set(slot, merged);
    }
    if (list.length > 1) for (const g of list) g.dispose();
  }
  return out;
}

// ───────────────────────────────── low-level triangle builder
class Builder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  groups: { start: number; count: number; mat: number }[] = [];
  private groupStart = 0;

  /** Quad a-b-c-d (in order around the face), flipped so it faces `expect`. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, expect: Vec3, uvs: [Vec2, Vec2, Vec2, Vec2]) {
    const n = triNormal(a, b, c);
    if (n[0] * expect[0] + n[1] * expect[1] + n[2] * expect[2] < 0) {
      this.tri(a, c, b, expect, uvs[0], uvs[2], uvs[1]);
      this.tri(a, d, c, expect, uvs[0], uvs[3], uvs[2]);
    } else {
      this.tri(a, b, c, expect, uvs[0], uvs[1], uvs[2]);
      this.tri(a, c, d, expect, uvs[0], uvs[2], uvs[3]);
    }
  }

  tri(a: Vec3, b: Vec3, c: Vec3, expect: Vec3, ua: Vec2, ub: Vec2, uc: Vec2) {
    let n = triNormal(a, b, c);
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-12) return;
    if (n[0] * expect[0] + n[1] * expect[1] + n[2] * expect[2] < 0) {
      [b, c] = [c, b];
      [ub, uc] = [uc, ub];
      n = [-n[0], -n[1], -n[2]];
    }
    n = [n[0] / l, n[1] / l, n[2] / l];
    for (const [p, u] of [
      [a, ua],
      [b, ub],
      [c, uc],
    ] as const) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(n[0], n[1], n[2]);
      this.uv.push(u[0], u[1]);
    }
  }

  /** Flat polygon (any winding) at height y facing up or down. */
  polygon(poly: readonly Vec2[], y: number, up: boolean) {
    const tris = triangulate(poly);
    const e: Vec3 = up ? [0, 1, 0] : [0, -1, 0];
    for (const [i, j, k] of tris) {
      const a = poly[i];
      const b = poly[j];
      const c = poly[k];
      this.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], e, [a[0], -a[1]], [b[0], -b[1]], [c[0], -c[1]]);
    }
  }

  /** Vertical sides of a prism over `poly` between y0 and y1, facing outwards. */
  sides(poly: readonly Vec2[], y0: number, y1: number, outward = true) {
    const ccw = signedArea(poly) > 0;
    let run = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const d = sub(b, a);
      const l = len(d);
      if (l < 1e-6) continue;
      // Outward normal of edge a→b in plan space.
      const nrm = norm(ccw ? [d[1], -d[0]] : [-d[1], d[0]]);
      const o = outward ? nrm : scale(nrm, -1);
      this.quad(
        [a[0], y0, a[1]],
        [b[0], y0, b[1]],
        [b[0], y1, b[1]],
        [a[0], y1, a[1]],
        [o[0], 0, o[1]],
        [
          [run, y0],
          [run + l, y0],
          [run + l, y1],
          [run, y1],
        ],
      );
      run += l;
    }
  }

  endGroup(mat: number) {
    const count = this.pos.length / 3 - this.groupStart;
    if (count > 0) this.groups.push({ start: this.groupStart, count, mat });
    this.groupStart = this.pos.length / 3;
  }

  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    for (const gr of this.groups) g.addGroup(gr.start, gr.count, gr.mat);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

function triNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

/** Ear-clipping triangulation for simple polygons. Returns index triples. */
export function triangulate(poly: readonly Vec2[]): [number, number, number][] {
  const n = poly.length;
  if (n < 3) return [];
  const idx = Array.from({ length: n }, (_, i) => i);
  if (signedArea(poly) < 0) idx.reverse();
  const out: [number, number, number][] = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i - 1 + idx.length) % idx.length];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % idx.length];
      const a = poly[i0];
      const b = poly[i1];
      const c = poly[i2];
      if (cross(sub(b, a), sub(c, b)) <= 1e-12) continue; // reflex
      let inside = false;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        if (inTri(poly[j], a, b, c)) {
          inside = true;
          break;
        }
      }
      if (inside) continue;
      out.push([i0, i1, i2]);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}

function inTri(p: Vec2, a: Vec2, b: Vec2, c: Vec2) {
  const d1 = cross(sub(b, a), sub(p, a));
  const d2 = cross(sub(c, b), sub(p, b));
  const d3 = cross(sub(a, c), sub(p, c));
  return d1 >= -1e-12 && d2 >= -1e-12 && d3 >= -1e-12;
}

/** Offsets a simple polygon; positive d grows it. */
export function offsetPolygon(poly: readonly Vec2[], d: number): Vec2[] {
  const ccw = signedArea(poly) > 0;
  const n = poly.length;
  const lines: { p: Vec2; dir: Vec2 }[] = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const dir = norm(sub(b, a));
    const out: Vec2 = ccw ? [dir[1], -dir[0]] : [-dir[1], dir[0]];
    lines.push({ p: add(a, scale(out, d)), dir });
  }
  const res: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const l0 = lines[(i - 1 + n) % n];
    const l1 = lines[i];
    const den = cross(l0.dir, l1.dir);
    if (Math.abs(den) < 1e-9) res.push(l1.p);
    else {
      const t = cross(sub(l1.p, l0.p), l1.dir) / den;
      res.push(add(l0.p, scale(l0.dir, t)));
    }
  }
  return res;
}

// ───────────────────────────────── walls
/**
 * One wall as a single geometry with three material groups:
 * 0 = left face, 1 = right face, 2 = tops, ends and opening reveals.
 * `maxY` trims the wall for cut-away views.
 */
export function wallGeometry(wall: Wall, pieces: readonly WallPiece[], maxY = Infinity) {
  const l = wallLeft(wall);
  const d = wallDir(wall);
  const left = new Builder();
  const right = new Builder();
  const other = new Builder();
  for (const pc of pieces) {
    const y0 = pc.y0;
    const y1 = Math.min(pc.y1, maxY);
    if (y1 - y0 < 1e-4) continue;
    const [L0, R0, R1, L1] = pc.quad;
    const P = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
    left.quad(
      P(L0, y0),
      P(L1, y0),
      P(L1, y1),
      P(L0, y1),
      [l[0], 0, l[1]],
      [
        [pc.t0, y0],
        [pc.t1, y0],
        [pc.t1, y1],
        [pc.t0, y1],
      ],
    );
    right.quad(
      P(R0, y0),
      P(R1, y0),
      P(R1, y1),
      P(R0, y1),
      [-l[0], 0, -l[1]],
      [
        [-pc.t0, y0],
        [-pc.t1, y0],
        [-pc.t1, y1],
        [-pc.t0, y1],
      ],
    );
    const quad = [L0, R0, R1, L1];
    other.polygon(quad, y1, true);
    if (y0 > 1e-3) other.polygon(quad, y0, false);
    const t = wall.thickness;
    other.quad(
      P(L0, y0),
      P(R0, y0),
      P(R0, y1),
      P(L0, y1),
      [-d[0], 0, -d[1]],
      [
        [0, y0],
        [t, y0],
        [t, y1],
        [0, y1],
      ],
    );
    other.quad(
      P(R1, y0),
      P(L1, y0),
      P(L1, y1),
      P(R1, y1),
      [d[0], 0, d[1]],
      [
        [0, y0],
        [t, y0],
        [t, y1],
        [0, y1],
      ],
    );
  }
  const b = new Builder();
  for (const [src, mat] of [
    [left, 0],
    [right, 1],
    [other, 2],
  ] as const) {
    b.pos.push(...src.pos);
    b.nor.push(...src.nor);
    b.uv.push(...src.uv);
    b.endGroup(mat);
  }
  return b.geometry();
}

/** Prism over a polygon (joint caps, slabs, foundations, raised beds). */
export function prismGeometry(poly: readonly Vec2[], y0: number, y1: number, bottom = true) {
  const b = new Builder();
  b.polygon(poly, y1, true);
  if (bottom) b.polygon(poly, y0, false);
  b.sides(poly, y0, y1);
  b.endGroup(0);
  return b.geometry();
}

/** Flat floor surface facing up. */
export function floorGeometry(poly: readonly Vec2[], y = 0) {
  const b = new Builder();
  b.polygon(poly, y, true);
  b.endGroup(0);
  return b.geometry();
}

/** Ceiling surface facing down. */
export function ceilingGeometry(poly: readonly Vec2[], y: number) {
  const b = new Builder();
  b.polygon(poly, y, false);
  b.endGroup(0);
  return b.geometry();
}

/** Ground with holes (pools cut through the lawn). */
export function groundGeometry(size: Vec2, holes: readonly Vec2[][]) {
  const [w, d] = size;
  const s = new Shape();
  s.moveTo(-w / 2, d / 2);
  s.lineTo(w / 2, d / 2);
  s.lineTo(w / 2, -d / 2);
  s.lineTo(-w / 2, -d / 2);
  s.closePath();
  for (const h of holes) {
    const path = new Shape();
    h.forEach((p, i) => (i ? path.lineTo(p[0], -p[1]) : path.moveTo(p[0], -p[1])));
    path.closePath();
    s.holes.push(path);
  }
  const g = new ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  return g;
}

// ───────────────────────────────── pools
/** Pool basin (walls + floor, group 0), water (group 1) and coping ring (group 2). */
export function poolGeometry(poly: readonly Vec2[], depth: number) {
  const basin = new Builder();
  basin.sides(poly, -depth, 0, false);
  basin.polygon(poly, -depth, true);
  const water = new Builder();
  water.polygon(poly, -0.12, true);
  const coping = new Builder();
  const outer = offsetPolygon(poly, 0.3);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const A = outer[i];
    const B = outer[(i + 1) % poly.length];
    coping.quad(
      [a[0], 0.04, a[1]],
      [b[0], 0.04, b[1]],
      [B[0], 0.04, B[1]],
      [A[0], 0.04, A[1]],
      [0, 1, 0],
      [
        [a[0], -a[1]],
        [b[0], -b[1]],
        [B[0], -B[1]],
        [A[0], -A[1]],
      ],
    );
  }
  coping.sides(outer, -0.02, 0.04);
  const b = new Builder();
  for (const [src, mat] of [
    [basin, 0],
    [water, 1],
    [coping, 2],
  ] as const) {
    b.pos.push(...src.pos);
    b.nor.push(...src.nor);
    b.uv.push(...src.uv);
    b.endGroup(mat);
  }
  return b.geometry();
}

// ───────────────────────────────── roofs
/**
 * Roof shell (group 0 = roof finish) plus gable / shed end walls (group 1).
 * Non-rectangular footprints use their bounding box for pitched kinds.
 */
export function roofGeometry(roof: Roof, footprint: readonly Vec2[], baseY: number) {
  const poly = roof.poly && roof.poly.length >= 3 ? roof.poly : footprint;
  const shell = new Builder();
  const ends = new Builder();
  const pitch = (Math.max(5, Math.min(60, roof.pitch)) * Math.PI) / 180;
  const ov = roof.overhang;
  if (roof.kind === 'flat') {
    const p = offsetPolygon(poly, ov);
    shell.polygon(p, baseY + 0.22, true);
    shell.polygon(p, baseY, false);
    shell.sides(p, baseY, baseY + 0.22);
    // Low parapet makes flat roofs read as architecture, not a lid.
    const inner = offsetPolygon(p, -0.12);
    ends.sides(p, baseY + 0.22, baseY + 0.55);
    ends.sides(inner, baseY + 0.22, baseY + 0.55, false);
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      const A = inner[i];
      const B = inner[(i + 1) % p.length];
      ends.quad(
        [a[0], baseY + 0.55, a[1]],
        [b[0], baseY + 0.55, b[1]],
        [B[0], baseY + 0.55, B[1]],
        [A[0], baseY + 0.55, A[1]],
        [0, 1, 0],
        [
          [0, 0],
          [1, 0],
          [1, 0.1],
          [0, 0.1],
        ],
      );
    }
  } else {
    const bb = bounds(poly);
    const x0 = bb.minX - ov;
    const x1 = bb.maxX + ov;
    const z0 = bb.minZ - ov;
    const z1 = bb.maxZ + ov;
    const W = x1 - x0;
    const D = z1 - z0;
    const alongX = W >= D;
    // Work in a frame where the ridge runs along "u".
    const U = alongX ? W : D;
    const V = alongX ? D : W;
    const P = (u: number, y: number, v: number): Vec3 => (alongX ? [x0 + u, y, z0 + v] : [x0 + v, y, z0 + u]);
    const slopeUv = (u: number, v: number): Vec2 => [u, v / Math.cos(pitch)];
    if (roof.kind === 'shed') {
      const H = V * Math.tan(pitch);
      const a = P(0, baseY + H, 0);
      const b = P(U, baseY + H, 0);
      const c = P(U, baseY, V);
      const d = P(0, baseY, V);
      shell.quad(a, b, c, d, [0, 1, 0], [slopeUv(0, 0), slopeUv(U, 0), slopeUv(U, V), slopeUv(0, V)]);
      shell.quad(a, b, c, d, [0, -1, 0], [slopeUv(0, 0), slopeUv(U, 0), slopeUv(U, V), slopeUv(0, V)]);
      const e1 = P(0, baseY, 0);
      const e2 = P(U, baseY, 0);
      ends.quad(e1, e2, b, a, alongX ? [0, 0, -1] : [-1, 0, 0], [
        [0, 0],
        [U, 0],
        [U, H],
        [0, H],
      ]);
      ends.tri(e1, a, d, alongX ? [-1, 0, 0] : [0, 0, -1], [0, 0], [0, H], [V, 0]);
      ends.tri(e2, b, c, alongX ? [1, 0, 0] : [0, 0, 1], [0, 0], [0, H], [V, 0]);
    } else {
      const H = (V / 2) * Math.tan(pitch);
      const inset = roof.kind === 'hip' ? Math.min(V / 2, U / 2) : 0;
      const r0 = P(inset, baseY + H, V / 2);
      const r1 = P(U - inset, baseY + H, V / 2);
      const c00 = P(0, baseY, 0);
      const c10 = P(U, baseY, 0);
      const c11 = P(U, baseY, V);
      const c01 = P(0, baseY, V);
      const sl = V / 2 / Math.cos(pitch);
      for (const up of [true, false]) {
        const e: Vec3 = up ? [0, 1, 0] : [0, -1, 0];
        shell.quad(c00, c10, r1, r0, e, [
          [0, 0],
          [U, 0],
          [U - inset, sl],
          [inset, sl],
        ]);
        shell.quad(c01, c11, r1, r0, e, [
          [0, 0],
          [U, 0],
          [U - inset, sl],
          [inset, sl],
        ]);
        if (roof.kind === 'hip') {
          shell.tri(c00, c01, r0, e, [0, 0], [V, 0], [V / 2, sl]);
          shell.tri(c10, c11, r1, e, [0, 0], [V, 0], [V / 2, sl]);
        }
      }
      if (roof.kind === 'gable') {
        const ex: Vec3 = alongX ? [-1, 0, 0] : [0, 0, -1];
        ends.tri(c00, c01, r0, ex, [0, 0], [V, 0], [V / 2, H]);
        ends.tri(c10, c11, r1, [-ex[0], 0, -ex[2]], [0, 0], [V, 0], [V / 2, H]);
      }
    }
  }
  const b = new Builder();
  for (const [src, mat] of [
    [shell, 0],
    [ends, 1],
  ] as const) {
    b.pos.push(...src.pos);
    b.nor.push(...src.nor);
    b.uv.push(...src.uv);
    b.endGroup(mat);
  }
  return b.geometry();
}

// ───────────────────────────────── openings (wall-local parts)
/**
 * Frames, leaves and glass of an opening, as parts in the opening's local
 * frame: origin on the wall axis at the opening centre (floor level),
 * x along the wall, z towards the wall's right side.
 */
export function openingParts(o: Opening, thickness: number): Part[] {
  const f = 0.05;
  const t = thickness + 0.02;
  const w = o.width;
  const h = o.height;
  const s = o.sill;
  const parts: Part[] = [];
  const bx = (slot: string, x: number, y: number, z: number, sw: number, sh: number, sd: number, r?: Vec3): Part => ({ s: 'box', slot, p: [x, y + sh / 2, z], d: [sw, sh, sd], r });
  // frame
  parts.push(bx('frame', -w / 2 + f / 2, s, 0, f, h, t), bx('frame', w / 2 - f / 2, s, 0, f, h, t), bx('frame', 0, s + h - f, 0, w, f, t));
  const isDoor = o.kind === 'door' || o.kind === 'double-door' || o.kind === 'sliding-door' || o.kind === 'french-door' || o.kind === 'arch';
  if (!isDoor) parts.push(bx('frame', 0, s - 0.03, 0, w + 0.08, 0.04, t + 0.08));
  const cw = w - 2 * f;
  const ch = h - f - (isDoor ? 0 : f);
  const y0 = isDoor ? s : s + f;
  const leaf = (x: number, lw: number, hinge: -1 | 1, angle: number, glass: boolean) => {
    // Hinge at x + hinge*lw/2; leaf rotates about it towards +z (or -z when flipped).
    const dir = o.flip ? -1 : 1;
    const a = angle * dir * -hinge;
    const hx = x + (hinge * lw) / 2;
    const cx = hx - hinge * (lw / 2) * Math.cos(a);
    const cz = hinge * (lw / 2) * Math.sin(a);
    if (glass) {
      parts.push(bx('frame', cx, y0, cz, lw, 0.08, 0.045, [0, a, 0]));
      parts.push(bx('frame', cx, y0 + ch - 0.08, cz, lw, 0.08, 0.045, [0, a, 0]));
      const ex = Math.cos(a) * (lw / 2 - 0.035);
      const ez = -Math.sin(a) * (lw / 2 - 0.035);
      parts.push(bx('frame', cx - ex, y0, cz - ez, 0.07, ch, 0.045, [0, a, 0]));
      parts.push(bx('frame', cx + ex, y0, cz + ez, 0.07, ch, 0.045, [0, a, 0]));
      parts.push(bx('glass', cx, y0 + 0.08, cz, lw - 0.14, ch - 0.16, 0.012, [0, a, 0]));
    } else {
      parts.push(bx('leaf', cx, y0, cz, lw - 0.006, ch - 0.006, 0.042, [0, a, 0]));
      // panel grooves
      parts.push(bx('frame', cx, y0 + ch * 0.55, cz + 0.022 * Math.cos(a), lw * 0.62, 0.008, 0.004, [0, a, 0]));
    }
    const kx = hx - hinge * (lw - 0.08) * Math.cos(a);
    const kz = hinge * (lw - 0.08) * Math.sin(a);
    parts.push({ s: 'cyl', slot: 'handle', p: [kx, y0 + 1.0, kz], d: [0.022, 0.13, 0.022], r: [Math.PI / 2, a, 0] });
  };
  switch (o.kind) {
    case 'door':
      leaf(0, cw, -1, (25 * Math.PI) / 180, false);
      break;
    case 'double-door':
      leaf(-cw / 4, cw / 2, -1, (20 * Math.PI) / 180, false);
      leaf(cw / 4, cw / 2, 1, (20 * Math.PI) / 180, false);
      break;
    case 'french-door':
      leaf(-cw / 4, cw / 2, -1, (12 * Math.PI) / 180, true);
      leaf(cw / 4, cw / 2, 1, (12 * Math.PI) / 180, true);
      break;
    case 'sliding-door': {
      const pw = cw / 2 + 0.04;
      for (const [x, z] of [
        [-cw / 4 - 0.02, -0.025],
        [cw / 4 + 0.02, 0.025],
      ] as const) {
        parts.push(bx('frame', x, y0, z, pw, 0.06, 0.04), bx('frame', x, y0 + ch - 0.06, z, pw, 0.06, 0.04));
        parts.push(bx('frame', x - pw / 2 + 0.03, y0, z, 0.06, ch, 0.04), bx('frame', x + pw / 2 - 0.03, y0, z, 0.06, ch, 0.04));
        parts.push(bx('glass', x, y0 + 0.06, z, pw - 0.12, ch - 0.12, 0.01));
      }
      break;
    }
    case 'window':
    case 'full-window':
    case 'bay-window': {
      const n = Math.max(1, Math.round(cw / (o.kind === 'full-window' ? 1.1 : 0.9)));
      const pw = cw / n;
      for (let i = 0; i < n; i++) parts.push(bx('glass', -cw / 2 + pw * (i + 0.5), y0, 0, pw - 0.04, ch, 0.012));
      for (let i = 1; i < n; i++) parts.push(bx('frame', -cw / 2 + pw * i, y0, 0, 0.04, ch, 0.06));
      if (o.kind !== 'full-window' && ch > 1.2) parts.push(bx('frame', 0, y0 + ch * 0.72, 0, cw, 0.04, 0.06));
      if (o.kind === 'bay-window') {
        // Cosy window seat on the room side.
        const side = o.flip ? 1 : -1;
        parts.push(bx('frame', 0, 0, side * (t / 2 + 0.25), cw + 0.1, s - 0.02, 0.5));
        parts.push({ s: 'rbox', slot: 'cushion', p: [0, s - 0.02 + 0.05, side * (t / 2 + 0.25)], d: [cw, 0.1, 0.46], rad: 0.04 });
      }
      break;
    }
    case 'arch':
      break;
  }
  return parts;
}

/** World placement of an opening's local frame. */
export function openingTransform(wall: Wall, offset: number) {
  const d = wallDir(wall);
  const c = add(wall.a, scale(d, offset));
  return { position: [c[0], 0, c[1]] as Vec3, rotationY: Math.atan2(-d[1], d[0]) };
}

// ───────────────────────────────── stairs
export function stairParts(st: Stair, rise: number): Part[] {
  const parts: Part[] = [];
  const n = Math.max(3, Math.round(rise / 0.18));
  const sh = rise / n;
  const w = st.width;
  const L = st.length;
  const bx = (slot: string, x: number, y: number, z: number, sw: number, shh: number, sd: number, r?: Vec3): Part => ({ s: 'box', slot, p: [x, y + shh / 2, z], d: [sw, shh, sd], r });
  if (st.kind === 'spiral') {
    const R = w;
    parts.push({ s: 'cyl', slot: 'rail', p: [0, rise / 2, 0], d: [0.12, rise + 0.9, 0.12] });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 1.75;
      parts.push(bx('tread', Math.cos(a) * R * 0.5, sh * i + sh - 0.04, -Math.sin(a) * R * 0.5, R, 0.04, R * 0.42, [0, a, 0]));
    }
    return parts;
  }
  const flights: { x0: number; z0: number; dirX: number; dirZ: number; steps: number; y0: number; width: number }[] = [];
  if (st.kind === 'l-shape') {
    const first = Math.ceil(n / 2);
    const going1 = (L - w) / first;
    flights.push({ x0: 0, z0: L / 2 - going1 / 2, dirX: 0, dirZ: -going1, steps: first, y0: 0, width: w });
    // landing
    parts.push(bx('tread', 0, first * sh - 0.05, -L / 2 + w / 2, w, 0.05, w));
    const second = n - first;
    const going2 = (L - w) / Math.max(1, second);
    flights.push({ x0: w / 2 + going2 / 2, z0: -L / 2 + w / 2, dirX: going2, dirZ: 0, steps: second, y0: first * sh, width: w });
  } else {
    const going = L / n;
    flights.push({ x0: 0, z0: L / 2 - going / 2, dirX: 0, dirZ: -going, steps: n, y0: 0, width: w });
  }
  // Floating stairs: thick treads with nothing under them, as if they came out of the wall.
  const floating = st.kind === 'floating';
  const tread = floating ? 0.08 : 0.045;
  for (const f of flights) {
    const going = Math.hypot(f.dirX, f.dirZ);
    for (let i = 0; i < f.steps; i++) {
      const x = f.x0 + f.dirX * i;
      const z = f.z0 + f.dirZ * i;
      const y = f.y0 + sh * (i + 1);
      const sw = f.dirX ? going + 0.02 : f.width;
      const sd = f.dirX ? f.width : going + 0.02;
      parts.push(bx('tread', x, y - tread, z, sw, tread, sd));
      if (!floating) parts.push(bx('riser', x - (f.dirX ? going / 2 : 0) * Math.sign(f.dirX || 1), y - sh, z + (f.dirZ ? going / 2 : 0), f.dirX ? 0.02 : f.width, sh - 0.045, f.dirX ? f.width : 0.02));
    }
    // handrail along the outer side
    const len3 = going * f.steps;
    const ang = Math.atan2(sh * f.steps, len3);
    const mx = f.x0 + f.dirX * (f.steps - 1) * 0.5 + (f.dirZ ? f.width / 2 - 0.03 : 0);
    const mz = f.z0 + f.dirZ * (f.steps - 1) * 0.5 + (f.dirX ? -f.width / 2 + 0.03 : 0);
    const hyp = Math.hypot(len3, sh * f.steps);
    parts.push(
      f.dirZ
        ? bx('rail', mx, f.y0 + (sh * f.steps) / 2 + 0.88, mz, 0.04, 0.04, hyp, [ang * Math.sign(-f.dirZ) * -1, 0, 0])
        : bx('rail', mx, f.y0 + (sh * f.steps) / 2 + 0.88, mz, hyp, 0.04, 0.04, [0, 0, ang]),
    );
    parts.push(
      f.dirZ ? bx('glass', mx, f.y0 + (sh * f.steps) / 2, mz, 0.012, 0.85, hyp, [ang * Math.sign(-f.dirZ) * -1, 0, 0]) : bx('glass', mx, f.y0 + (sh * f.steps) / 2, mz, hyp, 0.85, 0.012, [0, 0, ang]),
    );
  }
  return parts;
}

/** Bounding footprint of a wall set (used for default roofs and foundations). */
export function footprintBounds(walls: readonly Wall[]): Vec2[] {
  const pts: Vec2[] = [];
  for (const w of walls) {
    const l = wallLeft(w);
    const h = w.thickness / 2;
    pts.push(add(w.a, scale(l, h)), add(w.a, scale(l, -h)), add(w.b, scale(l, h)), add(w.b, scale(l, -h)));
  }
  if (!pts.length) return [];
  const b = bounds(pts);
  return [
    [b.minX, b.minZ],
    [b.maxX, b.minZ],
    [b.maxX, b.maxZ],
    [b.minX, b.maxZ],
  ];
}

export { wallLength };
