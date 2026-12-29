import { clamp, random } from '../island/map';

/** A way through the air: points with the width that is free around them (x, y, z, radius). */
export type Course = {
  id: CourseId;
  /** The light it is flown in. */
  sky: 'golden' | 'day' | 'dusk';
  points: readonly (readonly [number, number, number, number])[];
  /** Stone rings one flies through, as parts of the lap. */
  arches: readonly number[];
  /** Seconds for three and for two stars. */
  stars: readonly [number, number];
};
export type CourseId = 'tour' | 'roofs' | 'needles';
export const COURSES: readonly Course[] = [
  {
    // Past the northern islets, then under the island and through its waterfall.
    id: 'tour',
    sky: 'golden',
    points: [
      [76, 4, 6, 9],
      [76, 6, -26, 9],
      [64, 9, -56, 9],
      [58, 13, -88, 9],
      [30, 17, -110, 8.5],
      [-2, 12, -100, 8.5],
      [-22, 5, -74, 8.5],
      [-50, 4, -62, 8.5],
      [-80, 8, -64, 8.5],
      [-106, 5, -42, 8.5],
      [-106, -2, -8, 8.5],
      [-82, -10, 20, 8],
      [-52, -17, 34, 7.5],
      [-24, -21, 32, 7.5],
      [2, -22, 28, 7.5],
      [28, -19, 30, 7],
      [54, -10, 40, 8],
      [73, -1, 30, 8.5],
    ],
    arches: [0.185, 0.47, 0.63],
    stars: [54, 60],
  },
  {
    // The start is above the square; the way back leads over the roofs.
    id: 'roofs',
    sky: 'day',
    points: [
      [0, 19, 8, 7.5],
      [3, 19, -20, 7.5],
      [12, 14, -50, 8.5],
      [38, 5, -68, 9],
      [66, -3, -52, 9],
      [74, -9, -22, 8.5],
      [64, -11, 10, 8],
      [44, -14, 36, 7.5],
      [14, -20, 45, 7.5],
      [-16, -18, 42, 7.5],
      [-46, -10, 34, 8],
      [-72, 0, 12, 8.5],
      [-86, 7, -18, 9],
      [-100, 12, -48, 9],
      [-128, 15, -58, 9],
      [-150, 17, -36, 9],
      [-146, 19, 2, 9],
      [-118, 21, 32, 9],
      [-82, 22, 50, 9],
      [-46, 22, 54, 8.5],
      [-16, 21, 38, 7.5],
    ],
    arches: [0.17, 0.52, 0.68],
    stars: [64, 71],
  },
  {
    // Between splinters of rock, when the lanterns are lit.
    id: 'needles',
    sky: 'dusk',
    points: [
      [12, 4, 72, 8.5],
      [-22, 6, 70, 8.5],
      [-54, 12, 54, 8],
      [-68, 4, 22, 8],
      [-94, -4, 2, 8],
      [-98, 6, -34, 8],
      [-68, 14, -52, 8],
      [-42, 6, -76, 7.5],
      [-10, -5, -68, 7.5],
      [14, -13, -47, 7],
      [44, -12, -46, 7.5],
      [64, 0, -64, 8],
      [94, 10, -50, 8],
      [98, 14, -14, 8],
      [68, 6, 6, 8],
      [68, -2, 38, 8],
      [46, 0, 64, 8.5],
    ],
    arches: [0.1, 0.33, 0.6, 0.8],
    stars: [56, 62],
  },
];
export const courseOf = (id: unknown): Course => COURSES.find((c) => c.id === id) ?? COURSES[0];

/** A place on the way: where it is, where ahead, right and up are, how it bends. */
export type Spot = {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  ux: number;
  uy: number;
  uz: number;
  /** Bend to the right, one over its radius. */ k: number;
  r: number;
};
export const spot = (): Spot => ({ x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, rx: -1, rz: 0, ux: 0, uy: 1, uz: 0, k: 0, r: 8 });

const STEP = 0.5;
const ROUND = 13;
const gap = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
/** The same closed line with points at equal distances. */
function even(raw: number[][]) {
  const sum = [0];
  raw.forEach((p, i) => sum.push(sum[i] + gap(p, raw[(i + 1) % raw.length])));
  const n = Math.round(sum[raw.length] / STEP);
  return Array.from({ length: n }, (_, i) => {
    const s = (i / n) * sum[raw.length];
    let [a, b] = [0, raw.length];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (sum[m] <= s) a = m;
      else b = m;
    }
    const k = (s - sum[a]) / Math.max(1e-9, sum[a + 1] - sum[a]);
    const [p, q] = [raw[a], raw[(a + 1) % raw.length]];
    return p.map((v, c) => v + (q[c] - v) * k);
  });
}
/** Each point becomes the middle of its neighbours. */
function soften(line: number[][], w: number) {
  const n = line.length;
  const half = w >> 1;
  const sum = [0, 0, 0, 0];
  for (let i = -half; i <= half; i++) line[(i + n) % n].forEach((v, c) => (sum[c] += v));
  return line.map((_, i) => {
    const out = sum.map((v) => v / (2 * half + 1));
    line[(i + half + 1) % n].forEach((v, c) => (sum[c] += v));
    line[(i - half + n) % n].forEach((v, c) => (sum[c] -= v));
    return out;
  });
}
/** The closed way as a table of points half a metre apart. */
export class Track {
  readonly length: number;
  private readonly n: number;
  private readonly at4: Float32Array;
  private readonly bend: Float32Array;

  constructor(
    readonly course: Course,
    /** The other way round. */
    readonly back = false,
  ) {
    const src = back ? [course.points[0], ...course.points.slice(1).reverse()] : course.points;
    const m = src.length;
    const raw: number[][] = [];
    const get = (i: number) => src[((i % m) + m) % m];
    for (let i = 0; i < m; i++) {
      const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
      // Centripetal: no loops or corners where points are close together.
      const t = (p: readonly number[], q: readonly number[]) => Math.sqrt(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
      const [t1, t2, t3] = [t(a, b), t(b, c), t(c, d)];
      for (let j = 0; j < 80; j++) {
        const x = j / 80;
        raw.push(
          [0, 1, 2, 3].map((k) => {
            const v1 = ((b[k] - a[k]) / t1 - (c[k] - a[k]) / (t1 + t2) + (c[k] - b[k]) / t2) * t2;
            const v2 = ((c[k] - b[k]) / t2 - (d[k] - b[k]) / (t2 + t3) + (d[k] - c[k]) / t3) * t2;
            const x2 = x * x;
            const x3 = x2 * x;
            return (2 * x3 - 3 * x2 + 1) * b[k] + (x3 - 2 * x2 + x) * v1 + (-2 * x3 + 3 * x2) * c[k] + (x3 - x2) * v2;
          }),
        );
      }
    }
    // Even steps, then every corner is rounded off: planes turn in wide curves.
    let line = even(raw);
    for (let pass = 0; pass < 3; pass++) line = soften(line, Math.round(ROUND / STEP));
    line = even(line);
    this.n = line.length;
    this.at4 = new Float32Array(line.flat());
    this.length = line.reduce((l, p, i) => l + gap(p, line[(i + 1) % line.length]), 0);
    this.bend = new Float32Array(this.n);
    const yaw = (i: number) => {
      const [a, b] = [((i - 4 + this.n) % this.n) * 4, ((i + 4) % this.n) * 4];
      return Math.atan2(this.at4[b] - this.at4[a], this.at4[b + 2] - this.at4[a + 2]);
    };
    for (let i = 0; i < this.n; i++) {
      let d = yaw((i + 6) % this.n) - yaw((i - 6 + this.n) % this.n);
      d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
      // Yaw grows to the left: a turn to the right makes it smaller.
      this.bend[i] = -d / (12 * (this.length / this.n));
    }
  }

  wrap(s: number) {
    return ((s % this.length) + this.length) % this.length;
  }

  at(s: number, o: Spot = spot()): Spot {
    const { at4, n } = this;
    const f = (this.wrap(s) / this.length) * n;
    const i = Math.floor(f) % n;
    const k = f - Math.floor(f);
    const mix = (a: number, c: number) => at4[a * 4 + c] + (at4[((a + 1) % n) * 4 + c] - at4[a * 4 + c]) * k;
    o.x = mix(i, 0);
    o.y = mix(i, 1);
    o.z = mix(i, 2);
    o.r = mix(i, 3);
    const [a, b] = [(i - 3 + n) % n, (i + 3) % n];
    const dx = mix(b, 0) - mix(a, 0);
    const dy = mix(b, 1) - mix(a, 1);
    const dz = mix(b, 2) - mix(a, 2);
    const l = Math.hypot(dx, dy, dz);
    o.tx = dx / l;
    o.ty = dy / l;
    o.tz = dz / l;
    const h = Math.hypot(o.tx, o.tz);
    o.rx = -o.tz / h;
    o.rz = o.tx / h;
    // Up is right × ahead.
    o.ux = -o.rz * o.ty;
    o.uy = o.rz * o.tx - o.rx * o.tz;
    o.uz = o.rx * o.ty;
    o.k = this.bend[i] + (this.bend[(i + 1) % n] - this.bend[i]) * k;
    return o;
  }

  /** The place `u` metres to the right and `v` metres above the middle. */
  point<T extends { x: number; y: number; z: number }>(s: number, u: number, v: number, o: T, f = this.at(s, tmp)): T {
    o.x = f.x + f.rx * u + f.ux * v;
    o.y = f.y + f.uy * v;
    o.z = f.z + f.rz * u + f.uz * v;
    return o;
  }
}
const tmp = spot();

/** What waits on the way. Hearts, rings and gifts are everyone's own: nobody takes them from the other. */
export type ThingKind = 'heart' | 'ring' | 'gift' | 'rock' | 'storm';
export type Thing = { i: number; kind: ThingKind; s: number; u: number; v: number; r: number };
export const RING = 2.9;

/** Fills one lap, from the seed: the same on both phones. */
export function layOut(track: Track, seed: number): Thing[] {
  const rnd = random(seed ^ 0x51a7);
  const out: Thing[] = [];
  const L = track.length;
  const gates = track.course.arches.map((a) => (track.back ? 1 - a : a) * L);
  const free = (s: number) => gates.every((g) => Math.abs(s - g) > 13);
  const add = (kind: ThingKind, s: number, u: number, v: number, r: number) => {
    if (s < 30 || s > L - 14) return;
    const w = track.at(s).r;
    // Everything can be reached, and nothing sticks in the stone rings.
    const most = (free(s) ? w - 1.2 : 5) * (kind === 'rock' || kind === 'storm' ? 1 : 0.92);
    const l = Math.hypot(u, v);
    const k = l > most ? most / l : 1;
    out.push({ i: 0, kind, s, u: u * k, v: v * k, r });
  };
  const line = (s: number, n: number, f: (k: number) => [number, number], gap = 3.6) => {
    for (let i = 0; i < n; i++) add('heart', s + i * gap, ...f(i / (n - 1)), 1.7);
  };
  const side = () => (rnd() < 0.5 ? -1 : 1);
  type Part = 'wave' | 'ring' | 'rocks' | 'gifts' | 'storm' | 'spiral' | 'choice';
  // A full bag of parts, shuffled: every lap has a little of everything.
  const n = Math.floor((L - 70) / 45);
  const bag: Part[] = [];
  const all: Part[] = ['ring', 'rocks', 'wave', 'gifts', 'choice', 'spiral', 'storm', 'ring', 'gifts', 'rocks', 'wave', 'choice', 'storm', 'ring', 'spiral'];
  for (let i = 0; i < n; i++) bag.push(all[i % all.length]);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  // A gift early on, so that nobody waits for the fun.
  const g = bag.indexOf('gifts');
  if (g > 1) [bag[1], bag[g]] = [bag[g], bag[1]];
  bag.forEach((part, i) => {
    let s = 46 + (i / n) * (L - 70) + rnd() * 6;
    const here = track.at(s + 10);
    const [a, b] = [side(), side()];
    // The short way is on the inside of the bend.
    const inside = Math.abs(here.k) > 0.008 ? Math.sign(here.k) : a;
    switch (part) {
      case 'wave': {
        const up = 1 + rnd() * 2.5;
        line(s, 8, (k) => [Math.sin(k * Math.PI * 1.6) * 5 * a, Math.cos(k * Math.PI) * up * b]);
        break;
      }
      case 'spiral':
        line(s, 9, (k) => [Math.cos(k * Math.PI * 2) * 4 * a, Math.sin(k * Math.PI * 2) * 4], 3.2);
        break;
      case 'ring': {
        if (!free(s + 18)) s += 14;
        const [u, v] = [inside * (2 + rnd() * 3.5), (rnd() - 0.4) * 6];
        line(s, 3, (k) => [u * (0.4 + 0.5 * k), v * (0.4 + 0.5 * k)]);
        add('ring', s + 18, u, v, RING);
        break;
      }
      case 'choice': {
        // A ring behind a rock, or hearts without danger.
        const v = (rnd() - 0.5) * 4;
        add('ring', s + 20, 4.6 * a, v, RING);
        add('rock', s + 9, 4.4 * a, v + 0.5, 2.1);
        line(s + 4, 6, () => [-4.4 * a, -v]);
        break;
      }
      case 'rocks': {
        const k = 3 + Math.floor(rnd() * 2);
        for (let j = 0; j < k; j++) {
          const w = rnd() * Math.PI * 2;
          const d = 1.2 + rnd() * 5;
          add('rock', s + j * 9, Math.cos(w) * d, Math.sin(w) * d, 1.7 + rnd() * 0.9);
          add('heart', s + j * 9 + 1, -Math.cos(w) * (6 - d * 0.4), -Math.sin(w) * (6 - d * 0.4), 1.7);
        }
        break;
      }
      case 'storm': {
        const v = (rnd() - 0.5) * 5;
        add('storm', s + 4, 3.4 * a, v, 2.6);
        add('storm', s + 19, -3.4 * a, -v, 2.6);
        line(s, 7, (k) => [a * -4 * Math.cos(k * Math.PI), v * -0.6 * Math.cos(k * Math.PI)], 3.4);
        break;
      }
      case 'gifts': {
        const v = (rnd() - 0.5) * 5;
        const slope = (rnd() - 0.5) * 0.8;
        for (const u of [-4.9, 0, 4.9]) add('gift', s + 10, u, v + u * slope, 2.0);
        break;
      }
    }
  });
  out.sort((x, y) => x.s - y.s);
  // Nothing good inside something hard.
  const hard = out.filter((t) => t.kind === 'rock' || t.kind === 'storm');
  const good = out.filter((t) => hard.includes(t) || hard.every((h) => Math.abs(h.s - t.s) > h.r + 2 || Math.hypot(h.u - t.u, h.v - t.v) > h.r + (t.kind === 'ring' ? 2 : 1)));
  good.forEach((t, i) => (t.i = i));
  return good;
}

/** The free width around `s`: narrower in the stone rings. */
export function roomAt(track: Track, s: number, r: number) {
  let w = r;
  for (const a of track.course.arches) {
    let d = Math.abs(track.wrap(s) - (track.back ? 1 - a : a) * track.length);
    d = Math.min(d, track.length - d);
    if (d < 16) w = Math.min(w, 5.9 + clamp((d - 4) / 12, 0, 1) * 3);
  }
  return w;
}
