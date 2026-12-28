import { BufferAttribute, BufferGeometry, Color } from 'three';
import { BIOME_SKY } from '@/features/universe/progress';
import type { Biome } from '@/lib/types';
import { COTTAGE, dist, edgeAt, groundHeight, isFree, pathDistance, POND, random, type Point } from '../model';

const SEGMENTS = 168;
const RINGS = 64;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The grass, the paths and the pond's bed, coloured per vertex. */
export function grassGeometry(biome: Biome, pond: boolean) {
  const { ground, groundDark } = BIOME_SKY[biome];
  const light = new Color(ground);
  const dark = new Color(groundDark);
  const path = new Color('#F0DDBD').lerp(light, 0.12);
  const sand = new Color('#E9D2A6');
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new Color();
  const add = (x: number, z: number, rim: number) => {
    pos.push(x, groundHeight(x, z, pond), z);
    const n = 0.5 + 0.28 * Math.sin(x * 1.1 + Math.sin(z * 0.8) * 1.6) + 0.22 * Math.sin(z * 1.7 - x * 0.5);
    c.copy(light).lerp(dark, clamp01(0.12 + n * 0.34 + rim * 0.5));
    const p = pathDistance({ x, z }) + 0.12 * Math.sin(x * 5) * Math.cos(z * 4.3);
    c.lerp(path, clamp01((0.95 - p) / 0.35) * 0.92);
    if (pond) {
      const d = Math.hypot(x - POND.x, z - POND.z);
      c.lerp(sand, clamp01((POND.r * 1.16 - d) / 0.35));
    }
    col.push(c.r, c.g, c.b);
  };
  add(0, 0, 0);
  for (let r = 1; r <= RINGS; r++) {
    const f = r / RINGS;
    for (let s = 0; s < SEGMENTS; s++) {
      const a = (s / SEGMENTS) * Math.PI * 2;
      const e = edgeAt(a) * f;
      add(Math.sin(a) * e, Math.cos(a) * e, clamp01((f - 0.86) / 0.14));
    }
  }
  for (let s = 0; s < SEGMENTS; s++) {
    const n = (s + 1) % SEGMENTS;
    idx.push(0, 1 + s, 1 + n);
    for (let r = 0; r < RINGS - 1; r++) {
      const a = 1 + r * SEGMENTS;
      const b = a + SEGMENTS;
      idx.push(a + s, b + s, b + n, a + s, b + n, a + n);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The rock hanging under the grass, faceted like cut stone. */
export function rockGeometry(biome: Biome) {
  const { rock, groundDark } = BIOME_SKY[biome];
  const top = new Color(groundDark);
  const stone = new Color(rock);
  const deep = new Color(rock).lerp(new Color('#4A3560'), 0.45);
  const rnd = random(77);
  const seg = 40;
  const levels: [number, number][] = [
    [1, 0],
    [1.025, -0.35],
    [0.96, -1.1],
    [0.84, -2.6],
    [0.64, -4.6],
    [0.42, -6.8],
    [0.2, -9],
    [0.02, -10.6],
  ];
  const ring = levels.map(([k, y], l) =>
    Array.from({ length: seg }, (_, s) => {
      const a = (s / seg) * Math.PI * 2;
      const j = l < 2 ? 1 : 0.88 + rnd() * 0.24;
      const r = edgeAt(a) * k * j;
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      return [x, (l === 0 ? groundHeight(x, z) + 0.01 : y - 0.5) + (l < 2 ? 0 : (rnd() - 0.5) * 0.8), z] as const;
    }),
  );
  const pos: number[] = [];
  const col: number[] = [];
  for (let l = 0; l < levels.length - 1; l++)
    for (let s = 0; s < seg; s++) {
      const n = (s + 1) % seg;
      const quad = [ring[l][s], ring[l + 1][s], ring[l + 1][n], ring[l][s], ring[l + 1][n], ring[l][n]];
      for (const v of quad) pos.push(...v);
      const shade = 0.92 + rnd() * 0.12;
      const c = l < 1 ? top.clone() : l === 1 ? stone.clone().lerp(top, 0.3) : stone.clone().lerp(deep, (l - 1) / 6);
      for (let i = 0; i < 6; i++) col.push(c.r * shade, c.g * shade, c.b * shade);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  return g;
}

/** Three blades of grass. */
export function tuftGeometry() {
  const g = new BufferGeometry();
  const p: number[] = [];
  for (const [x, z, lean, h] of [
    [-0.05, 0, -0.06, 0.17],
    [0, 0.03, 0.015, 0.24],
    [0.05, -0.01, 0.07, 0.15],
  ])
    // Both faces, so that each keeps the light of the ground whichever way it turns.
    p.push(x - 0.022, 0, z, x + 0.022, 0, z, x + lean, h, z, x + 0.022, 0, z, x - 0.022, 0, z, x + lean, h, z);
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  // Lit like the ground they grow from.
  g.setAttribute('normal', new BufferAttribute(new Float32Array(p.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  return g;
}

/** Where grass and flowers grow: off the paths, out of the water and the cottage. */
export function sow(seed: number, count: number, blocks: readonly (Point & { r: number })[], near?: readonly Point[], spread = 1.4) {
  const rnd = random(seed);
  const out: (Point & { yaw: number; scale: number; pick: number })[] = [];
  for (let i = 0; i < count * 6 && out.length < count; i++) {
    let p: Point;
    if (near) {
      const c = near[Math.floor(rnd() * near.length)];
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * spread;
      p = { x: c.x + Math.sin(a) * d, z: c.z + Math.cos(a) * d };
    } else {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * 14.4;
      p = { x: Math.sin(a) * d, z: Math.cos(a) * d };
    }
    if (pathDistance(p) < 0.85 || dist(p, COTTAGE) < 2.4 || !isFree(p, blocks, -0.2)) continue;
    out.push({ ...p, yaw: rnd() * Math.PI * 2, scale: 0.75 + rnd() * 0.6, pick: rnd() });
  }
  return out;
}
