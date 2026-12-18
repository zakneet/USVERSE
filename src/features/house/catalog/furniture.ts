/**
 * Parametric furniture library. Every piece is built from primitive parts at
 * its real size (metres), so resizing a sofa re-proportions cushions and arms
 * instead of stretching them. Parts are renderer-agnostic: the 3D scene merges
 * them into a few meshes per item, the 2D plan draws their top view and the
 * catalog draws an isometric thumbnail.
 *
 * Local frame: x = width (left → right), y = up from the floor, z = depth with
 * the front of the piece facing +z.
 */
import type { Vec3 } from '../model/types';
import { materialOf } from './materials';

export type Shape = 'box' | 'rbox' | 'cyl' | 'sphere' | 'torus';

export type Part = {
  s: Shape;
  slot: string;
  /** Centre position. */
  p: Vec3;
  /** Size [w, h, d]. Cylinders: [diameter x, height, diameter z]. Torus: [outer diameter, tube, outer diameter]. */
  d: Vec3;
  r?: Vec3;
  /** rbox corner radius. */
  rad?: number;
  /** Cylinder top diameter scale (tapers, shades, pots). */
  top?: number;
};

export type Category = 'living' | 'dining' | 'bedroom' | 'kitchen' | 'bathroom' | 'office' | 'kids' | 'decor' | 'lighting' | 'plants' | 'outdoor' | 'pets';

export const CATEGORIES: Category[] = ['living', 'dining', 'bedroom', 'kitchen', 'bathroom', 'office', 'kids', 'decor', 'lighting', 'plants', 'outdoor', 'pets'];

export type CatalogItem = {
  id: string;
  cat: Category;
  /** Default size [w, h, d]. */
  size: Vec3;
  /** Material slot → default material id. */
  slots: Record<string, string>;
  build: (w: number, h: number, d: number) => Part[];
  /** Default height above the floor (wall cabinets, art, ceiling lights). */
  mount?: 'floor' | 'wall' | 'ceiling';
  elevation?: number;
  /** Lies flat on the floor (rugs): drawn under everything else on the plan. */
  flat?: boolean;
  /** Emits light in evening / night presets. */
  light?: boolean;
  /** Can be walked through in first-person mode. */
  walkable?: boolean;
  keywords?: string[];
  /** A model sculpted in Blender (scene/models.ts), shown in 3D once loaded. The parts still draw the plan and the thumbnail. */
  model?: string;
  /** Metres at each end (width, depth) of the model that keep their shape when the piece is resized. */
  margin?: [number, number];
  /** A pet: looks at you when you come close and wags when tapped. */
  pet?: boolean;
  /** Where the bulb is: x and z as fractions of the size from the centre, y from the floor. */
  lightAt?: Vec3;
};

// ───────────────────────────────── part helpers (y = bottom of the part)
const box = (slot: string, x: number, y: number, z: number, w: number, h: number, d: number, r?: Vec3): Part => ({ s: 'box', slot, p: [x, y + h / 2, z], d: [w, h, d], r });
const rbox = (slot: string, x: number, y: number, z: number, w: number, h: number, d: number, rad = 0.04, r?: Vec3): Part => ({
  s: 'rbox',
  slot,
  p: [x, y + h / 2, z],
  d: [w, h, d],
  rad: Math.min(rad, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001),
  r,
});
const cyl = (slot: string, x: number, y: number, z: number, dia: number, h: number, top = 1, r?: Vec3, diaZ = dia): Part => ({ s: 'cyl', slot, p: [x, y + h / 2, z], d: [dia, h, diaZ], top, r });
const ball = (slot: string, x: number, y: number, z: number, dx: number, dy = dx, dz = dx): Part => ({ s: 'sphere', slot, p: [x, y, z], d: [dx, dy, dz] });
const ring = (slot: string, x: number, y: number, z: number, dia: number, tube: number, r?: Vec3): Part => ({ s: 'torus', slot, p: [x, y, z], d: [dia, tube, dia], r });

function legs(slot: string, w: number, d: number, h: number, inset = 0.05, t = 0.04, round = false, y = 0): Part[] {
  const xs = [-w / 2 + inset, w / 2 - inset];
  const zs = [-d / 2 + inset, d / 2 - inset];
  const out: Part[] = [];
  for (const x of xs) for (const z of zs) out.push(round ? cyl(slot, x, y, z, t, h, 0.8) : box(slot, x, y, z, t, h, t));
  return out;
}

const splits = (w: number) => (w > 2.1 ? 3 : w > 1.35 ? 2 : 1);
const rand = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ───────────────────────────────── builders
function sofa(w: number, h: number, d: number, arm = 0.18): Part[] {
  const seatH = 0.42;
  const n = splits(w - 2 * arm);
  const inner = w - 2 * arm;
  const parts: Part[] = [...legs('legs', w - 0.1, d - 0.1, 0.1, 0.04, 0.04, true), rbox('fabric', 0, 0.1, 0, w, 0.22, d, 0.04)];
  const cw = inner / n;
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + cw * (i + 0.5);
    parts.push(rbox('fabric', x, 0.32, 0.09, cw - 0.012, seatH - 0.3 + 0.08, d - 0.24, 0.06));
    parts.push(rbox('fabric', x, seatH + 0.06, -d / 2 + 0.27, cw - 0.02, h - seatH - 0.08, 0.2, 0.07, [-0.14, 0, 0]));
  }
  parts.push(rbox('fabric', 0, 0.3, -d / 2 + 0.09, w, h - 0.3, 0.18, 0.05));
  for (const s of [-1, 1]) parts.push(rbox('fabric', s * (w / 2 - arm / 2), 0.1, 0, arm, 0.54, d, 0.06));
  return parts;
}

function sectional(w: number, h: number, d: number): Part[] {
  const depth = 0.95;
  const chaiseW = Math.min(1.0, w * 0.4);
  const parts = sofa(w, h, depth).map((p) => ({ ...p, p: [p.p[0], p.p[1], p.p[2] - (d - depth) / 2] as Vec3 }));
  const cz = -d / 2 + depth + (d - depth) / 2;
  const cx = w / 2 - 0.18 - chaiseW / 2;
  parts.push(rbox('fabric', cx + 0.09, 0.1, cz, chaiseW + 0.18, 0.22, d - depth + 0.02, 0.04));
  parts.push(rbox('fabric', cx, 0.32, cz, chaiseW - 0.012, 0.2, d - depth - 0.02, 0.06));
  parts.push(rbox('fabric', w / 2 - 0.09, 0.1, cz, 0.18, 0.54, d - depth, 0.06));
  return parts;
}

function armchair(w: number, h: number, d: number): Part[] {
  return sofa(w, h, d, 0.16);
}

/** Plan and thumbnail of the curved sofa: segments along an arc that opens to the front. */
function curvedSofa(w: number, h: number, d: number): Part[] {
  const depth = Math.min(0.9, d * 0.72);
  const sag = Math.max(0.05, d - depth);
  const R = (w * w) / 8 / sag + sag / 2;
  const half = Math.asin(Math.min(1, w / 2 / R));
  const n = 9;
  const parts: Part[] = [];
  for (let i = 0; i < n; i++) {
    const a = -half + ((i + 0.5) * 2 * half) / n;
    const at = (r: number): [number, number] => [r * Math.sin(a), -d / 2 + R - r * Math.cos(a)];
    const seg = (r: number) => 2 * r * Math.sin(half / n) * 1.04;
    const [sx, sz] = at(R - depth * 0.55);
    const [bx, bz] = at(R - 0.13);
    parts.push(rbox('fabric', sx, 0.06, sz, seg(R - depth * 0.55), 0.38, depth * 0.8, 0.06, [0, -a, 0]));
    parts.push(rbox('fabric', bx, 0.06, bz, seg(R - 0.13), h - 0.06, 0.26, 0.08, [0, -a, 0]));
  }
  return parts;
}

function lounge(w: number, h: number, d: number): Part[] {
  return [...legs('legs', w - 0.1, d - 0.1, 0.22, 0.05, 0.035, true), rbox('fabric', 0, 0.2, 0.04, w, 0.16, d - 0.08, 0.07), rbox('fabric', 0, 0.3, -d / 2 + 0.2, w, h - 0.3, 0.2, 0.09, [-0.3, 0, 0])];
}

function bed(w: number, h: number, d: number): Part[] {
  const pillows = w > 1.2 ? 2 : 1;
  const parts: Part[] = [
    ...legs('frame', w - 0.06, d - 0.06, 0.1, 0.05, 0.06),
    rbox('frame', 0, 0.1, 0.02, w, 0.22, d - 0.04, 0.02),
    rbox('mattress', 0, 0.32, 0.04, w - 0.06, 0.22, d - 0.12, 0.06),
    rbox('headboard', 0, 0.1, -d / 2 + 0.04, w + 0.06, h - 0.1, 0.08, 0.04),
    rbox('bedding', 0, 0.5, 0.25, w + 0.02, 0.07, d - 0.5, 0.03),
    rbox('throw', 0, 0.565, d / 2 - 0.32, w + 0.04, 0.03, 0.42, 0.012),
  ];
  const pw = pillows === 2 ? w / 2 - 0.1 : w - 0.3;
  for (let i = 0; i < pillows; i++) {
    const x = pillows === 2 ? (i ? 1 : -1) * (w / 4) : 0;
    parts.push(rbox('pillow', x, 0.53, -d / 2 + 0.32, pw, 0.15, 0.38, 0.07, [-0.25, 0, 0]));
  }
  return parts;
}

function table(w: number, h: number, d: number, round = false): Part[] {
  if (round) {
    return [cyl('top', 0, h - 0.035, 0, w, 0.035, 1, undefined, d), cyl('base', 0, 0.02, 0, 0.12, h - 0.055, 0.8), cyl('base', 0, 0, 0, Math.min(w, d) * 0.55, 0.03, 0.9)];
  }
  return [rbox('top', 0, h - 0.04, 0, w, 0.04, d, 0.008), ...legs('base', w, d, h - 0.04, 0.07, 0.05)];
}

function chair(w: number, h: number, d: number, seatH = 0.45): Part[] {
  return [
    ...legs('frame', w - 0.04, d - 0.04, seatH - 0.03, 0.02, 0.032, true),
    rbox('seat', 0, seatH - 0.04, 0.01, w, 0.06, d - 0.02, 0.02),
    box('frame', -w / 2 + 0.03, seatH, -d / 2 + 0.03, 0.03, h - seatH, 0.03, [-0.08, 0, 0]),
    box('frame', w / 2 - 0.03, seatH, -d / 2 + 0.03, 0.03, h - seatH, 0.03, [-0.08, 0, 0]),
    rbox('seat', 0, h - 0.24, -d / 2 + 0.02, w - 0.02, 0.2, 0.04, 0.015, [-0.1, 0, 0]),
  ];
}

function stool(w: number, h: number): Part[] {
  return [
    cyl('seat', 0, h - 0.06, 0, w, 0.06, 1),
    cyl('frame', 0, 0.03, 0, 0.05, h - 0.09, 1),
    cyl('frame', 0, 0, 0, w * 0.9, 0.03, 1),
    ring('frame', 0, h * 0.35, 0, w * 0.85, 0.015, [Math.PI / 2, 0, 0]),
  ];
}

function cabinet(w: number, h: number, d: number, doors: number, drawers = 0, legH = 0.12, handles = true): Part[] {
  const body = h - legH;
  const parts: Part[] = [...(legH > 0 ? legs('legs', w - 0.04, d - 0.04, legH, 0.04, 0.035, true) : []), box('body', 0, legH, 0, w, body, d)];
  const front = d / 2 + 0.003;
  if (drawers > 0) {
    const dh = body / drawers;
    for (let i = 1; i < drawers; i++) parts.push(box('gap', 0, legH + dh * i - 0.003, front, w - 0.02, 0.006, 0.004));
    if (handles) for (let i = 0; i < drawers; i++) parts.push(box('handle', 0, legH + dh * (i + 0.5) - 0.01, front + 0.01, Math.min(0.25, w * 0.3), 0.02, 0.02));
  } else if (doors > 0) {
    const dw = w / doors;
    for (let i = 1; i < doors; i++) parts.push(box('gap', -w / 2 + dw * i - 0.003, legH + 0.01, front, 0.006, body - 0.02, 0.004));
    if (handles)
      for (let i = 0; i < doors; i++) {
        const x = -w / 2 + dw * (i + 0.5) + (i % 2 === 0 ? dw * 0.35 : -dw * 0.35);
        parts.push(box('handle', doors === 1 ? w / 2 - 0.06 : x, legH + body * 0.55, front + 0.01, 0.02, Math.min(0.3, body * 0.3), 0.02));
      }
  }
  return parts;
}

function shelf(w: number, h: number, d: number, books = true): Part[] {
  const t = 0.025;
  const n = Math.max(2, Math.round(h / 0.36));
  const gap = (h - t) / n;
  const parts: Part[] = [box('body', -w / 2 + t / 2, 0, 0, t, h, d), box('body', w / 2 - t / 2, 0, 0, t, h, d), box('body', 0, 0, -d / 2 + 0.005, w, h, 0.01)];
  for (let i = 0; i <= n; i++) parts.push(box('body', 0, i * gap, 0, w - 2 * t, t, d));
  if (books) {
    let k = 0;
    for (let i = 0; i < n; i++) {
      let x = -w / 2 + t + 0.02;
      const end = w / 2 - t - 0.02 - (i % 2 ? w * 0.3 : 0);
      while (x < end - 0.03) {
        const bw = 0.025 + rand(++k) * 0.03;
        const bh = Math.min(gap - t - 0.03, 0.18 + rand(k + 7) * 0.1);
        const slot = ['books', 'books2', 'books3'][k % 3];
        parts.push(box(slot, x + bw / 2, i * gap + t, 0.02, bw, bh, d * 0.7));
        x += bw + 0.002;
      }
    }
  }
  return parts;
}

function lampShade(slot: string, x: number, y: number, z: number, dia: number, h: number): Part[] {
  return [cyl(slot, x, y, z, dia, h, 0.72), ball('bulb', x, y + h * 0.3, z, dia * 0.35)];
}

function plant(w: number, h: number, leaves: number, potH = 0.3, tall = false): Part[] {
  const parts: Part[] = [cyl('pot', 0, 0, 0, w * 0.55, potH, 1.15), cyl('soil', 0, potH - 0.02, 0, w * 0.55 * 1.1, 0.02, 1)];
  if (tall) parts.push(cyl('trunk', 0, potH, 0, 0.035, h * 0.55, 0.7));
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + rand(i) * 0.6;
    const r = w * (0.18 + rand(i + 3) * 0.22);
    const y = tall ? potH + h * 0.45 + rand(i + 5) * (h * 0.5 - potH) : potH + (h - potH) * (0.3 + rand(i + 9) * 0.55);
    const s = w * (0.32 + rand(i + 11) * 0.18);
    parts.push(ball(i % 3 === 0 ? 'leaves2' : 'leaves', Math.cos(a) * r, y, Math.sin(a) * r, s, s * 0.45, s * 0.8));
  }
  return parts;
}

function tree(w: number, h: number): Part[] {
  const parts: Part[] = [cyl('trunk', 0, 0, 0, w * 0.1, h * 0.55, 0.7)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const s = w * (0.45 + rand(i) * 0.2);
    parts.push(ball(i % 2 ? 'leaves' : 'leaves2', Math.cos(a) * w * 0.2, h * 0.62 + rand(i + 2) * h * 0.18, Math.sin(a) * w * 0.2, s, s * 0.85, s));
  }
  parts.push(ball('leaves', 0, h * 0.82, 0, w * 0.6, w * 0.5, w * 0.6));
  return parts;
}

function wheel(x: number, y: number, z: number, dia: number, wid: number): Part[] {
  return [cyl('tyre', x, y - wid / 2, z, dia, wid, 1, [0, 0, Math.PI / 2]), cyl('rim', x, y - wid / 2 - 0.005, z, dia * 0.55, wid + 0.01, 1, [0, 0, Math.PI / 2])];
}

// ───────────────────────────────── the library
const fab = { fabric: 'boucle-cream', legs: 'oak-natural' };

const pickets = (w: number, h: number) => {
  const n = Math.max(2, Math.round(w / 0.14));
  return Array.from({ length: n }, (_, i) => box('wood', -w / 2 + (i + 0.5) * (w / n), 0, 0, 0.09, h, 0.025));
};

export const CATALOG: CatalogItem[] = [
  // living
  { id: 'sofa-3', cat: 'living', size: [2.2, 0.82, 0.95], slots: fab, build: (w, h, d) => sofa(w, h, d), keywords: ['couch', 'canapé', 'أريكة'] },
  { id: 'sofa-2', cat: 'living', size: [1.6, 0.82, 0.92], slots: { fabric: 'velvet-blush', legs: 'brass' }, build: (w, h, d) => sofa(w, h, d) },
  { id: 'sectional', cat: 'living', size: [2.8, 0.82, 1.7], slots: { fabric: 'linen-oat', legs: 'walnut' }, build: sectional },
  { id: 'armchair', cat: 'living', size: [0.85, 0.85, 0.85], slots: { fabric: 'velvet-emerald', legs: 'walnut' }, build: armchair },
  { id: 'lounge-chair', cat: 'living', size: [0.73, 0.88, 0.87], slots: { fabric: 'leather-cognac', legs: 'walnut' }, build: lounge, model: 'lounge-chair' },
  {
    id: 'sofa-modular',
    cat: 'living',
    size: [2.92, 0.9, 1.05],
    slots: { fabric: 'boucle-grey', pillow: 'velvet-blush', legs: 'wood-black' },
    build: (w, h, d) => sofa(w, h, d, 0.26),
    model: 'sofa-modular',
    margin: [0.32, 0],
    keywords: ['couch', 'canapé', 'أريكة'],
  },
  { id: 'sofa-curved', cat: 'living', size: [2.97, 0.85, 1.24], slots: { fabric: 'boucle-cream', legs: 'walnut' }, build: curvedSofa, model: 'sofa-curved', keywords: ['couch', 'canapé', 'أريكة'] },
  {
    id: 'bean-bag',
    cat: 'living',
    size: [0.9, 0.7, 0.9],
    slots: { fabric: 'velvet-lavender' },
    build: (w, h, d) => [ball('fabric', 0, h * 0.45, 0, w, h * 0.9, d), ball('fabric', 0, h * 0.7, -d * 0.2, w * 0.7, h * 0.6, d * 0.4)],
  },
  { id: 'pouf', cat: 'living', size: [0.5, 0.42, 0.5], slots: { fabric: 'boucle-cream' }, build: (w, h, d) => [cyl('fabric', 0, 0, 0, w, h, 0.95, undefined, d)] },
  {
    id: 'coffee-table',
    cat: 'living',
    size: [1.2, 0.4, 0.6],
    slots: { top: 'oak-natural', base: 'oak-natural' },
    build: (w, h, d) => [...table(w, h, d), box('top', 0, 0.12, 0, w - 0.14, 0.025, d - 0.14)],
  },
  { id: 'coffee-table-round', cat: 'living', size: [0.9, 0.38, 0.9], slots: { top: 'marble-carrara', base: 'brass' }, build: (w, h, d) => table(w, h, d, true) },
  {
    id: 'side-table',
    cat: 'living',
    size: [0.45, 0.55, 0.45],
    slots: { top: 'travertine', base: 'travertine' },
    build: (w, h, d) => [cyl('top', 0, h - 0.04, 0, w, 0.04, 1, undefined, d), cyl('base', 0, 0, 0, w * 0.45, h - 0.04, 0.8)],
  },
  { id: 'tv-unit', cat: 'living', size: [1.8, 0.5, 0.42], slots: { body: 'walnut', legs: 'metal-black', gap: 'wood-black', handle: 'brass' }, build: (w, h, d) => cabinet(w, h, d, 3, 0, 0.1, false) },
  {
    id: 'tv',
    cat: 'living',
    size: [1.45, 0.84, 0.06],
    slots: { screen: 'screen', frame: 'metal-black' },
    mount: 'wall',
    elevation: 1.05,
    build: (w, h, d) => [box('frame', 0, 0, 0, w, h, d * 0.6), box('screen', 0, 0.01, d * 0.3 + 0.001, w - 0.02, h - 0.02, 0.004)],
  },
  { id: 'bookshelf', cat: 'living', size: [1.0, 1.9, 0.35], slots: { body: 'oak-light', books: 'paint-terracotta', books2: 'paint-sky', books3: 'paper' }, build: (w, h, d) => shelf(w, h, d) },
  { id: 'rug', cat: 'living', size: [2.4, 0.012, 1.7], slots: { fabric: 'rug-berber' }, flat: true, walkable: true, build: (w, h, d) => [box('fabric', 0, 0, 0, w, h, d)] },
  { id: 'rug-round', cat: 'living', size: [1.6, 0.012, 1.6], slots: { fabric: 'rug-terracotta' }, flat: true, walkable: true, build: (w, h, d) => [cyl('fabric', 0, 0, 0, w, h, 1, undefined, d)] },
  {
    id: 'fireplace',
    cat: 'living',
    size: [1.4, 1.1, 0.4],
    slots: { surround: 'limestone', inner: 'metal-black', mantel: 'oak-natural', fire: 'lamp-glow' },
    light: true,
    build: (w, h, d) => [
      box('surround', 0, 0, 0, w, h - 0.08, d),
      box('inner', 0, 0.12, d / 2 - 0.05, w * 0.55, h * 0.5, 0.11),
      box('fire', 0, 0.14, d / 2 - 0.07, w * 0.35, 0.12, 0.08),
      box('mantel', 0, h - 0.08, 0.02, w + 0.12, 0.08, d + 0.06),
    ],
  },
  {
    id: 'piano',
    cat: 'living',
    size: [1.5, 1.25, 0.6],
    slots: { body: 'wood-black', keys: 'plastic-white', black: 'rubber' },
    build: (w, h, d) => [
      box('body', 0, 0, -d / 2 + 0.18, w, h, 0.36),
      box('body', -w / 2 + 0.04, 0, 0.12, 0.08, 0.75, d - 0.24),
      box('body', w / 2 - 0.04, 0, 0.12, 0.08, 0.75, d - 0.24),
      box('keys', 0, 0.7, 0.1, w - 0.16, 0.03, 0.16),
      box('black', 0, 0.73, 0.06, w - 0.16, 0.012, 0.08),
    ],
  },
  // dining
  { id: 'dining-table', cat: 'dining', size: [1.8, 0.75, 0.9], slots: { top: 'oak-natural', base: 'oak-natural' }, build: (w, h, d) => table(w, h, d), keywords: ['table'] },
  { id: 'dining-table-round', cat: 'dining', size: [1.2, 0.75, 1.2], slots: { top: 'marble-carrara', base: 'metal-black' }, build: (w, h, d) => table(w, h, d, true) },
  { id: 'dining-chair', cat: 'dining', size: [0.46, 0.83, 0.51], slots: { seat: 'linen-oat', frame: 'oak-natural' }, build: (w, h, d) => chair(w, h, d), model: 'dining-chair' },
  { id: 'bench', cat: 'dining', size: [1.4, 0.45, 0.38], slots: { top: 'oak-natural', base: 'oak-natural' }, build: (w, h, d) => table(w, h, d) },
  { id: 'bar-stool', cat: 'dining', size: [0.42, 0.76, 0.42], slots: { seat: 'leather-cognac', frame: 'brass' }, build: (w, h) => stool(w, h), model: 'bar-stool' },
  { id: 'sideboard', cat: 'dining', size: [1.6, 0.8, 0.45], slots: { body: 'lacquer-sage', legs: 'brass', gap: 'wood-black', handle: 'brass' }, build: (w, h, d) => cabinet(w, h, d, 4, 0, 0.14) },
  // bedroom
  {
    id: 'bed-double',
    cat: 'bedroom',
    size: [1.65, 1.05, 2.1],
    slots: { frame: 'oak-natural', mattress: 'mattress', headboard: 'linen-oat', bedding: 'cotton-white', pillow: 'cotton-white', throw: 'velvet-blush' },
    build: bed,
    model: 'bed',
    keywords: ['bed', 'lit', 'سرير'],
  },
  {
    id: 'bed-king',
    cat: 'bedroom',
    size: [1.95, 1.15, 2.15],
    slots: { frame: 'walnut', mattress: 'mattress', headboard: 'velvet-lavender', bedding: 'cotton-white', pillow: 'cotton-white', throw: 'linen-sage' },
    build: bed,
    model: 'bed',
  },
  {
    id: 'bed-single',
    cat: 'bedroom',
    size: [0.95, 0.95, 2.0],
    slots: { frame: 'ash-white', mattress: 'mattress', headboard: 'linen-oat', bedding: 'cotton-white', pillow: 'cotton-white', throw: 'paint-peach' },
    build: bed,
  },
  {
    id: 'nightstand',
    cat: 'bedroom',
    size: [0.48, 0.55, 0.4],
    slots: { body: 'oak-natural', legs: 'oak-natural', gap: 'wood-black', handle: 'brass' },
    build: (w, h, d) => cabinet(w, h, d, 0, 2, 0.14),
  },
  {
    id: 'wardrobe',
    cat: 'bedroom',
    size: [1.6, 2.2, 0.6],
    slots: { body: 'wood-white', legs: 'oak-natural', gap: 'paint-charcoal', handle: 'brass' },
    build: (w, h, d) => cabinet(w, h, d, w > 1.2 ? 3 : 2, 0, 0.06),
  },
  { id: 'dresser', cat: 'bedroom', size: [1.2, 0.85, 0.48], slots: { body: 'walnut', legs: 'walnut', gap: 'wood-black', handle: 'brass' }, build: (w, h, d) => cabinet(w, h, d, 0, 3, 0.12) },
  {
    id: 'vanity-desk',
    cat: 'bedroom',
    size: [1.0, 1.5, 0.45],
    slots: { top: 'lacquer-white', base: 'brass', mirror: 'chrome' },
    build: (w, h, d) => [...table(w, 0.76, d), cyl('base', 0, 0.76, -d / 2 + 0.05, 0.6, 0.02, 1, [Math.PI / 2, 0, 0]), cyl('mirror', 0, 0.8, -d / 2 + 0.06, 0.55, h - 0.86, 1, [0, 0, 0], 0.02)],
  },
  {
    id: 'mirror-standing',
    cat: 'bedroom',
    size: [0.6, 1.75, 0.05],
    slots: { frame: 'brass', mirror: 'chrome' },
    build: (w, h, d) => [rbox('frame', 0, 0, 0, w, h, d, 0.03), box('mirror', 0, 0.03, d / 2, w - 0.06, h - 0.06, 0.004)],
  },
  // kitchen
  {
    id: 'kitchen-base',
    cat: 'kitchen',
    size: [0.8, 0.9, 0.6],
    slots: { body: 'lacquer-white', counter: 'marble-carrara', gap: 'paint-charcoal', handle: 'brass' },
    build: (w, h, d) => [...cabinet(w, h - 0.04, d - 0.02, w > 0.65 ? 2 : 1, 0, 0), box('counter', 0, h - 0.04, 0.01, w, 0.04, d)],
    keywords: ['cabinet', 'meuble', 'خزانة'],
  },
  {
    id: 'kitchen-drawers',
    cat: 'kitchen',
    size: [0.6, 0.9, 0.6],
    slots: { body: 'lacquer-white', counter: 'marble-carrara', gap: 'paint-charcoal', handle: 'brass' },
    build: (w, h, d) => [...cabinet(w, h - 0.04, d - 0.02, 0, 3, 0), box('counter', 0, h - 0.04, 0.01, w, 0.04, d)],
  },
  {
    id: 'kitchen-sink',
    cat: 'kitchen',
    size: [0.9, 0.9, 0.6],
    slots: { body: 'lacquer-white', counter: 'marble-carrara', gap: 'paint-charcoal', handle: 'brass', sink: 'steel-brushed', tap: 'brass' },
    build: (w, h, d) => [
      ...cabinet(w, h - 0.04, d - 0.02, 2, 0, 0),
      box('counter', 0, h - 0.04, 0.01, w, 0.04, d),
      box('sink', 0, h - 0.035, 0.03, w * 0.6, 0.005, d * 0.6),
      cyl('tap', 0, h, -d / 2 + 0.08, 0.03, 0.32, 1),
      cyl('tap', 0, h + 0.3, -d / 2 + 0.16, 0.022, 0.18, 1, [Math.PI / 2, 0, 0]),
    ],
  },
  {
    id: 'kitchen-cooktop',
    cat: 'kitchen',
    size: [0.6, 0.9, 0.6],
    slots: { body: 'lacquer-white', counter: 'marble-carrara', oven: 'glass-tinted', hob: 'screen', gap: 'paint-charcoal', handle: 'steel-brushed' },
    build: (w, h, d) => [
      box('body', 0, 0, 0, w, h - 0.04, d - 0.02),
      box('oven', 0, 0.12, d / 2 - 0.005, w - 0.06, 0.48, 0.012),
      box('handle', 0, 0.62, d / 2 + 0.02, w * 0.7, 0.02, 0.02),
      box('counter', 0, h - 0.04, 0.01, w, 0.04, d),
      box('hob', 0, h, 0.01, w - 0.06, 0.008, d - 0.1),
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => ring('gap', sx * w * 0.2, h + 0.01, sz * d * 0.18, 0.16, 0.006, [Math.PI / 2, 0, 0]))),
    ],
  },
  {
    id: 'kitchen-wall',
    cat: 'kitchen',
    size: [0.8, 0.72, 0.35],
    slots: { body: 'lacquer-white', legs: 'lacquer-white', gap: 'paint-charcoal', handle: 'brass' },
    mount: 'wall',
    elevation: 1.45,
    build: (w, h, d) => cabinet(w, h, d, w > 0.65 ? 2 : 1, 0, 0),
  },
  {
    id: 'kitchen-tall',
    cat: 'kitchen',
    size: [0.6, 2.2, 0.6],
    slots: { body: 'lacquer-white', legs: 'lacquer-white', gap: 'paint-charcoal', handle: 'brass' },
    build: (w, h, d) => cabinet(w, h, d, 1, 0, 0),
  },
  {
    id: 'fridge',
    cat: 'kitchen',
    size: [0.7, 1.9, 0.68],
    slots: { body: 'steel-brushed', gap: 'metal-black', handle: 'metal-black' },
    build: (w, h, d) => [
      rbox('body', 0, 0, 0, w, h, d, 0.02),
      box('gap', 0, h * 0.62, d / 2 + 0.001, w - 0.01, 0.008, 0.004),
      box('handle', w / 2 - 0.08, h * 0.66, d / 2 + 0.025, 0.025, h * 0.25, 0.03),
      box('handle', w / 2 - 0.08, h * 0.35, d / 2 + 0.025, 0.025, h * 0.2, 0.03),
    ],
  },
  {
    id: 'kitchen-island',
    cat: 'kitchen',
    size: [2.0, 0.92, 1.0],
    slots: { body: 'lacquer-sage', counter: 'marble-carrara', gap: 'paint-charcoal', handle: 'brass' },
    build: (w, h, d) => [...cabinet(w - 0.1, h - 0.04, d - 0.35, 3, 0, 0).map((p) => ({ ...p, p: [p.p[0], p.p[1], p.p[2] - 0.15] as Vec3 })), box('counter', 0, h - 0.04, 0, w, 0.04, d)],
  },
  {
    id: 'range-hood',
    cat: 'kitchen',
    size: [0.9, 0.9, 0.5],
    slots: { body: 'steel-brushed' },
    mount: 'wall',
    elevation: 1.55,
    build: (w, h, d) => [cyl('body', 0, 0, 0, w, h * 0.35, 0.35, undefined, d), box('body', 0, h * 0.35, -d / 2 + 0.15, 0.28, h * 0.65, 0.25)],
  },
  // bathroom
  {
    id: 'bathtub',
    cat: 'bathroom',
    size: [1.7, 0.58, 0.8],
    slots: { shell: 'ceramic-glaze', tap: 'chrome', water: 'water' },
    build: (w, h, d) => [
      rbox('shell', 0, 0, 0, w, 0.1, d, 0.04),
      rbox('shell', 0, 0, -d / 2 + 0.05, w, h, 0.1, 0.04),
      rbox('shell', 0, 0, d / 2 - 0.05, w, h, 0.1, 0.04),
      rbox('shell', -w / 2 + 0.05, 0, 0, 0.1, h, d, 0.04),
      rbox('shell', w / 2 - 0.05, 0, 0, 0.1, h, d, 0.04),
      box('water', 0, 0.1, 0, w - 0.18, h * 0.55, d - 0.18),
      cyl('tap', -w / 2 + 0.06, h, 0, 0.04, 0.18, 1),
    ],
  },
  {
    id: 'shower',
    cat: 'bathroom',
    size: [0.9, 2.1, 0.9],
    slots: { tray: 'ceramic-glaze', glass: 'glass-clear', metal: 'brass' },
    build: (w, h, d) => [
      box('tray', 0, 0, 0, w, 0.05, d),
      box('glass', 0, 0.05, d / 2 - 0.005, w, h - 0.05, 0.01),
      box('glass', w / 2 - 0.005, 0.05, 0, 0.01, h - 0.05, d),
      box('metal', 0, h - 0.02, d / 2 - 0.005, w, 0.02, 0.02),
      cyl('metal', -w / 2 + 0.06, 0.9, -d / 2 + 0.05, 0.025, h - 0.95, 1),
      cyl('metal', -w / 2 + 0.2, h - 0.12, -d / 2 + 0.25, 0.24, 0.02, 1),
    ],
  },
  {
    id: 'toilet',
    cat: 'bathroom',
    size: [0.38, 0.78, 0.65],
    slots: { ceramic: 'ceramic-glaze', seat: 'plastic-white' },
    build: (w, h, d) => [
      cyl('ceramic', 0, 0, 0.06, w * 0.8, 0.38, 1.25, undefined, d * 0.75),
      cyl('seat', 0, 0.38, 0.08, w, 0.035, 1, undefined, d * 0.72),
      rbox('ceramic', 0, 0.38, -d / 2 + 0.09, w, h - 0.38, 0.18, 0.03),
    ],
  },
  {
    id: 'vanity-sink',
    cat: 'bathroom',
    size: [0.9, 0.86, 0.48],
    slots: { body: 'oak-natural', counter: 'terrazzo', basin: 'ceramic-glaze', tap: 'brass', gap: 'wood-black', handle: 'brass' },
    mount: 'wall',
    elevation: 0,
    build: (w, h, d) => [
      ...cabinet(w, h - 0.18, d, 0, 2, 0.3),
      box('counter', 0, h - 0.18, 0, w, 0.03, d),
      cyl('basin', 0, h - 0.15, 0.03, Math.min(0.45, w * 0.55), 0.14, 1.12, undefined, Math.min(0.36, d * 0.75)),
      cyl('tap', 0, h - 0.15, -d / 2 + 0.06, 0.025, 0.26, 1),
    ],
  },
  {
    id: 'bath-mirror',
    cat: 'bathroom',
    size: [0.7, 0.9, 0.03],
    slots: { frame: 'brass', mirror: 'chrome' },
    mount: 'wall',
    elevation: 1.15,
    build: (w, h, d) => [rbox('frame', 0, 0, 0, w, h, d, 0.3), box('mirror', 0, 0.02, d / 2, w - 0.04, h - 0.04, 0.003)],
  },
  {
    id: 'towel-rail',
    cat: 'bathroom',
    size: [0.55, 0.9, 0.1],
    slots: { metal: 'chrome', towel: 'cotton-white' },
    mount: 'wall',
    elevation: 0.5,
    build: (w, h, d) => [
      cyl('metal', -w / 2, 0, 0, 0.025, h, 1),
      cyl('metal', w / 2, 0, 0, 0.025, h, 1),
      ...[0.2, 0.45, 0.7, 0.95].map((t) => cyl('metal', -w / 2, h * t, 0.02, 0.02, w, 1, [0, 0, -Math.PI / 2])),
      box('towel', 0, h * 0.35, 0.04, w * 0.7, h * 0.6, 0.03),
    ],
  },
  {
    id: 'washer',
    cat: 'bathroom',
    size: [0.6, 0.85, 0.6],
    slots: { body: 'plastic-white', door: 'glass-tinted', ring: 'chrome' },
    build: (w, h, d) => [rbox('body', 0, 0, 0, w, h, d, 0.02), cyl('door', 0, h * 0.42 - 0.18, d / 2, 0.34, 0.02, 1, [Math.PI / 2, 0, 0]), ring('ring', 0, h * 0.42, d / 2 + 0.01, 0.38, 0.02)],
  },
  // office
  {
    id: 'desk',
    cat: 'office',
    size: [1.4, 0.75, 0.7],
    slots: { top: 'oak-light', base: 'metal-black', body: 'oak-light', gap: 'wood-black', handle: 'brass' },
    build: (w, h, d) => [...table(w, h, d), ...cabinet(0.4, 0.15, d - 0.1, 0, 1, 0).map((p) => ({ ...p, p: [p.p[0] + w / 2 - 0.3, p.p[1] + h - 0.2, p.p[2]] as Vec3 }))],
  },
  {
    id: 'office-chair',
    cat: 'office',
    size: [0.62, 1.1, 0.62],
    slots: { seat: 'wool-grey', frame: 'metal-black' },
    build: (w, h) => [
      ...Array.from({ length: 5 }, (_, i) =>
        box('frame', Math.cos((i * 2 * Math.PI) / 5) * w * 0.22, 0.05, Math.sin((i * 2 * Math.PI) / 5) * w * 0.22, w * 0.45, 0.03, 0.04, [0, -(i * 2 * Math.PI) / 5, 0]),
      ),
      ...Array.from({ length: 5 }, (_, i) => ball('frame', Math.cos((i * 2 * Math.PI) / 5) * w * 0.44, 0.03, Math.sin((i * 2 * Math.PI) / 5) * w * 0.44, 0.06)),
      cyl('frame', 0, 0.06, 0, 0.05, 0.38, 1),
      rbox('seat', 0, 0.44, 0.02, w * 0.8, 0.08, w * 0.78, 0.04),
      rbox('seat', 0, 0.58, -w * 0.36, w * 0.75, h - 0.6, 0.07, 0.04, [-0.12, 0, 0]),
    ],
  },
  {
    id: 'monitor',
    cat: 'office',
    size: [0.62, 0.45, 0.2],
    slots: { screen: 'screen', frame: 'metal-black' },
    elevation: 0.75,
    build: (w, h, d) => [
      box('frame', 0, 0, 0, 0.22, 0.015, d),
      box('frame', 0, 0, -d / 4, 0.04, h * 0.5, 0.02),
      box('frame', 0, h * 0.3, -d / 4 + 0.02, w, h * 0.7, 0.025),
      box('screen', 0, h * 0.3 + 0.01, -d / 4 + 0.033, w - 0.02, h * 0.7 - 0.02, 0.003),
    ],
  },
  {
    id: 'filing-cabinet',
    cat: 'office',
    size: [0.42, 0.65, 0.5],
    slots: { body: 'lacquer-navy', legs: 'metal-black', gap: 'wood-black', handle: 'brass' },
    build: (w, h, d) => cabinet(w, h, d, 0, 3, 0.05),
  },
  { id: 'bookcase', cat: 'office', size: [0.8, 2.0, 0.32], slots: { body: 'walnut', books: 'paint-plum', books2: 'paint-peach', books3: 'paint-sage' }, build: (w, h, d) => shelf(w, h, d) },
  // kids
  {
    id: 'crib',
    cat: 'kids',
    size: [0.7, 0.95, 1.3],
    slots: { frame: 'wood-white', mattress: 'mattress' },
    build: (w, h, d) => [
      ...legs('frame', w, d, h, 0.025, 0.05),
      box('mattress', 0, 0.3, 0, w - 0.06, 0.1, d - 0.06),
      ...[-1, 1].flatMap((s) => [box('frame', 0, h - 0.04, (s * (d - 0.05)) / 2, w, 0.04, 0.03), box('frame', 0, 0.25, (s * (d - 0.05)) / 2, w, 0.04, 0.03)]),
      ...[-1, 1].flatMap((s) => [box('frame', (s * (w - 0.05)) / 2, h - 0.04, 0, 0.03, 0.04, d), box('frame', (s * (w - 0.05)) / 2, 0.25, 0, 0.03, 0.04, d)]),
      ...Array.from({ length: Math.floor(d / 0.09) }, (_, i) => [-1, 1].map((s) => cyl('frame', (s * (w - 0.05)) / 2, 0.29, -d / 2 + 0.07 + i * 0.09, 0.018, h - 0.33, 1))).flat(),
    ],
  },
  {
    id: 'bunk-bed',
    cat: 'kids',
    size: [1.0, 1.65, 2.05],
    slots: { frame: 'ash-white', mattress: 'mattress', bedding: 'paint-sky', bedding2: 'paint-peach' },
    build: (w, h, d) => [
      ...legs('frame', w, d, h, 0.03, 0.06),
      box('frame', 0, 0.18, 0, w - 0.04, 0.06, d - 0.04),
      box('frame', 0, h * 0.6, 0, w - 0.04, 0.06, d - 0.04),
      rbox('bedding', 0, 0.24, 0, w - 0.1, 0.16, d - 0.1, 0.05),
      rbox('bedding2', 0, h * 0.6 + 0.06, 0, w - 0.1, 0.16, d - 0.1, 0.05),
      ...[-1, 1].map((s) => box('frame', 0, h - 0.08, (s * (d - 0.06)) / 2, w, 0.05, 0.03)),
      box('frame', w / 2 - 0.02, h * 0.6 + 0.16, 0.2, 0.03, 0.05, d * 0.6),
      ...[0.25, 0.45, 0.65, 0.85].map((t) => box('frame', w / 2 + 0.03, h * 0.6 * t, d / 2 - 0.3, 0.03, 0.03, 0.4)),
    ],
  },
  {
    id: 'toy-chest',
    cat: 'kids',
    size: [0.8, 0.5, 0.45],
    slots: { body: 'paint-peach', lid: 'paint-sky' },
    build: (w, h, d) => [rbox('body', 0, 0, 0, w, h - 0.06, d, 0.03), rbox('lid', 0, h - 0.07, 0, w + 0.02, 0.07, d + 0.02, 0.03)],
  },
  {
    id: 'teepee',
    cat: 'kids',
    size: [1.2, 1.7, 1.2],
    slots: { fabric: 'cotton-white', poles: 'oak-light', mat: 'velvet-lavender' },
    build: (w, h, d) => [
      cyl('fabric', 0, 0, 0, w, h * 0.92, 0.06, undefined, d),
      ...[0, 1, 2, 3].map((i) => cyl('poles', 0, h * 0.75, 0, 0.03, h * 0.25, 1, [0, (i * Math.PI) / 2 + Math.PI / 4, 0.25])),
      cyl('mat', 0, 0, d * 0.25, w * 0.8, 0.03, 1),
    ],
  },
  // decor
  {
    id: 'teddy',
    cat: 'decor',
    size: [0.35, 0.42, 0.28],
    slots: { fur: 'boucle-cream', nose: 'leather-black' },
    build: (w, h) => [
      ball('fur', 0, h * 0.3, 0, w * 0.7, h * 0.55, w * 0.6),
      ball('fur', 0, h * 0.76, 0.01, w * 0.55, h * 0.45, w * 0.52),
      ball('fur', -w * 0.2, h * 0.95, 0, w * 0.2),
      ball('fur', w * 0.2, h * 0.95, 0, w * 0.2),
      ball('fur', -w * 0.33, h * 0.38, 0.05, w * 0.22, h * 0.3, w * 0.22),
      ball('fur', w * 0.33, h * 0.38, 0.05, w * 0.22, h * 0.3, w * 0.22),
      ball('fur', -w * 0.18, h * 0.08, 0.08, w * 0.25, h * 0.18, w * 0.3),
      ball('fur', w * 0.18, h * 0.08, 0.08, w * 0.25, h * 0.18, w * 0.3),
      ball('nose', 0, h * 0.74, w * 0.27, w * 0.08),
    ],
  },
  {
    id: 'photo-frame',
    cat: 'decor',
    size: [0.22, 0.28, 0.08],
    slots: { frame: 'brass', photo: 'paint-blush' },
    elevation: 0.75,
    build: (w, h, d) => [
      box('frame', 0, 0, 0, w, h, 0.02, [-0.15, 0, 0]),
      box('photo', 0, 0.02, 0.012, w - 0.04, h - 0.04, 0.003, [-0.15, 0, 0]),
      box('frame', 0, 0, -d / 2 + 0.01, 0.02, h * 0.7, 0.02, [0.4, 0, 0]),
    ],
  },
  {
    id: 'wall-art',
    cat: 'decor',
    size: [0.9, 0.65, 0.03],
    slots: { frame: 'oak-natural', art: 'paint-peach', art2: 'paint-lavender' },
    mount: 'wall',
    elevation: 1.3,
    build: (w, h, d) => [
      box('frame', 0, 0, 0, w, h, d),
      box('art', 0, 0.04, d / 2, w - 0.08, h - 0.08, 0.003),
      cyl('art2', w * 0.12, h * 0.45, d / 2 + 0.002, h * 0.42, 0.002, 1, [Math.PI / 2, 0, 0]),
    ],
  },
  {
    id: 'mirror-round',
    cat: 'decor',
    size: [0.8, 0.8, 0.03],
    slots: { frame: 'brass', mirror: 'chrome' },
    mount: 'wall',
    elevation: 1.2,
    build: (w, h, d) => [cyl('frame', 0, h / 2 - d / 2, 0, w, d, 1, [Math.PI / 2, 0, 0], h), cyl('mirror', 0, h / 2 - d / 2, 0.005, w - 0.05, d, 1, [Math.PI / 2, 0, 0], h - 0.05)],
  },
  {
    id: 'vase-flowers',
    cat: 'decor',
    size: [0.25, 0.55, 0.25],
    slots: { vase: 'ceramic-glaze', stems: 'leaf', flowers: 'velvet-blush', flowers2: 'paint-peach' },
    elevation: 0.75,
    build: (w, h) => [
      cyl('vase', 0, 0, 0, w * 0.6, h * 0.4, 0.55),
      ...Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2;
        return ball(i % 2 ? 'flowers' : 'flowers2', Math.cos(a) * w * 0.25, h * (0.78 + rand(i) * 0.15), Math.sin(a) * w * 0.25, w * 0.32);
      }),
      cyl('stems', 0, h * 0.35, 0, w * 0.3, h * 0.45, 1.6),
    ],
  },
  {
    id: 'candles',
    cat: 'decor',
    size: [0.3, 0.25, 0.15],
    slots: { wax: 'paper', flame: 'lamp-glow', tray: 'brass' },
    light: true,
    elevation: 0.75,
    build: (w, h, d) => [
      box('tray', 0, 0, 0, w, 0.01, d),
      ...[-1, 0, 1].flatMap((i) => [
        cyl('wax', i * w * 0.3, 0.01, 0, 0.06, h * (0.55 + (i + 1) * 0.15), 1),
        ball('flame', i * w * 0.3, 0.01 + h * (0.55 + (i + 1) * 0.15) + 0.02, 0, 0.018, 0.035, 0.018),
      ]),
    ],
  },
  {
    id: 'curtains',
    cat: 'decor',
    size: [2.0, 2.4, 0.12],
    slots: { fabric: 'linen-oat', rod: 'brass' },
    mount: 'wall',
    elevation: 0,
    build: (w, h, d) => [
      cyl('rod', -w / 2 - 0.05, h - 0.04, 0, 0.025, w + 0.1, 1, [0, 0, -Math.PI / 2]),
      ...Array.from({ length: 12 }, (_, i) => {
        const side = i < 6 ? -1 : 1;
        const k = i % 6;
        return box('fabric', side * (w / 2 - 0.05 - k * 0.07), 0.01, k % 2 ? 0.02 : -0.02, 0.08, h - 0.07, d * 0.4);
      }),
    ],
  },
  {
    id: 'books-stack',
    cat: 'decor',
    size: [0.3, 0.15, 0.22],
    slots: { books: 'paint-terracotta', books2: 'paint-sage', books3: 'paper' },
    elevation: 0.4,
    build: (w, h, d) =>
      [0, 1, 2].map((i) => box(['books', 'books2', 'books3'][i], (rand(i) - 0.5) * 0.03, (i * h) / 3, 0, w - i * 0.03, h / 3 - 0.004, d - i * 0.02, [0, (rand(i + 4) - 0.5) * 0.4, 0])),
  },
  {
    id: 'sculpture',
    cat: 'decor',
    size: [0.3, 0.45, 0.3],
    slots: { stone: 'marble-carrara', base: 'oak-natural' },
    elevation: 0.75,
    build: (w, h) => [box('base', 0, 0, 0, w * 0.7, 0.05, w * 0.7), ring('stone', 0, h * 0.55, 0, w * 0.8, w * 0.12), ball('stone', 0, h * 0.15, 0, w * 0.35)],
  },
  {
    id: 'clock',
    cat: 'decor',
    size: [0.4, 0.4, 0.04],
    slots: { face: 'paper', frame: 'metal-black' },
    mount: 'wall',
    elevation: 1.8,
    build: (w, h, d) => [
      ring('frame', 0, h / 2, 0, w, 0.025),
      cyl('face', 0, h / 2 - d / 2, -0.005, w - 0.04, d * 0.5, 1, [Math.PI / 2, 0, 0], h - 0.04),
      box('frame', 0.05, h / 2, d / 4, 0.12, 0.012, 0.005, [0, 0, 0.5]),
      box('frame', 0, h / 2 + 0.05, d / 4, 0.01, 0.15, 0.005),
    ],
  },
  // lighting
  {
    id: 'floor-lamp',
    cat: 'lighting',
    size: [0.4, 1.6, 0.4],
    slots: { base: 'brass', shade: 'lamp-glow', bulb: 'lamp-glow' },
    light: true,
    build: (w, h) => [cyl('base', 0, 0, 0, w * 0.65, 0.03, 1), cyl('base', 0, 0.03, 0, 0.025, h - 0.3, 1), ...lampShade('shade', 0, h - 0.32, 0, w, 0.32)],
  },
  {
    id: 'lamp-arc',
    cat: 'lighting',
    size: [1.88, 2.15, 0.42],
    slots: { base: 'marble-carrara', arm: 'brass', shade: 'brass', bulb: 'lamp-glow' },
    light: true,
    lightAt: [0.39, 0.74, 0],
    model: 'lamp-arc',
    build: (w, h, d) => [
      box('base', -w / 2 + 0.15, 0, 0, 0.3, 0.34, Math.min(0.3, d)),
      cyl('arm', -w / 2 + 0.15, 0.34, 0, 0.026, h - 0.4, 1),
      box('arm', -0.05, h - 0.07, 0, w - 0.45, 0.026, 0.026),
      cyl('shade', w / 2 - 0.21, h * 0.72, 0, 0.42, 0.2, 0.3),
      ball('bulb', w / 2 - 0.21, h * 0.74, 0, 0.1),
    ],
    keywords: ['floor lamp', 'lampadaire', 'مصباح'],
  },
  {
    id: 'table-lamp',
    cat: 'lighting',
    size: [0.3, 0.48, 0.3],
    slots: { base: 'ceramic-glaze', shade: 'lamp-glow', bulb: 'lamp-glow' },
    light: true,
    elevation: 0.55,
    build: (w, h) => [ball('base', 0, h * 0.2, 0, w * 0.55, h * 0.42, w * 0.55), cyl('base', 0, h * 0.38, 0, 0.02, h * 0.2, 1), ...lampShade('shade', 0, h * 0.58, 0, w, h * 0.42)],
  },
  {
    id: 'pendant',
    cat: 'lighting',
    size: [0.45, 0.9, 0.45],
    slots: { cord: 'metal-black', shade: 'brass', bulb: 'lamp-glow' },
    light: true,
    mount: 'ceiling',
    build: (w, h) => [cyl('cord', 0, 0.25, 0, 0.012, h - 0.25, 1), cyl('cord', 0, h - 0.02, 0, 0.1, 0.02, 1), cyl('shade', 0, 0.02, 0, w, 0.24, 0.25), ball('bulb', 0, 0.04, 0, 0.12)],
  },
  {
    id: 'ceiling-light',
    cat: 'lighting',
    size: [0.5, 0.12, 0.5],
    slots: { shade: 'lamp-glow', base: 'plastic-white' },
    light: true,
    mount: 'ceiling',
    build: (w, h, d) => [cyl('base', 0, h - 0.02, 0, w * 0.4, 0.02, 1), ball('shade', 0, h * 0.5, 0, w, h * 0.8, d)],
  },
  {
    id: 'wall-sconce',
    cat: 'lighting',
    size: [0.18, 0.3, 0.18],
    slots: { base: 'brass', shade: 'lamp-glow', bulb: 'lamp-glow' },
    light: true,
    mount: 'wall',
    elevation: 1.7,
    build: (w, h, d) => [box('base', 0, 0, -d / 2 + 0.01, 0.1, h * 0.5, 0.02), box('base', 0, h * 0.2, -d / 4, 0.02, 0.02, d / 2), ...lampShade('shade', 0, h * 0.25, 0.01, w * 0.8, h * 0.55)],
  },
  {
    id: 'fairy-lights',
    cat: 'lighting',
    size: [2.4, 0.3, 0.05],
    slots: { wire: 'metal-black', bulb: 'lamp-glow' },
    light: true,
    mount: 'wall',
    elevation: 2.0,
    build: (w, h) =>
      Array.from({ length: 14 }, (_, i) => {
        const t = i / 13;
        const y = h - Math.sin(t * Math.PI) * h;
        return ball('bulb', -w / 2 + t * w, y, 0, 0.05);
      }),
  },
  // plants
  {
    id: 'monstera',
    cat: 'plants',
    size: [1.05, 1.2, 1.05],
    slots: { pot: 'terracotta-pot', soil: 'soil', leaves: 'leaf', leaves2: 'leaf-light' },
    build: (w, h) => plant(w, h, 11),
    model: 'monstera',
  },
  {
    id: 'fiddle-leaf',
    cat: 'plants',
    size: [0.6, 1.8, 0.6],
    slots: { pot: 'ceramic-glaze', soil: 'soil', trunk: 'oak-natural', leaves: 'leaf', leaves2: 'leaf-light' },
    build: (w, h) => plant(w, h, 14, 0.35, true),
  },
  {
    id: 'small-plant',
    cat: 'plants',
    size: [0.3, 0.4, 0.3],
    slots: { pot: 'ceramic-glaze', soil: 'soil', leaves: 'leaf-light', leaves2: 'leaf' },
    elevation: 0,
    build: (w, h) => plant(w, h, 6, 0.14),
  },
  {
    id: 'cactus',
    cat: 'plants',
    size: [0.35, 0.9, 0.35],
    slots: { pot: 'terracotta-pot', soil: 'soil', leaves: 'leaf' },
    build: (w, h) => [
      cyl('pot', 0, 0, 0, w * 0.7, 0.25, 1.15),
      cyl('leaves', 0, 0.25, 0, w * 0.35, h - 0.3, 0.9),
      ball('leaves', 0, h - 0.05, 0, w * 0.32),
      cyl('leaves', w * 0.22, h * 0.5, 0, w * 0.18, h * 0.22, 0.9),
      ball('leaves', w * 0.22, h * 0.72, 0, w * 0.17),
    ],
  },
  {
    id: 'olive-tree',
    cat: 'plants',
    size: [1.0, 2.2, 1.0],
    slots: { pot: 'terracotta-pot', soil: 'soil', trunk: 'oak-natural', leaves: 'leaf', leaves2: 'linen-sage' },
    build: (w, h) => plant(w, h, 16, 0.5, true),
  },
  {
    id: 'hanging-plant',
    cat: 'plants',
    size: [0.4, 0.7, 0.4],
    slots: { pot: 'ceramic-glaze', cord: 'linen-oat', leaves: 'leaf', leaves2: 'leaf-light' },
    mount: 'ceiling',
    build: (w, h) => [
      cyl('cord', 0, h * 0.45, 0, 0.01, h * 0.55, 1),
      cyl('pot', 0, h * 0.25, 0, w * 0.6, h * 0.2, 1.2),
      ...Array.from({ length: 8 }, (_, i) => ball(i % 2 ? 'leaves' : 'leaves2', Math.cos(i) * w * 0.3, h * 0.05 + rand(i) * h * 0.3, Math.sin(i) * w * 0.3, w * 0.25, w * 0.35, w * 0.2)),
    ],
  },
  // outdoor
  { id: 'tree', cat: 'outdoor', size: [3.0, 5.0, 3.0], slots: { trunk: 'walnut', leaves: 'leaf', leaves2: 'leaf-light' }, build: (w, h) => tree(w, h) },
  {
    id: 'palm',
    cat: 'outdoor',
    size: [3.6, 5.0, 3.8],
    model: 'palm',
    slots: { trunk: 'teak', leaves: 'leaf-light' },
    build: (w, h) => [
      cyl('trunk', 0, 0, 0, 0.3, h * 0.9, 0.6),
      ...Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return ball('leaves', Math.cos(a) * w * 0.28, h * 0.88, Math.sin(a) * w * 0.28, w * 0.55, 0.1, 0.35);
      }),
    ],
  },
  { id: 'hedge', cat: 'outdoor', size: [2.0, 1.1, 0.6], slots: { leaves: 'leaf' }, build: (w, h, d) => [rbox('leaves', 0, 0, 0, w, h, d, 0.2)] },
  {
    id: 'outdoor-sofa',
    cat: 'outdoor',
    size: [2.0, 0.76, 0.85],
    slots: { fabric: 'cotton-white', legs: 'teak' },
    model: 'outdoor-sofa',
    build: (w, h, d) => [...sofa(w, h, d).map((p) => (p.slot === 'fabric' && p.p[1] < 0.25 ? { ...p, slot: 'legs' } : p))],
  },
  {
    id: 'sun-lounger',
    cat: 'outdoor',
    size: [0.7, 0.86, 1.95],
    slots: { frame: 'teak', cushion: 'cotton-white' },
    model: 'sun-lounger',
    build: (w, h, d) => [
      ...legs('frame', w, d, 0.28, 0.06, 0.05),
      box('frame', 0, 0.28, 0.25, w, 0.05, d - 0.5),
      rbox('cushion', 0, 0.33, 0.25, w - 0.06, 0.06, d - 0.55, 0.02),
      rbox('cushion', 0, 0.36, -d / 2 + 0.32, w - 0.06, 0.06, 0.65, 0.02, [0.85, 0, 0]),
    ],
  },
  {
    id: 'parasol',
    cat: 'outdoor',
    size: [2.61, 2.57, 2.61],
    slots: { canopy: 'cotton-white', pole: 'teak', base: 'concrete-raw' },
    model: 'parasol',
    build: (w, h) => [cyl('base', 0, 0, 0, 0.5, 0.08, 1), cyl('pole', 0, 0.08, 0, 0.05, h - 0.08, 1), cyl('canopy', 0, h - 0.5, 0, w, 0.45, 0.04)],
  },
  { id: 'outdoor-dining', cat: 'outdoor', size: [1.8, 0.75, 0.95], slots: { top: 'teak', base: 'teak' }, build: (w, h, d) => table(w, h, d) },
  {
    id: 'bbq',
    cat: 'outdoor',
    size: [1.2, 1.1, 0.6],
    slots: { body: 'steel-brushed', lid: 'metal-black', legs: 'metal-black' },
    build: (w, h, d) => [
      ...legs('legs', w * 0.6, d, h * 0.55, 0.03, 0.04),
      box('body', 0, h * 0.55, 0, w * 0.6, 0.25, d),
      cyl('lid', -w * 0.3 + 0.0, h * 0.8, 0, w * 0.6, d, 1, [Math.PI / 2, 0, Math.PI / 2], 0.4),
      box('body', w * 0.4, h * 0.75, 0, w * 0.35, 0.03, d),
    ],
  },
  {
    id: 'fire-pit',
    cat: 'outdoor',
    size: [1.0, 0.4, 1.0],
    slots: { stone: 'slate', fire: 'lamp-glow' },
    light: true,
    build: (w, h) => [ring('stone', 0, h * 0.6, 0, w, h * 0.55, [Math.PI / 2, 0, 0]), cyl('stone', 0, 0, 0, w * 0.7, h * 0.3, 1), ball('fire', 0, h * 0.5, 0, w * 0.45, h * 0.5, w * 0.45)],
  },
  {
    id: 'couple-swing',
    cat: 'outdoor',
    size: [2.2, 2.1, 1.4],
    slots: { frame: 'teak', seat: 'cotton-white', chain: 'brass' },
    build: (w, h, d) => [
      ...[-1, 1].flatMap((s) => [box('frame', (s * w) / 2, 0, -d / 4, 0.08, h * 1.02, 0.08, [0.32, 0, 0]), box('frame', (s * w) / 2, 0, d / 4, 0.08, h * 1.02, 0.08, [-0.32, 0, 0])]),
      box('frame', 0, h - 0.08, 0, w + 0.1, 0.08, 0.08),
      ...[-1, 1].map((s) => cyl('chain', s * w * 0.32, 0.55, 0, 0.015, h - 0.65, 1)),
      rbox('seat', 0, 0.45, 0, w * 0.7, 0.1, 0.5, 0.03),
      rbox('seat', 0, 0.55, -0.24, w * 0.7, 0.45, 0.08, 0.03, [-0.2, 0, 0]),
    ],
    keywords: ['swing', 'balançoire', 'أرجوحة'],
  },
  {
    id: 'fence',
    cat: 'outdoor',
    size: [2.0, 1.1, 0.06],
    slots: { wood: 'wood-white' },
    build: (w, h) => [...pickets(w, h), box('wood', 0, h * 0.25, -0.03, w, 0.07, 0.025), box('wood', 0, h * 0.75, -0.03, w, 0.07, 0.025)],
  },
  {
    id: 'lamp-post',
    cat: 'outdoor',
    size: [0.35, 2.4, 0.35],
    slots: { metal: 'metal-black', glass: 'lamp-glow' },
    light: true,
    build: (w, h) => [
      cyl('metal', 0, 0, 0, w * 0.6, 0.1, 0.8),
      cyl('metal', 0, 0.1, 0, 0.07, h - 0.5, 1),
      box('glass', 0, h - 0.4, 0, w * 0.75, 0.32, w * 0.75),
      cyl('metal', 0, h - 0.08, 0, w, 0.08, 0.2),
    ],
  },
  {
    id: 'car',
    cat: 'outdoor',
    size: [1.8, 1.45, 4.3],
    slots: { body: 'car-paint', glass: 'glass-tinted', tyre: 'rubber', rim: 'chrome' },
    build: (w, h, d) => [
      rbox('body', 0, 0.22, 0, w, h * 0.42, d, 0.15),
      rbox('glass', 0, 0.22 + h * 0.4, -d * 0.04, w * 0.86, h * 0.42, d * 0.5, 0.12),
      ...[-1, 1].flatMap((sx) => [-1, 1].flatMap((sz) => wheel(sx * (w / 2 - 0.05) + sx * 0.11 * 0, 0.34, sz * d * 0.32, 0.66, 0.22))),
    ],
  },
  {
    id: 'bicycle',
    cat: 'outdoor',
    size: [0.6, 1.0, 1.75],
    slots: { frame: 'paint-blush', tyre: 'rubber', seat: 'leather-cognac' },
    build: (w, h, d) => [
      ring('tyre', 0, 0.35, d / 2 - 0.36, 0.7, 0.025, [0, Math.PI / 2, 0]),
      ring('tyre', 0, 0.35, -d / 2 + 0.36, 0.7, 0.025, [0, Math.PI / 2, 0]),
      box('frame', 0, 0.35, 0, 0.03, 0.03, d - 0.75, [0.25, 0, 0]),
      box('frame', 0, 0.5, -0.1, 0.03, 0.45, 0.03, [0.3, 0, 0]),
      box('frame', 0, 0.42, d / 2 - 0.4, 0.03, 0.55, 0.03, [-0.3, 0, 0]),
      rbox('seat', 0, h * 0.9, -0.2, 0.12, 0.05, 0.24, 0.02),
      box('frame', 0, h - 0.05, d / 2 - 0.32, w * 0.9, 0.03, 0.03),
    ],
  },
  // pets
  {
    id: 'pet-cat',
    cat: 'pets',
    size: [0.26, 0.34, 0.47],
    slots: { coat: 'fur-ginger', coat2: 'fur-cream', eye: 'pet-eye', nose: 'nose-pink' },
    model: 'pet-cat',
    pet: true,
    walkable: true,
    build: (w, h, d) => [
      ball('coat', 0, h * 0.32, -d * 0.08, w, h * 0.62, d * 0.62),
      ball('coat', 0, h * 0.84, d * 0.2, w * 0.62, h * 0.32, w * 0.6),
      cyl('coat', w * 0.35, 0, -d * 0.1, 0.05, 0.04, 1, undefined, d * 0.5),
    ],
    keywords: ['cat', 'chat', 'قطة', 'kitten', 'chaton'],
  },
  {
    id: 'pet-dog',
    cat: 'pets',
    size: [0.45, 0.6, 0.58],
    slots: { coat: 'fur-golden', coat2: 'fur-cream', eye: 'pet-eye', nose: 'leather-black' },
    model: 'pet-dog',
    pet: true,
    walkable: true,
    build: (w, h, d) => [
      ball('coat', 0, h * 0.3, -d * 0.1, w, h * 0.58, d * 0.7),
      ball('coat', 0, h * 0.86, d * 0.14, w * 0.5, h * 0.28, w * 0.56),
      ball('coat2', 0, h * 0.82, d * 0.38, w * 0.22, h * 0.14, d * 0.25),
    ],
    keywords: ['dog', 'chien', 'كلب', 'puppy', 'chiot'],
  },
];

export const CATALOG_BY_ID = new Map(CATALOG.map((c) => [c.id, c]));

/** Technical parts (screens, flames, keys, tyres, soil, leaves…) keep their material; people restyle the rest. */
const FIXED_SLOTS = new Set([
  'black',
  'bulb',
  'fire',
  'flame',
  'gap',
  'hob',
  'inner',
  'keys',
  'leaves',
  'leaves2',
  'mattress',
  'nose',
  'oven',
  'screen',
  'sink',
  'soil',
  'stems',
  'trunk',
  'tyre',
  'water',
  'wax',
]);

export function editableSlots(item: CatalogItem): [slot: string, mat: string][] {
  return Object.entries(item.slots).filter(([slot, mat]) => {
    if (FIXED_SLOTS.has(slot)) return false;
    const d = materialOf(mat);
    if (d.group === 'other' || d.group === 'glass' || d.group === 'outdoor') return false;
    return d.uses.some((u) => u === 'furniture' || u === 'fabric' || u === 'counter' || u === 'frame');
  });
}

export function catalogItem(id: string): CatalogItem | undefined {
  return CATALOG_BY_ID.get(id);
}

/** Default elevation (y of the item's base above its level floor). */
export function defaultElevation(c: CatalogItem, ceiling: number) {
  if (c.mount === 'ceiling') return Math.max(0, ceiling - c.size[1]);
  return c.elevation ?? 0;
}

const partsCache = new Map<string, Part[]>();
/** Memoised parts for a catalog id at a given size. */
export function partsFor(id: string, size: Vec3): Part[] {
  const key = `${id}|${size[0].toFixed(3)}|${size[1].toFixed(3)}|${size[2].toFixed(3)}`;
  const hit = partsCache.get(key);
  if (hit) return hit;
  const c = CATALOG_BY_ID.get(id);
  const parts = c ? c.build(size[0], size[1], size[2]) : [box('body', 0, 0, 0, size[0], size[1], size[2])];
  if (partsCache.size > 400) partsCache.clear();
  partsCache.set(key, parts);
  return parts;
}
