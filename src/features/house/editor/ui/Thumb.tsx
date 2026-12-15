import { memo, useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';
import { catalogItem, partsFor, type Part } from '../../catalog/furniture';
import { hexRgb, materialOf } from '../../catalog/materials';
import type { Vec3 } from '../../model/types';

type Face = { pts: Vec3[]; n: Vec3; color: [number, number, number] };

const VIEW: Vec3 = [1, 0.9, 1.15];
const LIGHT = norm([0.45, 1, 0.75]);

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function rotate(v: Vec3, r: Vec3 | undefined): Vec3 {
  if (!r) return v;
  let [x, y, z] = v;
  // three.js Euler 'XYZ': v' = Rx · Ry · Rz · v
  let c = Math.cos(r[2]);
  let s = Math.sin(r[2]);
  [x, y] = [x * c - y * s, x * s + y * c];
  c = Math.cos(r[1]);
  s = Math.sin(r[1]);
  [x, z] = [x * c + z * s, -x * s + z * c];
  c = Math.cos(r[0]);
  s = Math.sin(r[0]);
  [y, z] = [y * c - z * s, y * s + z * c];
  return [x, y, z];
}

/** Coarse polygon faces of a part (local space, before rotation). */
function partFaces(p: Part): { pts: Vec3[]; n: Vec3 }[] {
  const [w, h, d] = p.d;
  if (p.s === 'box' || p.s === 'rbox') {
    const x = w / 2;
    const y = h / 2;
    const z = d / 2;
    return [
      {
        n: [1, 0, 0],
        pts: [
          [x, -y, -z],
          [x, y, -z],
          [x, y, z],
          [x, -y, z],
        ],
      },
      {
        n: [-1, 0, 0],
        pts: [
          [-x, -y, z],
          [-x, y, z],
          [-x, y, -z],
          [-x, -y, -z],
        ],
      },
      {
        n: [0, 1, 0],
        pts: [
          [-x, y, -z],
          [-x, y, z],
          [x, y, z],
          [x, y, -z],
        ],
      },
      {
        n: [0, -1, 0],
        pts: [
          [-x, -y, -z],
          [x, -y, -z],
          [x, -y, z],
          [-x, -y, z],
        ],
      },
      {
        n: [0, 0, 1],
        pts: [
          [-x, -y, z],
          [x, -y, z],
          [x, y, z],
          [-x, y, z],
        ],
      },
      {
        n: [0, 0, -1],
        pts: [
          [x, -y, -z],
          [-x, -y, -z],
          [-x, y, -z],
          [x, y, -z],
        ],
      },
    ];
  }
  if (p.s === 'sphere') {
    const faces: { pts: Vec3[]; n: Vec3 }[] = [];
    const lat = 4;
    const lon = 8;
    const at = (i: number, j: number): Vec3 => {
      const t = (i / lat) * Math.PI;
      const f = (j / lon) * Math.PI * 2;
      return [(Math.sin(t) * Math.cos(f) * w) / 2, (Math.cos(t) * h) / 2, (Math.sin(t) * Math.sin(f) * d) / 2];
    };
    for (let i = 0; i < lat; i++)
      for (let j = 0; j < lon; j++) {
        const pts = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        const c = pts.reduce<Vec3>((a, q) => [a[0] + q[0] / 4, a[1] + q[1] / 4, a[2] + q[2] / 4], [0, 0, 0]);
        faces.push({ pts, n: norm(c) });
      }
    return faces;
  }
  // cylinder / torus as an 8-sided prism
  const seg = 10;
  const top = p.s === 'cyl' ? (p.top ?? 1) : 1;
  const hh = p.s === 'torus' ? Math.max(h, 0.01) / 2 : h / 2;
  const ring = (y: number, k: number) => Array.from({ length: seg }, (_, i): Vec3 => [((Math.cos((i / seg) * Math.PI * 2) * w) / 2) * k, y, ((Math.sin((i / seg) * Math.PI * 2) * d) / 2) * k]);
  const lo = ring(-hh, 1);
  const hi = ring(hh, top);
  const faces: { pts: Vec3[]; n: Vec3 }[] = [
    { pts: [...hi].reverse(), n: [0, 1, 0] },
    { pts: lo, n: [0, -1, 0] },
  ];
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    const a = ((i + 0.5) / seg) * Math.PI * 2;
    faces.push({ pts: [lo[i], lo[j], hi[j], hi[i]], n: norm([Math.cos(a), 0, Math.sin(a)]) });
  }
  return faces;
}

const project = (v: Vec3): [number, number] => [(v[0] - v[2]) * 0.866, -v[1] + (v[0] + v[2]) * 0.5];

/** Isometric thumbnail drawn from the same parts as the 3D model. */
export const Thumb = memo(function Thumb({ cat, size = 72, mats }: { cat: string; size?: number; mats?: Record<string, { mat: string; tint?: string | null }> | null }) {
  const paths = useMemo(() => {
    const c = catalogItem(cat);
    if (!c) return { d: [] as { d: string; fill: string }[], vb: '0 0 1 1' };
    const faces: (Face & { depth: number })[] = [];
    for (const part of partsFor(cat, c.size)) {
      const slot = mats?.[part.slot] ?? { mat: c.slots[part.slot] ?? 'paint-warm-white' };
      const def = materialOf(slot.mat);
      const rgb = hexRgb(slot.tint || def.base);
      for (const f of partFaces(part)) {
        const n = rotate(f.n, part.r);
        if (n[0] * VIEW[0] + n[1] * VIEW[1] + n[2] * VIEW[2] <= 0) continue;
        const pts = f.pts.map((q) => {
          const r = rotate(q, part.r);
          return [r[0] + part.p[0], r[1] + part.p[1], r[2] + part.p[2]] as Vec3;
        });
        const cen = pts.reduce<Vec3>((a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length, a[2] + q[2] / pts.length], [0, 0, 0]);
        faces.push({ pts, n, color: rgb, depth: cen[0] * VIEW[0] + cen[1] * VIEW[1] + cen[2] * VIEW[2] });
      }
    }
    faces.sort((a, b) => a.depth - b.depth);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const out = faces.map((f) => {
      const shade = 0.58 + 0.42 * Math.max(0, f.n[0] * LIGHT[0] + f.n[1] * LIGHT[1] + f.n[2] * LIGHT[2]);
      const d = f.pts
        .map((q, i) => {
          const [x, y] = project(q);
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
          return `${i ? 'L' : 'M'}${x.toFixed(3)} ${y.toFixed(3)}`;
        })
        .join(' ');
      const [r, g, b] = f.color.map((v) => Math.round(Math.min(255, v * shade)));
      return { d: `${d} Z`, fill: `rgb(${r},${g},${b})` };
    });
    const pad = Math.max(maxX - minX, maxY - minY) * 0.08;
    const side = Math.max(maxX - minX, maxY - minY) + pad * 2;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    return { d: out, vb: `${cx - side / 2} ${cy - side / 2} ${side} ${side}` };
  }, [cat, mats]);
  return (
    <Svg width={size} height={size} viewBox={paths.vb}>
      {paths.d.map((p, i) => (
        <Path key={i} d={p.d} fill={p.fill} stroke={p.fill} strokeWidth={0.004} strokeLinejoin="round" />
      ))}
    </Svg>
  );
});
