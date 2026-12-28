import type { UnlockKey } from '@/features/universe/progress';

/**
 * The shape of the island and where everything stands: plain numbers shared by
 * the drawing, the walking and the games, so both phones agree on all of it.
 * Metres; x to the right, z towards the viewer, y up. Yaw 0 looks along +z.
 */
export type Point = { x: number; z: number };
type Circle = Point & { r: number };

/** Small deterministic random generator (mulberry32). */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const smooth = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const COTTAGE = { x: -5.6, z: -6.6, yaw: 0.55 };
export const LOVE_TREE = { x: 6.6, z: -6.8 };
export const POND = { x: 7.4, z: 3.8, r: 2.7 };
export const CAMPFIRE = { x: -0.6, z: 4.4 };
export const MAILBOX = { x: -2.1, z: -5.6, yaw: 0.35 };
export const SWING = { x: 1.2, z: -9.6, yaw: 0 };
export const CAT_HOME = { x: -3.4, z: -2.6 };

/** How far the grass reaches in a given direction. */
export const edgeAt = (angle: number) => 15 + 0.8 * Math.sin(3 * angle + 1) + 0.5 * Math.sin(5 * angle + 2);

/** The path from the cottage to the fire, the pond and the tree. */
const PATHS: Point[][] = [
  [
    { x: -4.6, z: -4.9 },
    { x: -2.6, z: -2.2 },
    { x: -0.6, z: 1.2 },
    { x: -0.6, z: 3.4 },
  ],
  [
    { x: -1.4, z: -0.4 },
    { x: 2.2, z: -0.6 },
    { x: 5.2, z: -3.2 },
    { x: 6.3, z: -5.6 },
  ],
  [
    { x: 2.2, z: -0.6 },
    { x: 4.4, z: 1.6 },
  ],
  [
    { x: -1.4, z: 0.4 },
    { x: -5.2, z: 2.2 },
    { x: -8.2, z: 2.0 },
  ],
];

function toSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

/** Distance to the nearest path. */
export function pathDistance(p: Point) {
  let d = Infinity;
  for (const line of PATHS) for (let i = 1; i < line.length; i++) d = Math.min(d, toSegment(p, line[i - 1], line[i]));
  return d;
}

/** Height of the ground, without the pond's hollow. */
function hills(x: number, z: number) {
  const roll = 0.16 * Math.sin(x * 0.42 + 0.6) * Math.cos(z * 0.38) + 0.07 * Math.sin(x * 0.9 + z * 0.7);
  const hill = 1.25 * Math.exp(-((x - LOVE_TREE.x) ** 2 + (z - LOVE_TREE.z) ** 2) / 11);
  // Level ground under the cottage and around the fire.
  const flat = Math.max(1 - smooth(Math.hypot(x - COTTAGE.x, z - COTTAGE.z), 2.4, 4.6), 1 - smooth(Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z), 2.4, 4.4));
  const d = Math.hypot(x, z);
  const edge = edgeAt(Math.atan2(x, z));
  return roll * (1 - flat) + hill - 0.55 * smooth(d, edge - 2.2, edge);
}

export function groundHeight(x: number, z: number, pond = false) {
  const h = hills(x, z);
  if (!pond) return h;
  const d = Math.hypot(x - POND.x, z - POND.z);
  return h - 0.75 * (1 - smooth(d, POND.r * 0.55, POND.r * 1.08));
}

export const POND_LEVEL = hills(POND.x, POND.z) - 0.22;

// ───────────────────────────────── things to do
export type SpotKind = 'house' | 'letters' | 'memory' | 'seat' | 'cat' | 'tree';
export type Spot = Point & { id: string; kind: SpotKind; r: number; index?: number };
export type Seat = Point & { id: string; yaw: number; h: number };

/** Up to eight places from the couple's memories, in an arc on the west side, facing the middle. */
export const EASELS = Array.from({ length: 8 }, (_, i) => {
  const a = (-0.5 + (i / 7) * 0.93) * Math.PI - 0.22;
  const r = 11.2;
  const x = Math.sin(a) * r;
  const z = Math.cos(a) * r;
  return { x, z, yaw: Math.atan2(-x, -z) };
});

const facing = (p: Point, to: Point) => Math.atan2(to.x - p.x, to.z - p.z);
export const LOGS = [2.3, 4.0, 5.65].map((a) => {
  const p = { x: CAMPFIRE.x + Math.sin(a) * 1.75, z: CAMPFIRE.z + Math.cos(a) * 1.75 };
  return { ...p, yaw: facing(p, CAMPFIRE) };
});

export function seatsFor(has: ReadonlySet<UnlockKey>): Seat[] {
  const out: Seat[] = [];
  LOGS.forEach((l, i) => {
    for (const side of [-1, 1]) out.push({ id: `log${i}${side < 0 ? 'a' : 'b'}`, x: l.x + Math.cos(l.yaw) * 0.37 * side, z: l.z - Math.sin(l.yaw) * 0.37 * side, yaw: l.yaw, h: 0.33 });
  });
  if (has.has('swing')) for (const side of [-1, 1]) out.push({ id: `swing${side < 0 ? 'a' : 'b'}`, x: SWING.x + 0.32 * side, z: SWING.z, yaw: SWING.yaw, h: 0.5 });
  return out;
}

export function spotsFor(has: ReadonlySet<UnlockKey>, places: number): Spot[] {
  const front = { x: COTTAGE.x + Math.sin(COTTAGE.yaw) * 2.1, z: COTTAGE.z + Math.cos(COTTAGE.yaw) * 2.1 };
  const spots: Spot[] = [
    { id: 'house', kind: 'house', ...front, r: 1.5 },
    { id: 'letters', kind: 'letters', x: MAILBOX.x, z: MAILBOX.z, r: 1.5 },
    { id: 'tree', kind: 'tree', ...LOVE_TREE, r: 1.9 },
  ];
  EASELS.slice(0, places).forEach((e, index) => spots.push({ id: `memory${index}`, kind: 'memory', x: e.x, z: e.z, r: 1.7, index }));
  for (const s of seatsFor(has)) spots.push({ id: s.id, kind: 'seat', x: s.x, z: s.z, r: 1.0 });
  return spots;
}

// ───────────────────────────────── scenery
export type Decor = Point & { kind: 'tree' | 'pine' | 'bush' | 'rock' | 'mushroom'; scale: number; yaw: number };

const BLOCK = { tree: 0.32, pine: 0.35, bush: 0.42, rock: 0.42, mushroom: 0 } as const;

/** Trees and bushes around the rim, always the same, clear of paths and places to be. */
export const DECOR: Decor[] = (() => {
  const rnd = random(20250420);
  const out: Decor[] = [];
  const busy: Circle[] = [
    { ...COTTAGE, r: 3.2 },
    { ...LOVE_TREE, r: 3.1 },
    { ...POND, r: POND.r + 0.5 },
    { ...CAMPFIRE, r: 3.6 },
    { ...SWING, r: 2.1 },
    { ...MAILBOX, r: 1.4 },
    ...EASELS.map((e) => ({ x: e.x, z: e.z, r: 1.8 })),
    // The view over the edge in front stays open.
    { x: 1.5, z: 13, r: 4.2 },
  ];
  const kinds = ['pine', 'tree', 'pine', 'bush', 'tree', 'rock', 'bush', 'mushroom', 'mushroom'] as const;
  for (let i = 0; i < 700 && out.length < 44; i++) {
    const kind = kinds[out.length % kinds.length];
    const a = rnd() * Math.PI * 2;
    const small = kind === 'bush' || kind === 'rock' || kind === 'mushroom';
    const d = edgeAt(a) - (small ? 1.1 + rnd() * 7 : 1.3 + rnd() * 2.6);
    const p = { x: Math.sin(a) * d, z: Math.cos(a) * d };
    if (busy.some((c) => dist(p, c) < c.r) || pathDistance(p) < 1.2 || out.some((o) => dist(p, o) < (small ? 1.1 : 1.7))) continue;
    out.push({ kind, ...p, scale: 0.8 + rnd() * 0.45, yaw: rnd() * Math.PI * 2 });
  }
  return out;
})();

/** Things one cannot walk through. */
export function obstacles(has: ReadonlySet<UnlockKey>, places: number): Circle[] {
  const c = Math.cos(COTTAGE.yaw);
  const s = Math.sin(COTTAGE.yaw);
  const out: Circle[] = [
    // The cottage is a rounded block: two overlapping circles along its width.
    { x: COTTAGE.x + c * 0.55, z: COTTAGE.z - s * 0.55, r: 1.55 },
    { x: COTTAGE.x - c * 0.55, z: COTTAGE.z + s * 0.55, r: 1.55 },
    { ...LOVE_TREE, r: 0.6 },
    { ...CAMPFIRE, r: 0.8 },
    { x: MAILBOX.x, z: MAILBOX.z, r: 0.35 },
    ...DECOR.filter((d) => BLOCK[d.kind]).map((d) => ({ x: d.x, z: d.z, r: BLOCK[d.kind] * d.scale })),
    ...EASELS.slice(0, places).map((e) => ({ x: e.x, z: e.z, r: 0.5 })),
  ];
  for (const l of LOGS) for (const k of [-0.5, 0, 0.5]) out.push({ x: l.x + Math.cos(l.yaw) * k, z: l.z - Math.sin(l.yaw) * k, r: 0.24 });
  if (has.has('pond')) out.push({ x: POND.x, z: POND.z, r: POND.r * 0.86 });
  if (has.has('swing')) for (const k of [-1.05, 1.05]) out.push({ x: SWING.x + k, z: SWING.z, r: 0.35 });
  return out;
}

/** How close to the edge one may walk. */
export const RIM = 1.0;
const BODY = 0.24;

/** Moves a point out of obstacles and back from the edge; walking into something slides along it. */
export function settle(p: Point, blocks: readonly Circle[]): Point {
  let { x, z } = p;
  for (let pass = 0; pass < 3; pass++) {
    for (const b of blocks) {
      const dx = x - b.x;
      const dz = z - b.z;
      const min = b.r + BODY;
      const d = Math.hypot(dx, dz);
      if (d >= min) continue;
      if (d < 1e-4) x = b.x + min;
      else {
        x = b.x + (dx / d) * min;
        z = b.z + (dz / d) * min;
      }
    }
    const d = Math.hypot(x, z);
    const max = edgeAt(Math.atan2(x, z)) - RIM;
    if (d > max) {
      x *= max / d;
      z *= max / d;
    }
  }
  return { x, z };
}

/** Whether one can stand there. */
export const isFree = (p: Point, blocks: readonly Circle[], margin = 0) =>
  Math.hypot(p.x, p.z) <= edgeAt(Math.atan2(p.x, p.z)) - RIM - margin && blocks.every((b) => dist(p, b) >= b.r + BODY + margin);

/** A random place one can walk to, the same on both phones for the same generator. */
export function freePoint(rnd: () => number, blocks: readonly Circle[], margin = 0.3): Point {
  for (let i = 0; i < 60; i++) {
    const a = rnd() * Math.PI * 2;
    const p = { x: Math.sin(a) * Math.sqrt(rnd()) * 13, z: 0 };
    p.z = Math.cos(a) * (Math.abs(Math.sin(a)) > 1e-3 ? p.x / Math.sin(a) : Math.sqrt(rnd()) * 13);
    if (isFree(p, blocks, margin)) return p;
  }
  return { x: 1.5, z: 1 };
}

export const angleDelta = (from: number, to: number) => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};
