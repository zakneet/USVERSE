/**
 * How animals move. As with people, a pose is a row of numbers: angles in
 * radians, places in metres of a cat (a bigger animal stretches them), measured
 * from where each part is while standing.
 */
export const PAWS = ['fl', 'fr', 'bl', 'br'] as const;
export type Paw = (typeof PAWS)[number];
const TRUNK = ['hx', 'hy', 'hz', 'hp', 'ht', 'hr', 'sp', 'st', 'sr', 'np', 'nt', 'nr', 'dp', 'dt', 'dr'] as const;
const FACE = ['jaw', 'earL', 'earR', 'lid', 'ex', 'ey', 'tp', 'tc', 'ty', 'tw', 'breath', 'tuckF', 'tuckB'] as const;
export const CHANNELS = [...TRUNK, ...FACE, ...PAWS.flatMap((n) => (['x', 'y', 'z', 'p', 'k'] as const).map((c) => `${n}${c}` as const))] as const;
export type Channel = (typeof CHANNELS)[number];
export const N = CHANNELS.length;
export const C = Object.fromEntries(CHANNELS.map((c, i) => [c, i])) as Record<Channel, number>;
export type Pose = Float32Array;

const { PI, sin, cos, abs, max, min } = Math;
const TAU = PI * 2;
export const smooth = (x: number, a = 0, b = 1) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (t: number, a: number, b: number, c: number, d: number) => smooth(t, a, b) * (1 - smooth(t, c, d));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Little pulses that come at uneven times: an ear that twitches, a tail that flicks. */
const now = (t: number, every: number, seed: number, long = 0.35) => {
  const k = Math.floor(t / every);
  const h = abs(sin(k * 91.7 + seed * 37.1)) * (every - long);
  const u = (t - k * every - h) / long;
  return u > 0 && u < 1 ? sin(u * PI) : 0;
};

export type BeastContext = { dog?: boolean; /** Something in the mouth. */ mouth?: boolean; /** Leaning into a turn. */ lean?: number };
type Draw = (p: Pose, t: number, c: BeastContext) => void;

export function put(p: Pose, v: Partial<Record<Channel, number>>) {
  for (const k in v) p[C[k as Channel]] = v[k as Channel]!;
}
export function paw(p: Pose, n: Paw, x: number, y: number, z: number, tip = 0, flat = 0) {
  const at = C[`${n}x`];
  p[at] = n[1] === 'l' ? x : -x;
  p[at + 1] = y;
  p[at + 2] = z;
  p[at + 3] = tip;
  p[at + 4] = flat;
}

/** Tails talk: cats swish slowly, dogs wag. */
function tail(p: Pose, t: number, { dog }: BeastContext, joy = 0) {
  if (dog) put(p, { tp: 0.25 + joy * 0.2, tc: 0, ty: sin(t * (5 + joy * 10)) * (0.1 + joy * 0.2), tw: 0.5 });
  else put(p, { tp: 0.1 + joy * 0.75, tc: -0.12 - joy * 0.22, ty: sin(t * 1.1) * 0.13 * (1 - joy) + now(t, 5.3, 2, 0.7) * 0.25 + sin(t * 26) * 0.025 * joy, tw: 0.9 });
}
function ears(p: Pose, t: number, back = 0) {
  put(p, { earL: back + now(t, 4.1, 1, 0.3) * 0.5, earR: back + now(t, 5.7, 3, 0.3) * 0.5 });
}

// ─────────────────────────────── going somewhere
/** Metres covered while every paw takes one step. */
export const stride = (v: number, dog = false) => (0.34 + 0.21 * v + max(0, v - 2.5) * 0.13) * (dog ? 1.12 : 1);
/** When each paw steps, for walking, trotting and galloping. */
const BEATS: Record<Paw, [number, number, number]> = { bl: [0, 0, 0], fl: [0.25, 0.5, 0.5], br: [0.5, 0.5, 0.12], fr: [0.75, 1, 0.64] };

export function gait(p: Pose, v: number, phase: number, t: number, c: BeastContext) {
  const trot = smooth(v, 0.9, 1.5);
  const run = smooth(v, 2.6, 3.4);
  const go = smooth(v, 0.02, 0.35);
  const duty = mix(mix(0.64, 0.5, trot), 0.3, run);
  const L = stride(v) * duty * 0.5;
  p.fill(0);
  const flex = cos((phase + 0.04) * TAU) * run;
  for (const n of PAWS) {
    const b = BEATS[n];
    const f = (phase + 1 - mix(mix(b[0], b[1], trot), b[2], run) + 1) % 1;
    const front = n[0] === 'f';
    let y = 0;
    let z: number;
    let tip = 0;
    let flat = 0;
    if (f < duty) {
      const k = f / duty;
      z = L * (1 - 2 * k);
      tip = 0.5 * smooth(k, 0.7, 1);
      flat = -0.25 * smooth(k, 0.6, 1);
    } else {
      const k = (f - duty) / (1 - duty);
      z = -L + 2 * L * (k - (sin(k * TAU) / TAU) * 0.8);
      const up = sin(PI * k ** 0.8);
      y = up * (0.032 + 0.018 * v);
      tip = up * (front ? 1.15 : 0.8) + 0.5 * (1 - smooth(k, 0, 0.3));
      flat = up * 0.4;
    }
    // While running the paws reach further ahead than behind.
    paw(p, n, -0.008 * trot - 0.01 * run, y * go, z * go + (front ? 0.02 : 0.035) * run, tip * go, flat * go);
  }
  const two = phase * TAU * 2;
  put(p, {
    hx: sin(phase * TAU) * 0.006 * go * (1 - run),
    hy: (-0.008 - 0.02 * run + cos(two + 0.6) * mix(0.003, 0.009, trot) * (1 - run) - sin((phase + 0.1) * TAU) * 0.032 * run) * go,
    hp: (-0.2 * flex + sin((phase + 0.02) * TAU) * 0.13 * run + cos(two) * 0.012 * trot) * go,
    ht: sin(phase * TAU) * 0.06 * go * (1 - run),
    hr: cos(phase * TAU) * 0.045 * go * (1 - run) + (c.lean ?? 0) * 0.35,
    sp: 0.34 * flex * go,
    st: -sin(phase * TAU) * 0.1 * go * (1 - run),
    np: (-0.1 * flex - sin((phase + 0.02) * TAU) * 0.1 * run + 0.1 * run + cos(two + 1) * 0.03 * (1 - run)) * go,
    dp: -0.02 * run,
    dt: (c.lean ?? 0) * -0.3,
    jaw: c.dog ? 0.25 * trot + 0.35 * run : 0,
    breath: sin(t * 5),
  });
  tail(p, t, c);
  if (c.dog) p[C.tp] = mix(0.35, -0.15, run);
  else put(p, { tp: mix(0.55, -0.25, trot * 0.5 + run * 0.5), tc: mix(-0.12, -0.3, run), ty: sin(phase * TAU) * 0.08 });
  const lag = c.dog ? cos(two - 0.8) * 0.16 * (trot + run) : -0.3 * run;
  put(p, { earL: lag, earR: lag });
}

export const idle: Draw = (p, t, c) => {
  p.fill(0);
  const look = smooth(sin(t * 0.37 + 1), 0.25, 0.7) - smooth(sin(t * 0.37 + 1), -0.25, -0.7);
  put(p, {
    hx: sin(t * 0.6) * 0.004,
    hy: sin(t * 1.9) * 0.0012 - 0.004,
    nt: look * 0.4,
    dt: look * 0.2,
    dr: sin(t * 0.5) * 0.06,
    np: sin(t * 0.43) * 0.05,
    jaw: c.dog ? 0.3 + sin(t * 9) * 0.06 : 0,
    breath: sin(t * (c.dog ? 9 : 2.2)),
    lid: 0.05,
  });
  tail(p, t, c);
  ears(p, t);
};

// ─────────────────────────────── the other things animals do
const sit: Draw = (p, t, c) => {
  p.fill(0);
  const look = smooth(sin(t * 0.31), 0.3, 0.75) - smooth(sin(t * 0.31), -0.3, -0.75);
  put(p, {
    hy: -0.166,
    hz: 0.075,
    hp: -0.7,
    sp: 0.06,
    np: 0.42,
    dp: 0.24,
    nt: look * 0.45,
    dt: look * 0.2,
    dr: sin(t * 0.6) * 0.09,
    breath: sin(t * (c.dog ? 9 : 2)),
    jaw: c.dog ? 0.42 + sin(t * 9) * 0.07 : 0,
    lid: 0.06,
  });
  paw(p, 'fl', -0.014, 0, 0.0);
  paw(p, 'fr', -0.014, 0, 0.0);
  paw(p, 'bl', 0.018, 0, 0.155, 0, 1.12);
  paw(p, 'br', 0.018, 0, 0.155, 0, 1.12);
  if (c.dog) put(p, { tp: 0.55, tc: -0.32, ty: sin(t * 8) * 0.16, tw: 0.3 });
  else put(p, { tp: 0.52, tc: -0.46, ty: 0.5 + sin(t * 0.9) * 0.08 + now(t, 3.3, 5, 0.5) * 0.12, tw: 0.4 });
  ears(p, t);
};

const lie: Draw = (p, t, c) => {
  p.fill(0);
  put(p, { hy: -0.163, hp: -0.1, sp: 0.02, np: 0.02, dp: 0.06, nt: sin(t * 0.33) * 0.35, breath: sin(t * 1.8) * 1.4, lid: 0.14 + 0.8 * bump(t % 9, 5, 5.8, 7.4, 8.2), jaw: c.dog ? 0.25 : 0 });
  paw(p, 'fl', -0.01, -0.008, 0.045);
  paw(p, 'fr', -0.01, -0.008, 0.045);
  paw(p, 'bl', 0.026, -0.002, 0.12, 0, 1.25);
  paw(p, 'br', 0.026, -0.002, 0.12, 0, 1.25);
  if (c.dog) put(p, { tp: -0.1, tc: -0.36, ty: 0.12 + sin(t * 5) * 0.1 });
  else put(p, { tp: -0.32, tc: -0.44, ty: 0.42 + sin(t * 0.8) * 0.1 });
  ears(p, t);
};

/** Rolled up on one side, nose to tail. */
const sleep: Draw = (p, t, c) => {
  p.fill(0);
  const b = sin(t * 1.25);
  put(p, { hy: -0.183 + b * 0.0015, hz: 0.03, hr: 1.34, sp: 1.12, np: 0.8, dp: 0.3, nr: -0.25, dr: -0.42, breath: b * 2.4, lid: 1, tuckF: 1, tuckB: 1, earL: now(t, 7, 4, 0.25) * 0.4 });
  paw(p, 'fl', -0.006, 0.1, 0.03, 1.1);
  paw(p, 'fr', -0.006, 0.092, 0.045, 1.1);
  paw(p, 'bl', 0, 0.12, 0.16, 0.2, 0.9);
  paw(p, 'br', 0, 0.112, 0.175, 0.2, 0.9);
  put(p, { tp: -1.25, tc: c.dog ? -0.5 : -0.52, ty: 0, tw: 0 });
};

const eat: Draw = (p, t, c) => {
  p.fill(0);
  const m = sin(t * 11);
  put(p, { hy: -0.012, hz: -0.01, hp: 0.33, sp: 0.1, np: 0.62, dp: 0.18 + m * 0.03, jaw: 0.3 + m * 0.3, breath: sin(t * 3), lid: 0.35, earL: 0.15, earR: 0.15 });
  paw(p, 'fl', 0.006, 0, 0.03);
  paw(p, 'fr', 0.006, 0, 0.03);
  tail(p, t, c, c.dog ? 0.7 : 0.1);
};

const happy: Draw = (p, t, c) => {
  if (c.dog) {
    // All of him wags.
    idle(p, t, c);
    const hop = abs(sin(t * 7.5));
    put(p, {
      ht: sin(t * 15) * 0.13,
      st: -sin(t * 15) * 0.2,
      nt: sin(t * 15) * 0.1,
      hy: -0.018 + hop * 0.02,
      hp: -0.05 + 0.06 * hop,
      np: -0.1,
      dp: 0.04,
      dr: sin(t * 3) * 0.16,
      jaw: 0.7,
      lid: 0.3,
      earL: 0.25,
      earR: 0.25,
    });
    tail(p, t, c, 1);
    return;
  }
  // Rubs her cheek against you, tail up like a question mark.
  idle(p, t, c);
  const s = sin(t * 1.9);
  put(p, { hx: s * 0.02, hr: -s * 0.12, st: s * 0.22, nt: s * 0.3, nr: s * 0.2, dr: s * 0.45, np: -0.14, dp: 0.16, lid: 0.88, earL: 0.2, earR: 0.2, breath: sin(t * 24) * 0.4 });
  tail(p, t, c, 1);
  p[C.tc] = -0.3 + sin(t * 1.9) * 0.08;
};

const beg: Draw = (p, t, c) => {
  sit(p, t, c);
  const w = sin(t * 7) * 0.03;
  put(p, { hp: -1.24, hy: -0.158, hz: 0.05, np: 0.62, dp: 0.5, tuckF: 1, jaw: c.dog ? 0.6 : 0.12, lid: 0 });
  paw(p, 'fl', -0.012, 0.1 + w, 0.05, 1.1);
  paw(p, 'fr', -0.012, 0.1 - w, 0.05, 1.1);
  paw(p, 'bl', 0.024, 0, 0.13, 0, 1.12);
  paw(p, 'br', 0.024, 0, 0.13, 0, 1.12);
};

/** A paw for you. */
const shake: Draw = (p, t, c) => {
  sit(p, t, c);
  const u = smooth(t, 0, 0.3);
  put(p, { hr: 0.07 * u, sr: 0.1 * u, nt: -0.1, dr: -0.2 * u });
  paw(p, 'fr', -0.004, (0.16 + sin(t * 6) * 0.012) * u, 0.115 * u, -0.5 * u);
};

/** Front down, back up: come and play! */
const play: Draw = (p, t, c) => {
  p.fill(0);
  const hop = max(0, sin(t * 5.2)) ** 2;
  put(p, { hy: -0.004 + hop * 0.03, hp: 0.5 - hop * 0.12, sp: -0.12, np: -0.42, dp: -0.1, dr: sin(t * 2.6) * 0.2, jaw: c.dog ? 0.85 : 0.2, breath: sin(t * 9), ht: sin(t * 5.2) * 0.1 });
  paw(p, 'fl', 0.022, 0, 0.075);
  paw(p, 'fr', 0.022, 0, 0.075);
  tail(p, t, c, 1);
  ears(p, t, c.dog ? 0 : -0.1);
};

const stretch: Draw = (p, t, c) => {
  play(p, 0, c);
  const u = bump(t, 0, 0.7, 1.7, 2.5);
  for (let i = 0; i < N; i++) p[i] *= u;
  put(p, { jaw: bump(t, 0.5, 0.9, 1.4, 1.8) * 1.1, lid: bump(t, 0.4, 0.8, 1.6, 2.1), np: -0.3 * u, sp: -0.16 * u });
  paw(p, 'fl', 0.012 * u, 0, 0.1 * u);
  paw(p, 'fr', 0.012 * u, 0, 0.1 * u);
  tail(p, t, c, 0.5);
};

/** On the back, for a belly rub. */
const roll: Draw = (p, t, c) => {
  p.fill(0);
  const u = smooth(t, 0, 0.55);
  const s = sin(t * 2.4);
  put(p, {
    hy: -0.178 * u,
    hr: (PI * 0.94 + s * 0.12) * u,
    st: s * 0.24 * u,
    sr: s * -0.12 * u,
    np: -0.5 * u,
    nt: -s * 0.3 * u,
    dr: s * 0.3 * u,
    lid: 0.55,
    jaw: c.dog ? 0.7 : 0.15,
    tuckF: 1,
    tuckB: 1,
    breath: sin(t * 3),
  });
  paw(p, 'fl', 0.01, 0.075 + sin(t * 5) * 0.02, 0.0, 1.2);
  paw(p, 'fr', 0.01, 0.075 - sin(t * 5) * 0.02, 0.01, 1.2);
  paw(p, 'bl', 0.03, 0.07 + s * 0.015, 0.03, 0.3, 0.6);
  paw(p, 'br', 0.03, 0.07 - s * 0.015, 0.03, 0.3, 0.6);
  put(p, { tp: 0, tc: -0.3, ty: sin(t * (c.dog ? 9 : 1.6)) * 0.3 });
};

/** Cats lick a paw, dogs scratch an ear. */
const groom: Draw = (p, t, c) => {
  sit(p, t, c);
  if (c.dog) {
    const k = sin(t * 34) * bump(t % 3, 0, 0.3, 2, 2.4);
    const on = bump(t % 3, 0, 0.3, 2, 2.4);
    put(p, { hr: 0.2 * on, sr: 0.2 * on, dr: -0.42 * on, nt: -0.3 * on, lid: 0.7 * on, st: -0.16 * on });
    paw(p, 'br', 0.05 * on, 0.21 * on + k * 0.02, 0.16 + 0.05 * on, 0.4 * on, 0.35 * on + 1.12 * (1 - on));
    return;
  }
  const lick = sin(t * 7);
  put(p, { np: 0.62, dp: 0.42 + lick * 0.08, nt: -0.12, dr: 0.14, jaw: 0.35 + lick * 0.2, lid: 0.82 });
  paw(p, 'fr', -0.034, 0.17 + lick * 0.006, 0.058, 1.1);
};

const wet: Draw = (p, t, c) => {
  idle(p, t, c);
  const k = bump(t, 0, 0.12, 0.75, 1.05);
  put(p, {
    hr: sin(t * 42 - 1.4) * 0.3 * k,
    sr: sin(t * 42 - 0.7) * 0.36 * k,
    nr: sin(t * 42) * 0.4 * k,
    dr: sin(t * 42) * 0.35 * k,
    lid: k,
    earL: sin(t * 42) * 0.9 * k,
    earR: -sin(t * 42) * 0.9 * k,
    hy: -0.02 * k,
  });
};

const air: Draw = (p, t, c) => {
  p.fill(0);
  const u = smooth(t, 0, 0.35);
  put(p, { hp: mix(-0.3, 0.16, u), sp: mix(-0.12, 0.1, u), np: mix(0.1, -0.2, u), tuckF: 1, tuckB: 1, earL: -0.35, earR: -0.35 });
  paw(p, 'fl', 0, mix(0.05, 0.02, u), mix(0.1, 0.075, u), mix(0.9, 0.2, u));
  paw(p, 'fr', 0, mix(0.06, 0.01, u), mix(0.08, 0.085, u), mix(0.9, 0.2, u));
  paw(p, 'bl', 0, mix(0.0, 0.05, u), mix(-0.09, 0.05, u), 0.6, mix(-0.4, 0.5, u));
  paw(p, 'br', 0, mix(0.01, 0.05, u), mix(-0.1, 0.05, u), 0.6, mix(-0.4, 0.5, u));
  if (c.dog) put(p, { tp: 0.3, jaw: 0.5 });
  else put(p, { tp: -0.1, tc: -0.25 });
};

/** At the wheel of a small plane. */
const pilot: Draw = (p, t, c) => {
  sit(p, t, c);
  const lean = c.lean ?? 0;
  put(p, {
    hp: -1.05,
    hy: -0.16,
    np: 0.62,
    dp: 0.36,
    nt: lean * -0.3,
    dt: 0,
    hr: lean * 0.16,
    dr: lean * 0.2,
    lid: 0.12,
    tuckF: 1,
    jaw: c.dog ? 0.7 : 0,
    earL: 0.25 + sin(t * 17) * 0.08,
    earR: 0.25 + sin(t * 19) * 0.08,
  });
  paw(p, 'fl', 0.004, 0.075 + lean * 0.02, 0.075, 0.7);
  paw(p, 'fr', 0.004, 0.075 - lean * 0.02, 0.075, 0.7);
};

/** Ready to jump: low, eyes on it, hindquarters wiggling. */
const stalk: Draw = (p, t, c) => {
  p.fill(0);
  put(p, { hy: -0.085, hp: -0.03, hx: sin(t * 13) * 0.008, hr: sin(t * 13) * 0.05, np: 0.06, dp: -0.04, lid: 0, earL: -0.12, earR: -0.12 });
  paw(p, 'fl', 0, 0, 0.03);
  paw(p, 'fr', 0, 0, 0.03);
  paw(p, 'bl', 0, 0, 0.06, 0, 0.5);
  paw(p, 'br', 0, 0, 0.06, 0, 0.5);
  if (c.dog) tail(p, t, c, 0.6);
  else put(p, { tp: -0.2, tc: -0.3, ty: sin(t * 5) * 0.2, tw: 1.2 });
};

export const MOVES = { sit, lie, sleep, eat, happy, beg, shake, play, stretch, roll, groom, wet, air, pilot, stalk } as const;
export type BeastMove = keyof typeof MOVES;
