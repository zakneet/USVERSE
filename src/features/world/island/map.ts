import type { UnlockKey } from '@/features/universe/progress';

/**
 * The shape of the island and where everything stands: plain numbers shared by
 * the drawing, the walking and the games, so both phones agree on all of it.
 * Metres; x east, z south (towards the first view), y up. Yaw 0 looks along +z.
 */
export type Point = { x: number; z: number };
export type Circle = Point & { r: number };
export type Placed = Point & { yaw: number };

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
export const smooth = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const angleDelta = (from: number, to: number) => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};
export const facing = (p: Point, to: Point) => Math.atan2(to.x - p.x, to.z - p.z);

// ───────────────────────────────── noise
const hash = (x: number, z: number) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), u), lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v) * 2 - 1;
}
export const fbm = (x: number, z: number, octaves = 4) => {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < octaves; i++) {
    s += a * noise(x, z);
    x = x * 2.03 + 17.1;
    z = z * 2.03 - 9.7;
    a *= 0.5;
  }
  return s;
};

// ───────────────────────────────── places
/** The sun sets behind the love tree, to the left. */
export const SUNSET = Math.atan2(-0.86, -0.5);

export const PLAZA = { x: 0, z: 4, r: 5 };
export const HOUSE = { x: -15.5, z: -9.5, yaw: 0.92 };
export const PIZZERIA = { x: 15, z: -8.5, yaw: -0.86 };
export const LOVE_TREE = { x: -1.5, z: -21.5 };
export const TOWER = { x: -25, z: 6.5, yaw: 1.62 };
export const DOCK = { x: 28.6, z: 2.6, yaw: 1.5 };
export const STAGE = { x: -11, z: 20.5, yaw: 2.62 };
export const EASEL = { x: -3.4, z: 24.6, yaw: 3.0 };
export const POND = { x: 16.5, z: 16.5, r: 5.2 };
export const CAMPFIRE = { x: 5, z: 18.4 };
export const MAILBOX = { x: -10.4, z: -7.6, yaw: 0.9 };
/** The seat of the swing, under the long branch of the tree. */
export const SWING = { x: 2.4, z: -20.6, yaw: 0.12 };
/** On the lawn in front of the swing: our days in big numbers, and a mailbox one can see from the first screen. */
export const NUMBERS = { x: 1.5, z: -16.2, yaw: 0.02, scale: 0.37 };
export const POST = { x: 2.14, z: -14.3, yaw: -0.46, scale: 0.72 };
export const PET_HOME = { x: -18.6, z: -2.9, yaw: 0.9 };
export const GARDEN = { x: -22.4, z: -8.2, yaw: 0.92 };
/** The blue café: its terrace looks out over the clouds, where the sun goes down. */
export const CAFE = { x: -21.4, z: 13.6, yaw: -1.45 };
/** Its floor, in the café's own frame. */
export const CAFE_DECK = { x0: -4.9, x1: 3.9, z0: -1.3, z1: 4.3, h: 0.16 };
/** Where cards are played: the middle of the table and how far the chairs are. */
export const CARD_TABLE = { x: 0.4, z: 2.0, h: 0.72, r: 0.62, chair: 1.0 };

/** How far the ground reaches in a given direction (atan2(x, z)). */
export const edgeAt = (a: number) => 33.2 + 1.5 * Math.sin(3 * a + 1) + 1.0 * Math.sin(5 * a + 2) + 0.55 * Math.sin(9 * a + 0.4) + 0.3 * Math.sin(17 * a + 1.3);

type Path = { w: number; line: Point[] };
const P = (...n: number[]): Point[] => Array.from({ length: n.length / 2 }, (_, i) => ({ x: n[i * 2], z: n[i * 2 + 1] }));
export const PATHS: Path[] = [
  { w: 2.0, line: P(0.4, -0.6, 1.9, -4.4, 1.4, -8.6, -0.6, -12.4, -1.4, -16.6, -1.5, -19.4) },
  { w: 1.9, line: P(-4.0, 1.4, -7.2, -1.2, -9.4, -4.2, -11.6, -6.6) },
  { w: 2.0, line: P(4.2, 1.6, 7.0, -0.6, 9.2, -2.8, 11.2, -4.9) },
  { w: 1.7, line: P(-4.8, 5.2, -9.4, 7.4, -14.6, 6.6, -19.2, 7.0, -22.3, 6.7) },
  { w: 1.8, line: P(4.9, 4.6, 10.2, 5.8, 16.4, 4.8, 22.2, 3.6, 27.4, 2.9) },
  { w: 1.7, line: P(-2.6, 8.2, -4.6, 12.2, -7.4, 15.6, -9.2, 17.6) },
  { w: 1.6, line: P(1.8, 8.6, 2.6, 12.0, 4.4, 15.0) },
  { w: 1.3, line: P(-8.6, 21.8, -5.6, 23.4, -3.6, 23.2, 1.4, 21.6, 3.4, 20.2) },
  { w: 1.5, line: P(-15.6, 6.7, -16.6, 8.6, -18.2, 9.5, -19.9, 9.55) },
];

const curved: Path[] = PATHS.map(({ w, line }) => {
  // Soft bends through the points (Catmull-Rom).
  const out: Point[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b, c, d] = [line[Math.max(0, i - 1)], line[i], line[i + 1], line[Math.min(line.length - 1, i + 2)]];
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      const f = (p: number, q: number, r: number, s: number) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
      out.push({ x: f(a.x, b.x, c.x, d.x), z: f(a.z, b.z, c.z, d.z) });
    }
  }
  out.push(line[line.length - 1]);
  return { w, line: out };
});

/** The brook from the pond to the edge, where it falls. */
export const BROOK = P(20.4, 19.4, 22.2, 21.6, 22.6, 23.8, 24.3, 25.6, 25.6, 27.6);

function toSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}
const toLine = (p: Point, line: Point[]) => {
  let d = Infinity;
  for (let i = 1; i < line.length; i++) d = Math.min(d, toSegment(p, line[i - 1], line[i]));
  return d;
};

/** Distance to the border of the nearest path: negative on it. */
export function pathDistance(p: Point) {
  let d = Infinity;
  for (const { w, line } of curved) d = Math.min(d, toLine(p, line) - w / 2);
  return d;
}
export const brookDistance = (p: Point) => toLine(p, BROOK);

// ───────────────────────────────── relief
/** Where memories stand, and how high. */
const KEEP = [
  [5.4, -4.4, 0.28],
  [-2.2, -5.4, 0.48],
  [5.2, -9.2, 0.43],
  [-4.2, -9.6, 0.62],
  [3.4, -14.0, 1.09],
  [-5.0, -14.2, 1.24],
  [8.4, -18.0, 0.88],
  [-8.8, -21.0, 1.28],
] as const;
/** Ground level under the café. */
export const CAFE_BASE = 0.62;
type Pad = Circle & { h: number; soft: number };
const PADS: Pad[] = [
  { ...PLAZA, r: 5.6, soft: 4.5, h: 0.05 },
  { x: HOUSE.x, z: HOUSE.z, r: 6.4, soft: 4.5, h: 1.05 },
  { x: PIZZERIA.x, z: PIZZERIA.z, r: 8.2, soft: 4, h: 0.5 },
  { x: TOWER.x, z: TOWER.z, r: 3.6, soft: 5, h: 2.1 },
  { x: STAGE.x, z: STAGE.z, r: 4.6, soft: 3.5, h: 0.35 },
  { x: CAMPFIRE.x, z: CAMPFIRE.z, r: 3.2, soft: 3, h: 0.1 },
  { x: DOCK.x - 1.5, z: DOCK.z, r: 3, soft: 5, h: 0.1 },
  { x: EASEL.x, z: EASEL.z, r: 1.6, soft: 3, h: 0.2 },
  { x: CAFE.x - 0.3, z: CAFE.z, r: 5.9, soft: 2.4, h: CAFE_BASE },
  // The small places of our memories stand on level ground, even on the slope.
  ...KEEP.map(([x, z, h]) => ({ x, z, r: 1.05, soft: 1.4, h })),
];

export const POND_LEVEL = -0.32;

/** Height of the ground. `bed` includes the hollows filled with water. */
export function groundHeight(x: number, z: number, bed = true) {
  let h = 0.55 * fbm(x * 0.075 + 3.1, z * 0.075 - 1.7, 3) + 0.1 * fbm(x * 0.31, z * 0.31, 2) + 0.12;
  const d2 = (x - LOVE_TREE.x) ** 2 + (z - LOVE_TREE.z) ** 2;
  h += 3.3 * Math.exp(-d2 / 62);
  h += 0.9 * Math.exp(-((x - 24) ** 2 + (z + 14) ** 2) / 60) + 0.8 * Math.exp(-((x + 22) ** 2 + (z - 18) ** 2) / 50);
  for (const p of PADS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + p.soft) h = lerp(p.h, h, smooth(d, p.r, p.r + p.soft));
  }
  const dp = Math.hypot(x - POND.x, z - POND.z) + 0.5 * noise(x * 0.5, z * 0.5);
  if (dp < POND.r + 5) h = lerp(0.02, h, smooth(dp, POND.r + 0.4, POND.r + 5));
  const db = brookDistance({ x, z });
  if (db < 3.4) h = lerp(0.0, h, smooth(db, 0.9, 3.4));
  if (bed) {
    h -= 1.5 * (1 - smooth(dp, POND.r * 0.35, POND.r * 1.04));
    h -= 0.62 * (1 - smooth(db, 0.25, 0.95));
  }
  const d = Math.hypot(x, z);
  const e = edgeAt(Math.atan2(x, z));
  if (d > e - 3) h -= 0.42 * smooth(d, e - 2.4, e) + 0.18 * smooth(d, e - 0.8, e);
  const w = pathDistance({ x, z });
  return h - 0.05 * (1 - smooth(w, -0.35, 0.2));
}

const local = (p: Placed, q: Point) => ({ along: (q.x - p.x) * Math.sin(p.yaw) + (q.z - p.z) * Math.cos(p.yaw), side: (q.x - p.x) * Math.cos(p.yaw) - (q.z - p.z) * Math.sin(p.yaw) });
/** Metres to the café and its terrace: negative inside. */
export function cafeDistance(q: Point) {
  const { along, side } = local(CAFE, q);
  const box = (x0: number, x1: number, z0: number, z1: number) => Math.max(x0 - side, side - x1, z0 - along, along - z1);
  return Math.min(box(CAFE_DECK.x0, CAFE_DECK.x1, CAFE_DECK.z0, CAFE_DECK.z1), box(-3, 3, -4.75, CAFE_DECK.z0), box(2.3, 4.6, -4.4, CAFE_DECK.z0));
}

/** What covers the ground at a point; each value from 0 to 1. */
export function cover(x: number, z: number) {
  const n = fbm(x * 0.9 + 5, z * 0.9 + 2, 3);
  const f = fbm(x * 0.13 - 4, z * 0.13 + 7, 3);
  const d = Math.hypot(x, z);
  const e = edgeAt(Math.atan2(x, z));
  const plaza = Math.hypot(x - PLAZA.x, z - PLAZA.z);
  const stage = Math.hypot(x - STAGE.x, z - STAGE.z);
  const pizz = Math.hypot(x - PIZZERIA.x, z - PIZZERIA.z);
  const house = Math.hypot(x - HOUSE.x, z - HOUSE.z);
  const cobble = Math.max(1 - smooth(plaza + n * 0.5, PLAZA.r - 0.1, PLAZA.r + 0.5), 1 - smooth(pizz + n * 0.6, 7.0, 7.7), 1 - smooth(stage + n * 0.4, 4.2, 4.8));
  let path = 1 - smooth(pathDistance({ x, z }) + n * 0.42, -0.25, 0.28);
  path = Math.max(
    path,
    1 - smooth(house + n * 0.8, 5.0, 6.2),
    1 - smooth(Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) + n * 0.7, 2.6, 3.5),
    1 - smooth(Math.hypot(x - TOWER.x, z - TOWER.z) + n * 0.6, 3.0, 4.0),
    1 - smooth(Math.hypot(x - DOCK.x + 1, z - DOCK.z) + n, 2.6, 3.8),
    1 - smooth(cafeDistance({ x, z }) + n * 0.35, 0.05, 0.6),
    0.75 * (1 - smooth(Math.hypot(x - SWING.x, z - SWING.z) + n * 0.4, 0.5, 1.3)),
  );
  const dp = Math.hypot(x - POND.x, z - POND.z) + 0.5 * noise(x * 0.5, z * 0.5);
  const sand = Math.max(1 - smooth(dp + n * 0.5, POND.r + 0.1, POND.r + 0.9), 1 - smooth(brookDistance({ x, z }) + n * 0.35, 0.75, 1.3));
  const rock = clamp(smooth(d + n * 1.3, e - 0.9, e - 0.1) + 0.8 * smooth(f + n * 0.3, 0.3, 0.42) * smooth(d, 20, 28), 0, 1);
  const free = (1 - path) * (1 - cobble) * (1 - sand) * (1 - rock);
  // Leaves fall under the trees, and mostly in autumn.
  const litter = 1 - smooth(Math.hypot(x - LOVE_TREE.x, z - LOVE_TREE.z) + n * 3, 3, 7);
  return { path, cobble, sand, rock, litter, grass: free, wild: clamp(0.5 + f * 1.5, 0, 1) };
}

// ───────────────────────────────── growing things
export type PlantKind = 'oak' | 'cypress' | 'olive' | 'bush' | 'rock' | 'boulder';
export type Plant = Placed & { kind: PlantKind; scale: number };
const BLOCK: Record<PlantKind, number> = { oak: 0.42, cypress: 0.42, olive: 0.4, bush: 0.55, rock: 0.4, boulder: 0.95 };

const BUSY: Circle[] = [
  { ...PLAZA, r: 6.2 },
  { x: HOUSE.x, z: HOUSE.z, r: 7.4 },
  { x: PIZZERIA.x, z: PIZZERIA.z, r: 9.2 },
  { ...LOVE_TREE, r: 7.2 },
  { x: TOWER.x, z: TOWER.z, r: 5.4 },
  { x: DOCK.x, z: DOCK.z, r: 6.2 },
  { x: STAGE.x, z: STAGE.z, r: 6 },
  { x: EASEL.x, z: EASEL.z, r: 3.2 },
  { ...POND, r: POND.r + 1.2 },
  { ...CAMPFIRE, r: 4.6 },
  { x: PET_HOME.x, z: PET_HOME.z, r: 2.4 },
  { x: GARDEN.x, z: GARDEN.z, r: 3.6 },
  { x: MAILBOX.x, z: MAILBOX.z, r: 1.6 },
];

/** Trees set by hand where they frame the view, then a natural scatter, the same everywhere. */
export const PLANTS: Plant[] = (() => {
  const rnd = random(20250420);
  const out: Plant[] = [
    // Cypresses along the way to the pizzeria and behind it, as on a Tuscan hill.
    ...(
      [
        [6.2, -4.6],
        [9.0, -6.6],
        [22.6, -13.4],
        [20.0, -16.0],
        [17.0, -17.6],
        [24.4, -10.2],
      ] as const
    ).map(([x, z], i): Plant => ({ kind: 'cypress', x, z, yaw: i * 1.7, scale: 0.92 + (i % 3) * 0.12 })),
    { kind: 'oak', x: -22.8, z: -16.2, yaw: 0.6, scale: 1.12 },
    { kind: 'oak', x: -10.4, z: -17.8, yaw: 2.4, scale: 0.92 },
    { kind: 'oak', x: 24.0, z: 11.0, yaw: 4.1, scale: 0.98 },
    { kind: 'oak', x: -20.0, z: 15.6, yaw: 1.2, scale: 1.05 },
    { kind: 'oak', x: 9.6, z: 26.0, yaw: 3.3, scale: 0.94 },
    { kind: 'olive', x: 10.6, z: 1.6, yaw: 0.4, scale: 1.0 },
    { kind: 'olive', x: -8.2, z: 11.4, yaw: 2.2, scale: 1.06 },
    { kind: 'olive', x: 8.4, z: -13.6, yaw: 5.0, scale: 0.95 },
    { kind: 'boulder', x: 11.0, z: 21.8, yaw: 0.6, scale: 1.0 },
    { kind: 'boulder', x: -29.0, z: -3.4, yaw: 2.6, scale: 1.25 },
    { kind: 'boulder', x: 21.4, z: 14.0, yaw: 4.0, scale: 0.7 },
  ];
  const kinds: PlantKind[] = ['bush', 'rock', 'bush', 'olive', 'bush', 'rock', 'cypress', 'bush', 'oak', 'rock'];
  for (let i = 0; i < 2600 && out.length < 74; i++) {
    const kind = kinds[out.length % kinds.length];
    const small = kind === 'bush' || kind === 'rock';
    const a = rnd() * Math.PI * 2;
    const d = edgeAt(a) - (small ? 1.5 + rnd() * 17 : 2.6 + rnd() * 6);
    const p = { x: Math.sin(a) * d, z: Math.cos(a) * d };
    if (BUSY.some((c) => dist(p, c) < c.r + (small ? 0 : 1.2)) || pathDistance(p) < (small ? 0.9 : 1.9) || brookDistance(p) < 1.8) continue;
    // The view from the plaza towards the tree and the sunset stays open.
    if (!small && Math.abs(p.x + p.z * 0.14) < 7.5 && p.z < 0) continue;
    if (out.some((o) => dist(p, o) < (small ? 2.0 : 4.6))) continue;
    out.push({ kind, ...p, yaw: rnd() * Math.PI * 2, scale: 0.8 + rnd() * 0.5 });
  }
  // One sees the bandstand from the front, and from there the front of it.
  const kept = out.filter((p) => {
    if (cafeDistance(p) < (p.kind === 'bush' || p.kind === 'rock' ? 0.9 : 1.7) || Math.hypot(p.x + 20.6, p.z - 9.4) < 1.9) return false;
    const [dx, dz] = [p.x - STAGE.x, p.z - STAGE.z];
    const far = dx * Math.sin(STAGE.yaw) + dz * Math.cos(STAGE.yaw);
    // And nothing grows through the photo of a memory.
    if (KEEP.some(([x, z]) => (p.x - x) ** 2 + (p.z - z) ** 2 < 2.1 ** 2)) return false;
    return !(far > 2 && far < 9 && Math.abs(dx * Math.cos(STAGE.yaw) - dz * Math.sin(STAGE.yaw)) < 2 + far * 0.3);
  });
  return [
    ...kept,
    { kind: 'olive', x: -23.4, z: 19.6, yaw: 1.1, scale: 1.02 },
    { kind: 'cypress', x: -15.4, z: 12.2, yaw: 0.4, scale: 0.86 },
    { kind: 'cypress', x: -15.0, z: 14.0, yaw: 2.4, scale: 1.0 },
  ];
})();

// ───────────────────────────────── things to do
export type SpotKind = 'house' | 'stairs' | 'door' | 'letters' | 'memory' | 'seat' | 'pet' | 'tree' | 'kitchen' | 'escape' | 'race' | 'duel' | 'draw' | 'chkobba';
/** With a height, only for those who are on that floor. */
export type Spot = Point & { id: string; kind: SpotKind; r: number; index?: number; y?: number };
export type Seat = Placed & { id: string; h: number; /** One lies there. */ lie?: boolean };

export const ahead = (p: Placed, d: number, side = 0) => ({ x: p.x + Math.sin(p.yaw) * d + Math.cos(p.yaw) * side, z: p.z + Math.cos(p.yaw) * d - Math.sin(p.yaw) * side });

/** Eight small places for memories, on both sides of the way up to the tree. */
export const MEMORIES: Placed[] = KEEP.map(([x, z]) => ({ x, z })).map((p) => {
  const near = curved[0].line.reduce((a, b) => (dist(b, p) < dist(a, p) ? b : a));
  return { ...p, yaw: facing(p, near) };
});

export const LOGS: Placed[] = [0.5, 2.35, 4.2].map((a) => {
  const p = { x: CAMPFIRE.x + Math.sin(a) * 2.05, z: CAMPFIRE.z + Math.cos(a) * 2.05 };
  return { ...p, yaw: facing(p, CAMPFIRE) };
});
/** Benches with a view. */
export const BENCHES: Placed[] = [
  { x: -6.4, z: -25.2, yaw: Math.PI + 0.42 },
  { x: 3.8, z: 8.1, yaw: -2.4 },
  { x: 11.2, z: 12.6, yaw: 0.92 },
  { x: 29.0, z: -3.6, yaw: 1.7 },
];

/** Bistro tables of the pizzeria's terrace, and the poles that carry its lights. */
export const TABLES: Placed[] = (
  [
    [-3.9, 5.3, 0.3],
    [3.7, 5.2, -0.5],
    [6.2, 2.9, 1.2],
  ] as const
).map(([side, d, turn]) => ({ ...ahead(PIZZERIA, d, side), yaw: PIZZERIA.yaw + turn }));
export const POLES: Point[] = [ahead(PIZZERIA, 6.9, -5.6), ahead(PIZZERIA, 7.2, 5.4)];
/** A small arched bridge over the brook. */
export const BRIDGE = { x: 22.36, z: 22.7, yaw: 1.42, half: 0.75, reach: 1.9 };
/** The pier reaches out over the clouds. */
export const PIER = { half: 1.45, from: -1.4, to: 8.6, h: 0.16 };

/** Lantern posts beside the paths. */
export const LANTERNS: Placed[] = (() => {
  const out: Placed[] = [];
  curved.forEach(({ w, line }, k) => {
    let run = k % 2 ? 3.4 : 1.6;
    let side = k % 2 ? 1 : -1;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      run += dist(a, b);
      if (run < 6.2) continue;
      const yaw = facing(a, b);
      const p = { x: b.x + Math.cos(yaw) * side * (w / 2 + 0.45), z: b.z - Math.sin(yaw) * side * (w / 2 + 0.45) };
      if (Math.hypot(p.x - PLAZA.x, p.z - PLAZA.z) < 5.6 || pathDistance(p) < 0.2 || BUSY.slice(5).some((c) => dist(p, c) < c.r - 1.6) || dist(p, PIZZERIA) < 7.6 || dist(p, HOUSE) < 6.6) continue;
      out.push({ ...p, yaw: yaw + (side > 0 ? Math.PI : 0) });
      run = 0;
      side = -side;
    }
  });
  return out;
})();

/** Height of what one stands on: ground, bridge or pier. */
export function floorHeight(x: number, z: number, bed = true) {
  const g = groundHeight(x, z, bed);
  const pier = local(DOCK, { x, z });
  if (Math.abs(pier.side) < PIER.half && pier.along > PIER.from && pier.along < PIER.to) return Math.max(PIER.h, pier.along > 2 ? PIER.h : g);
  const b = local(BRIDGE, { x, z });
  if (Math.abs(b.side) < BRIDGE.half + 0.1 && Math.abs(b.along) < BRIDGE.reach) return Math.max(g, bridgeTop(b.along));
  const c = local(CAFE, { x, z });
  if (c.side > CAFE_DECK.x0 && c.side < CAFE_DECK.x1 && c.along > CAFE_DECK.z0 - 0.6 && c.along < CAFE_DECK.z1) return Math.max(g, CAFE_BASE + CAFE_DECK.h);
  return g;
}
export const bridgeTop = (along: number) => 0.06 + 0.5 * Math.cos((clamp(along / BRIDGE.reach, -1, 1) * Math.PI) / 2);

export function seatsFor(): Seat[] {
  const out: Seat[] = [];
  const pair = (id: string, p: Placed, half: number, h: number) => {
    for (const side of [-1, 1]) out.push({ id: `${id}${side < 0 ? 'a' : 'b'}`, ...ahead(p, 0, half * side), yaw: p.yaw, h });
  };
  LOGS.forEach((l, i) => pair(`log${i}`, l, 0.42, 0.42));
  BENCHES.forEach((b, i) => pair(`bench${i}`, b, 0.36, 0.45));
  pair('swing', SWING, 0.34, 0.52);
  // The café: the bench along its wall, and the small table by the parapet.
  pair('cafe', { ...ahead(CAFE, -0.62, 1.55), yaw: CAFE.yaw }, 0.5, 0.42);
  for (const s of [-1, 1]) out.push({ id: `tea${s < 0 ? 'a' : 'b'}`, ...ahead(CAFE, 2.95, -3.1 + s * 0.78), yaw: CAFE.yaw - (s * Math.PI) / 2, h: 0.46 });
  return out;
}

export function spotsFor(places: number): Spot[] {
  const spots: Spot[] = [
    { id: 'house', kind: 'house', ...ahead(HOUSE, 5.0), r: 2.2 },
    { id: 'kitchen', kind: 'kitchen', ...ahead(PIZZERIA, 4.4), r: 2.4 },
    { id: 'escape', kind: 'escape', ...ahead(TOWER, 3.4), r: 2.2 },
    { id: 'race', kind: 'race', x: DOCK.x - 0.4, z: DOCK.z, r: 3.0 },
    { id: 'duel', kind: 'duel', x: STAGE.x, z: STAGE.z, r: 3.4 },
    { id: 'draw', kind: 'draw', ...ahead(EASEL, 1.1), r: 1.7 },
    { id: 'letters', kind: 'letters', x: MAILBOX.x, z: MAILBOX.z, r: 1.7 },
    { id: 'post', kind: 'letters', x: POST.x, z: POST.z, r: 1.3 },
    { id: 'pet', kind: 'pet', ...ahead(PET_HOME, 1.5), r: 1.9 },
    { id: 'tree', kind: 'tree', ...LOVE_TREE, r: 2.4 },
    { id: 'chkobba', kind: 'chkobba', ...ahead(CAFE, CARD_TABLE.z, CARD_TABLE.x), r: 1.75 },
  ];
  MEMORIES.slice(0, places).forEach((e, index) => spots.push({ id: `memory${index}`, kind: 'memory', x: e.x, z: e.z, r: 2.1, index }));
  for (const s of seatsFor()) spots.push({ id: s.id, kind: 'seat', x: s.x, z: s.z, r: 1.1 });
  return spots;
}

// ───────────────────────────────── walking
/** Circles along a line across a placed thing: walls, benches, counters. */
const wall = (p: Placed, from: number, to: number, depth: number, r: number): Circle[] => {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / (r * 1.1)));
  return Array.from({ length: n + 1 }, (_, i) => ({ ...ahead(p, depth, from + ((to - from) * i) / n), r }));
};

export function obstacles(has: ReadonlySet<UnlockKey>, places: number): Circle[] {
  const out: Circle[] = [
    // Houses are filled with overlapping circles.
    ...[-1.6, 0.4, 2.0].flatMap((d) => wall(HOUSE, -2.9, 2.9, d, 1.5)),
    ...[-2.2, -0.4, 1.4].flatMap((d) => wall(PIZZERIA, -3.4, 3.4, d, 1.5)),
    { x: TOWER.x, z: TOWER.z, r: 2.75 },
    { ...LOVE_TREE, r: 1.0 },
    { ...CAMPFIRE, r: 0.85 },
    { x: MAILBOX.x, z: MAILBOX.z, r: 0.3 },
    { x: POST.x, z: POST.z, r: 0.25 },
    ...wall(NUMBERS, -0.55, 0.55, 0, 0.16),
    { x: EASEL.x, z: EASEL.z, r: 0.5 },
    { x: PET_HOME.x, z: PET_HOME.z, r: 0.85 },
    ...PLANTS.map((d) => ({ x: d.x, z: d.z, r: BLOCK[d.kind] * d.scale })),
    ...MEMORIES.slice(0, places).map((e) => ({ x: e.x, z: e.z, r: 0.95 })),
    { ...POND, r: POND.r * 0.9 },
    ...TABLES.map((t) => ({ x: t.x, z: t.z, r: 0.95 })),
    ...POLES.map((t) => ({ ...t, r: 0.12 })),
    ...(has.has('lanterns') ? LANTERNS.map((t) => ({ x: t.x, z: t.z, r: 0.14 })) : []),
    { x: PIZZERIA.x + Math.sin(PIZZERIA.yaw) * 3.7 - Math.cos(PIZZERIA.yaw) * 4.4, z: PIZZERIA.z + Math.cos(PIZZERIA.yaw) * 3.7 + Math.sin(PIZZERIA.yaw) * 4.4, r: 0.4 },
  ];
  // The café: its rooms, the arch, the low wall, the bench and the tables.
  const run = (x0: number, z0: number, x1: number, z1: number, r: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (r * 1.1)));
    for (let i = 0; i <= n; i++) out.push({ ...ahead(CAFE, lerp(z0, z1, i / n), lerp(x0, x1, i / n)), r });
  };
  run(-2.35, -1.98, 2.35, -1.98, 0.68);
  run(-2.35, -3.3, 2.35, -3.3, 0.68);
  run(-1.6, -4.4, 1.85, -4.4, 0.36);
  run(3.3, -2.8, 3.7, -3.4, 0.95);
  run(-5.25, -0.95, -4.98, -0.95, 0.17);
  run(-3.02, -0.95, -2.9, -0.95, 0.17);
  run(CAFE_DECK.x0 + 0.15, 0.7, CAFE_DECK.x0 + 0.15, CAFE_DECK.z1 - 0.15, 0.2);
  run(CAFE_DECK.x0 + 0.15, CAFE_DECK.z1 - 0.15, CAFE_DECK.x1 - 0.15, CAFE_DECK.z1 - 0.15, 0.2);
  run(CAFE_DECK.x1 - 0.15, 1.1, CAFE_DECK.x1 - 0.15, CAFE_DECK.z1 - 0.15, 0.2);
  run(0.4, -1.0, 2.7, -1.0, 0.3);
  for (const [x, z, r] of [
    [CARD_TABLE.x, CARD_TABLE.z, CARD_TABLE.r],
    [CARD_TABLE.x - CARD_TABLE.chair, CARD_TABLE.z, 0.24],
    [CARD_TABLE.x + CARD_TABLE.chair, CARD_TABLE.z, 0.24],
    [-3.1, 2.95, 0.4],
    [-3.88, 2.95, 0.22],
    [-2.32, 2.95, 0.22],
    [-2.5, -0.88, 0.28],
    [3.35, 0.35, 0.32],
    [3.3, 3.45, 0.26],
  ])
    out.push({ ...ahead(CAFE, z, x), r });
  for (const l of LOGS) out.push(...wall(l, -0.75, 0.75, 0, 0.26));
  for (const b of BENCHES) out.push(...wall(b, -0.6, 0.6, -0.1, 0.3));
  out.push(...wall(SWING, -0.75, 0.75, 0, 0.12));
  for (let i = 1; i < BROOK.length; i++)
    for (let k = 0; k < 4; k++) {
      const c = { x: lerp(BROOK[i - 1].x, BROOK[i].x, k / 4), z: lerp(BROOK[i - 1].z, BROOK[i].z, k / 4), r: 0.55 };
      if (Math.abs(local(BRIDGE, c).side) > BRIDGE.half + 0.75) out.push(c);
    }
  return out;
}

/** How close to the edge one may walk, and how wide a body is. */
export const RIM = 1.3;
export const BODY = 0.3;

/** Moves a point out of obstacles and back from the edge; walking into something slides along it. */
export function settle(p: Point, blocks: readonly Circle[]): Point {
  let { x, z } = p;
  for (let pass = 0; pass < 3; pass++) {
    for (const b of blocks) {
      const dx = x - b.x;
      const dz = z - b.z;
      const min = b.r + BODY;
      if (Math.abs(dx) >= min || Math.abs(dz) >= min) continue;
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
    if (d <= max) continue;
    const pier = local(DOCK, { x, z });
    if (Math.abs(pier.side) < PIER.half && pier.along > 0) ({ x, z } = ahead(DOCK, Math.min(pier.along, PIER.to - 0.35), clamp(pier.side, 0.3 - PIER.half, PIER.half - 0.3)));
    else {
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
export function freePoint(rnd: () => number, blocks: readonly Circle[], margin = 0.4, reach = 28, around: Point = { x: 0, z: 0 }): Point {
  for (let i = 0; i < 80; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * reach;
    const p = { x: around.x + Math.sin(a) * d, z: around.z + Math.cos(a) * d };
    if (isFree(p, blocks, margin)) return p;
  }
  return { x: PLAZA.x + 2, z: PLAZA.z + 1 };
}
