import { arm, C, FOOT, hands, leg, put, type Pose, type Side, stand } from './pose';

/**
 * Everything a person can do, as drawings of a pose for a moment `t` (seconds
 * since it began). Blending from one to the next happens in `Mover`.
 */
const { PI, sin, cos, abs, max, min } = Math;
const TAU = PI * 2;
export const smooth = (x: number, a = 0, b = 1) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (t: number, a: number, b: number, c: number, d: number) => smooth(t, a, b) * (1 - smooth(t, c, d));

export type MoveContext = {
  /** Seat height for sitting, metres above the feet's ground. */
  seat?: number;
  /** The partner's side for hugs and hands: who reaches over the shoulders. */
  over?: boolean;
  /** Seconds a beat lasts when there is music. */
  beat?: number;
  /** A place to reach, in the person's own frame. */
  at?: [number, number, number];
  wide?: number;
  strength?: number;
};
type Draw = (p: Pose, t: number, c: MoveContext) => void;

// ─────────────────────────────── going somewhere
const JOG = 2.1;
/** Metres covered by a full pair of steps at a given speed. */
export const stride = (v: number) => 0.62 + 0.36 * v + (v > JOG ? (v - JOG) * 0.12 : 0);

/** Walking and running: `phase` 0..1 is one pair of steps. The feet stay put on the ground while they carry. */
export function gait(p: Pose, v: number, phase: number, wide = 0) {
  const run = smooth(v, 1.7, 3.0);
  const go = smooth(v, 0.02, 0.5);
  const duty = 0.62 - 0.27 * run;
  const L = stride(v);
  const reach = L * duty * 0.5;
  const a = phase * TAU;
  stand(p, wide);
  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? 1 : -1;
    const f = (phase + (side === 'L' ? 0 : 0.5)) % 1;
    let z: number;
    let y = 0;
    let pitch: number;
    if (f < duty) {
      const k = f / duty;
      z = reach * (1 - 2 * k);
      pitch = -0.32 * (1 - run * 0.7) * (1 - smooth(k, 0, 0.16)) + (0.62 + 0.25 * run) * smooth(k, 0.62, 1);
    } else {
      const k = (f - duty) / (1 - duty);
      z = -reach + 2 * reach * (k - (sin(k * TAU) / TAU) * 0.75);
      y = sin(PI * k ** 0.85) * (0.055 + 0.03 * v * (1 - run) + 0.2 * run) * go;
      pitch = (0.62 + 0.25 * run) * (1 - smooth(k, 0.15, 0.7)) + 0.5 * run * bump(k, 0, 0.25, 0.3, 0.8) - 0.32 * (1 - run * 0.7) * smooth(k, 0.6, 1);
    }
    leg(p, side, { x: s * FOOT * (1 - 0.42 * smooth(v, 0.6, 3)), y, z: z * go + 0.02 * run, p: pitch * go, t: s * 0.09, o: 0.05, e: max(0, pitch) * go * (f < duty ? 0.95 : 0.3) });
    // Arms go against the legs.
    const back = cos(a + (side === 'L' ? 0 : PI));
    arm(p, side, {
      s: (0.04 - back * (0.42 + 0.34 * run)) * go + 0.04,
      l: 0.12 + wide * (1 - run * 0.4) + 0.12 * run,
      t: 0.1 + 0.42 * run,
      b: 0.28 + 0.26 * go - 0.18 * back * go + 1.12 * run,
      p: 0.3,
    });
  }
  const c2 = cos(a * 2);
  put(p, {
    hx: cos(a - duty * PI) * 0.022 * go * (1 - run * 0.5),
    hy: (-0.022 - 0.017 * c2 * (1 - run) + run * (-0.045 + 0.05 * cos(a * 2 - PI * 0.36))) * go,
    hz: 0.01 * run,
    ht: -0.17 * cos(a) * go,
    hr: 0.055 * cos(a - duty * PI) * go,
    hp: (0.03 + 0.1 * run) * go,
    sp: (0.03 + 0.12 * run) * go,
    st: 0.34 * cos(a) * go,
    sr: -0.05 * cos(a - duty * PI) * go,
    np: (-0.03 - 0.17 * run + 0.018 * c2) * go,
    nt: -0.17 * cos(a) * go,
    smile: 0.4 + 0.25 * run,
    open: 0.12 * run,
  });
}

/** Breathing, shifting weight, looking around: nobody stands like a statue. */
export const idle: Draw = (p, t, { wide = 0 }) => {
  stand(p, wide);
  const shift = sin(t * 0.55) * 0.7 + sin(t * 0.23 + 1) * 0.3;
  const breath = sin(t * 1.7);
  put(p, {
    breath,
    hx: shift * 0.022,
    hy: -0.006 - abs(shift) * 0.004,
    hr: shift * 0.045,
    sr: -shift * 0.06,
    sp: 0.02 + breath * 0.012,
    nt: sin(t * 0.37) * 0.16 + sin(t * 0.91) * 0.05,
    np: sin(t * 0.53 + 2) * 0.04,
    nr: shift * 0.03,
  });
  arm(p, 'L', { s: 0.04 + sin(t * 0.8) * 0.03, l: 0.14 + wide + breath * 0.012, b: 0.3 + sin(t * 0.6) * 0.05 });
  arm(p, 'R', { s: 0.05 - sin(t * 0.7) * 0.03, l: 0.14 + wide + breath * 0.012, b: 0.32 - sin(t * 0.5) * 0.05 });
};

/** In the air: up first, then arms out for the landing. */
export const air: Draw = (p, t, { wide = 0, strength = 1 }) => {
  stand(p, wide);
  const up = strength;
  put(p, { hy: 0, hp: 0.08, sp: 0.05 * up, np: -0.1 * up, smile: 0.7, open: 0.3, up: 0.5 });
  leg(p, 'L', { y: 0.2, z: 0.1, p: 0.5, o: 0.2 });
  leg(p, 'R', { y: 0.12, z: -0.12, p: 0.8, o: 0.2 });
  arm(p, 'L', { s: 0.2, l: 0.9 + 0.4 * (1 - up) + sin(t * 9) * 0.06, b: 0.7, t: 0.3 });
  arm(p, 'R', { s: 0.2, l: 0.9 + 0.4 * (1 - up) - sin(t * 9) * 0.06, b: 0.7, t: 0.3 });
};

// ─────────────────────────────── together
const wave: Draw = (p, t, c) => {
  idle(p, t, c);
  arm(p, 'R', { s: 0.25, l: 2.05, t: 1.45, b: 0.95 + 0.42 * sin(t * 9), p: -0.6, w: 0.1 * sin(t * 9 - 0.8) });
  put(p, { sr: 0.08, nr: 0.12, hx: -0.015, smile: 1, glad: 0.3, open: 0.35, up: 0.5 });
};

const hug: Draw = (p, t, { over = true, wide = 0 }) => {
  stand(p, wide);
  const sway = sin(t * 1.1);
  const squeeze = 0.5 + 0.5 * sin(t * 2.1);
  put(p, {
    hz: 0.035,
    hp: 0.05,
    sp: 0.13 + squeeze * 0.015,
    hx: sway * 0.02,
    hr: sway * 0.03,
    sr: sway * 0.02,
    nt: over ? 0.42 : -0.5,
    nr: over ? -0.24 : 0.34,
    np: 0.12,
    smile: 0.9,
    glad: 0.95,
    up: 0.25,
    breath: sin(t * 1.7),
  });
  if (over) {
    arm(p, 'L', { k: 1, x: -0.02, y: 1.16 + squeeze * 0.01, z: 0.47, e: 1.25, p: 0.9, w: 0.55 });
    arm(p, 'R', { k: 1, x: 0.05, y: 1.05 - squeeze * 0.01, z: 0.47, e: 1.15, p: 0.9, w: 0.55 });
  } else {
    arm(p, 'L', { k: 1, x: 0.0, y: 0.9 + squeeze * 0.01, z: 0.46, e: 0.9, p: 0.8, w: 0.55 });
    arm(p, 'R', { k: 1, x: 0.0, y: 0.99, z: 0.46, e: 0.95, p: 0.8, w: 0.55 });
  }
  leg(p, 'L', { z: 0.05 });
  leg(p, 'R', { z: -0.03, ...(over ? {} : { p: 0.35, e: 0.35 }) });
};

/** Arms open: an invitation, until the other one opens theirs too. */
const openArms: Draw = (p, t, c) => {
  idle(p, t, c);
  const b = sin(t * 3.2) * 0.05;
  arm(p, 'L', { s: 0.75 + b, l: 0.95, t: 0.35, b: 0.45, p: -0.5 });
  arm(p, 'R', { s: 0.75 + b, l: 0.95, t: 0.35, b: 0.45, p: -0.5 });
  put(p, { sp: -0.03, np: -0.04, nr: 0.1, smile: 1, glad: 0.28, up: 0.6, open: 0.25 });
};

const kiss: Draw = (p, t, { over = true, wide = 0 }) => {
  stand(p, wide);
  const lean = smooth(t, 0, 0.5);
  put(p, { hz: 0.03 * lean, hp: 0.07 * lean, sp: 0.16 * lean, np: -0.1 * lean, nr: over ? 0.2 : -0.2, nt: 0, kiss: lean, glad: 0, lid: 1 * lean, smile: 0.2, up: 0.3 });
  if (over) {
    arm(p, 'L', { k: 1, x: 0.15, y: 0.98, z: 0.33, e: 0.9, p: 0.5 });
    arm(p, 'R', { k: 1, x: -0.15, y: 0.98, z: 0.33, e: 0.9, p: 0.5 });
  } else {
    arm(p, 'L', { k: 1, x: 0.12, y: 1.18, z: 0.33, e: 0.9, p: 0.5 });
    arm(p, 'R', { k: 1, x: -0.12, y: 1.18, z: 0.33, e: 0.9, p: 0.5 });
    // The famous foot.
    const up = smooth(t, 0.35, 0.8);
    leg(p, 'R', { y: 0.3 * up, z: -0.3 * up, p: 1.25 * up, e: 0.2 * up });
    leg(p, 'L', { p: 0.3 * up, e: 0.3 * up });
    put(p, { hy: 0.02 * up });
  }
};

const blowKiss: Draw = (p, t, c) => {
  idle(p, t, c);
  const u = t % 2.4;
  const go = smooth(u, 0.75, 1.15);
  arm(p, 'R', { k: 1, x: -0.09 - 0.06 * go, y: 1.245 - 0.03 * go, z: 0.25 + 0.19 * go, e: 0.7, p: 1.6 - 1.0 * go, w: -0.5 * go });
  put(p, {
    kiss: bump(u, 0.1, 0.35, 0.7, 0.95),
    sp: 0.08 * bump(u, 0.6, 0.9, 1.3, 1.9),
    np: -0.06,
    nr: 0.08,
    smile: 0.5 + go * 0.5,
    glad: 0.28,
    up: 0.4,
    winkL: bump(u, 1.1, 1.2, 1.55, 1.75),
    hx: 0.015,
  });
};

// ─────────────────────────────── dancing
const beatOf = (t: number, c: MoveContext) => t / (c.beat ?? 0.536);
const groove: Draw = (p, t, c) => {
  const b = beatOf(t, c);
  const side = sin(b * PI);
  const bob = abs(sin(b * PI));
  stand(p, c.wide);
  put(p, {
    hx: side * 0.085,
    hy: -0.055 + bob * 0.045,
    hr: side * 0.12,
    ht: side * 0.18,
    sr: -side * 0.17,
    st: -side * 0.32,
    sp: 0.06,
    np: 0.1 * cos(b * TAU),
    nr: side * 0.13,
    smile: 1,
    open: 0.3,
    glad: 0.25,
  });
  const l = max(0, side);
  const r = max(0, -side);
  leg(p, 'L', { x: 0.13 - r * 0.05, y: 0.05 * smooth(r, 0.5, 1), p: 0.55 * r, e: 0.5 * r, o: 0.25 });
  leg(p, 'R', { x: -0.13 + l * 0.05, y: 0.05 * smooth(l, 0.5, 1), p: 0.55 * l, e: 0.5 * l, o: 0.25 });
  arm(p, 'L', { s: 0.55 + side * 0.45, l: 0.42, b: 1.65 - side * 0.3, t: 0.1, p: 0.5 });
  arm(p, 'R', { s: 0.55 - side * 0.45, l: 0.42, b: 1.65 + side * 0.3, t: 0.1, p: 0.5 });
};
const twist: Draw = (p, t, c) => {
  const b = beatOf(t, c);
  const k = sin(b * TAU);
  const low = 0.5 - 0.5 * cos((b / 8) * TAU);
  stand(p, c.wide);
  put(p, { ht: k * 0.5, st: -k * 0.85, hy: -0.06 - low * 0.14, hx: 0.03 * sin(b * PI), sp: 0.12 + low * 0.1, np: -0.08, nt: k * 0.3, smile: 1, open: 0.45, glad: 0.18, up: 0.4 });
  leg(p, 'L', { x: 0.14, z: 0.03, p: 0.4, e: 0.4, t: 0.15 + k * 0.45, o: 0.25 });
  leg(p, 'R', { x: -0.14, z: -0.03, p: 0.4, e: 0.4, t: -0.15 + k * 0.45, o: 0.25 });
  arm(p, 'L', { s: 0.5 - k * 0.6, l: 0.5, b: 1.5 });
  arm(p, 'R', { s: 0.5 + k * 0.6, l: 0.5, b: 1.5 });
};
const disco: Draw = (p, t, c) => {
  const b = beatOf(t, c);
  const up = 0.5 + 0.5 * cos(b * PI);
  const k = smooth(up, 0.15, 0.85);
  const bob = abs(sin(b * PI));
  stand(p, c.wide);
  put(p, {
    hx: 0.05 - 0.09 * k,
    hy: -0.03 - 0.02 * bob,
    hr: 0.09 - 0.18 * k,
    sr: -0.1 + 0.24 * k,
    st: 0.25 - 0.5 * k,
    nt: 0.25 - 0.6 * k,
    np: 0.1 - 0.32 * k,
    smile: 1,
    open: 0.35,
    glad: 0.22,
    up: 0.4,
  });
  leg(p, 'L', { x: 0.17, t: 0.35, o: 0.3, p: 0.35 * k, e: 0.35 * k });
  leg(p, 'R', { x: -0.17, t: -0.3, o: 0.3 });
  arm(p, 'R', { k: 1, x: 0.12 - 0.62 * k, y: 0.72 + 0.93 * k, z: 0.26 - 0.1 * k, e: 1, p: 0.4 });
  arm(p, 'L', { k: 1, x: 0.21 + (c.wide ?? 0) * 0.4, y: 0.88, z: 0.02, e: 1.5, p: 0.3 });
};
const hop: Draw = (p, t, c) => {
  const b = beatOf(t, c);
  const f = b % 1;
  const y = 4 * f * (1 - f);
  const s = sin(b * PI) >= 0 ? 1 : -1;
  stand(p, c.wide);
  const squat = 1 - smooth(y, 0, 0.45);
  put(p, { hy: 0.17 * y - 0.09 * squat, sr: 0.09 * s * y, nr: -0.1 * s * y, sp: 0.1 * squat, smile: 1, open: 0.7, glad: 0.7, up: 0.7 });
  leg(p, 'L', { x: 0.12, y: 0.17 * y, p: 0.8 * smooth(y, 0, 0.3), e: 0.3, o: 0.2 });
  leg(p, 'R', { x: -0.12, y: 0.17 * y, p: 0.8 * smooth(y, 0, 0.3), e: 0.3, o: 0.2 });
  arm(p, 'L', { s: 0.2, l: 2.35 + 0.25 * y, b: 0.55 + 0.4 * (1 - y), t: 1.2 });
  arm(p, 'R', { s: 0.2, l: 2.35 + 0.25 * y, b: 0.55 + 0.4 * (1 - y), t: 1.2 });
};
const DANCES = [groove, disco, twist, hop];
const dance: Draw = (p, t, c) => DANCES[Math.floor(beatOf(t, c) / 8) % DANCES.length](p, t, c);

/** Slow dance: hand in hand, one hand on the back. */
const slow: Draw = (p, t, c) => {
  const b = beatOf(t, c) * 0.5;
  const s = sin(b * PI);
  const over = c.over ?? true;
  stand(p, c.wide);
  put(p, { hx: s * 0.05, hr: s * 0.05, hy: -0.02, sr: -s * 0.03, nt: 0.12, nr: s * 0.05 + (over ? 0.05 : 0.14), np: over ? 0.1 : -0.12, smile: 0.8, glad: 0.35, lid: 0.1 });
  leg(p, 'L', { y: 0.03 * max(0, -s), p: 0.3 * max(0, -s), e: 0.3 * max(0, -s) });
  leg(p, 'R', { y: 0.03 * max(0, s), p: 0.3 * max(0, s), e: 0.3 * max(0, s) });
  arm(p, 'L', { k: 1, x: 0.33, y: 1.12 + s * 0.02, z: 0.24, e: 0.9, p: 0.6 });
  arm(p, 'R', over ? { k: 1, x: -0.03, y: 0.98, z: 0.42, e: 0.9, p: 0.8, w: 0.5 } : { k: 1, x: -0.12, y: 1.2, z: 0.33, e: 1, p: 0.8, w: 0.3 });
};

// ─────────────────────────────── resting
const sit: Draw = (p, t, { seat = 0.46, wide = 0 }) => {
  stand(p, wide);
  const low = seat < 0.3;
  const br = sin(t * 1.5);
  const swing = seat > 0.52 ? sin(t * 1.6) * 0.07 : 0;
  put(p, { hy: seat + 0.105 - 0.79, hp: low ? -0.12 : -0.06, sp: low ? 0.34 : 0.13, np: low ? -0.12 : -0.03, breath: br, nt: sin(t * 0.31) * 0.2, nr: sin(t * 0.43) * 0.05, smile: 0.6, glad: 0.15 });
  const y = max(0, seat - 0.5);
  leg(p, 'L', { x: 0.1, y, z: low ? 0.46 : 0.37 + swing, p: low ? -0.1 : y ? 0.35 : 0, o: 0.12, t: 0.1 });
  leg(p, 'R', { x: -0.1, y, z: low ? 0.5 : 0.35 - swing, p: low ? -0.1 : y ? 0.35 : 0, o: 0.12, t: -0.1 });
  const kx = low ? 0.12 : 0.1;
  arm(p, 'L', { k: 1, x: kx, y: low ? 0.42 : seat + 0.2, z: low ? 0.33 : 0.25, e: 0.7, p: 0.9 });
  arm(p, 'R', { k: 1, x: -kx, y: low ? 0.42 : seat + 0.2, z: low ? 0.33 : 0.25, e: 0.7, p: 0.9 });
};

/** On the back, hands behind the head, looking at the sky. */
const lie: Draw = (p, t) => {
  stand(p, 0);
  const br = sin(t * 1.3);
  put(p, { hy: 0.115 - 0.79, hp: -1.5, sp: 0.1, np: 0.42, breath: br, nt: sin(t * 0.3) * 0.12, smile: 0.7, glad: 0.12, hz: 0 });
  leg(p, 'L', { x: 0.11, y: 0.07, z: 0.74, p: -1.25, t: 0.2 });
  leg(p, 'R', { x: -0.05 + 0.03 * sin(t * 0.9), y: 0.3, z: 0.5, p: -0.55, t: -0.1, o: -0.05 });
  arm(p, 'L', { k: 1, x: 0.1, y: 0.13, z: -0.66, e: 1.5, p: 0 });
  arm(p, 'R', { k: 1, x: -0.1, y: 0.13, z: -0.66, e: 1.5, p: 0 });
};

/** Cards in the left hand; the right one goes to `at` as far as `strength` says. */
const cards: Draw = (p, t, { seat = 0.46, at, strength = 0 }) => {
  sit(p, t, { seat });
  const k = smooth(strength);
  const [x, y, z] = at ?? [-0.05, seat + 0.32, 0.6];
  put(p, { sp: 0.1 + 0.16 * k, st: 0.12 * k, np: 0.13 + 0.05 * sin(t * 0.7) - 0.05 * k, nt: 0.06 + sin(t * 0.43) * 0.1, smile: 0.5, glad: 0.2 });
  arm(p, 'L', { k: 1, x: 0.115, y: seat + 0.43 + 0.006 * sin(t * 1.5), z: 0.33, e: 0.62, p: 1.15, w: -0.2 });
  arm(p, 'R', { k: 1, x: -0.15 + (x + 0.15) * k, y: seat + 0.33 + (y - seat - 0.33) * k + 0.08 * sin(k * PI), z: 0.34 + (z - 0.34) * k, e: 0.6, p: 0.5 + 0.9 * k });
};

const warm: Draw = (p, t, c) => {
  sit(p, t, c);
  const r = sin(t * 7) * smooth(sin(t * 0.8), -0.2, 0.4);
  arm(p, 'L', { k: 1, x: 0.055, y: 0.7 + r * 0.02, z: 0.46, e: 0.6, p: 1.2, w: -0.3 });
  arm(p, 'R', { k: 1, x: -0.055, y: 0.7 - r * 0.02, z: 0.46, e: 0.6, p: 1.2, w: -0.3 });
};

const guitar: Draw = (p, t, c) => {
  sit(p, t, c);
  const b = beatOf(t, c);
  put(p, { nr: 0.12, nt: 0.2, np: 0.12 + 0.03 * sin(b * PI), sr: 0.03 * sin(b * PI), smile: 0.8, glad: 0.6 });
  arm(p, 'L', { k: 1, x: 0.4, y: 0.88 + 0.015 * sin(b * PI * 0.5), z: 0.3, e: 0.6, p: 0.2, w: 0.6 });
  arm(p, 'R', { k: 1, x: -0.05, y: 0.74 + 0.045 * sin(b * TAU), z: 0.27, e: 1.1, p: 1.1, w: 0.4 });
};

// ─────────────────────────────── feelings
const cheer: Draw = (p, t, c) => {
  hop(p, t, { ...c, beat: 0.46 });
  const fists = sin(t * 14) * 0.06;
  arm(p, 'L', { b: 0.6 + fists });
  arm(p, 'R', { b: 0.6 - fists });
};
const clap: Draw = (p, t, c) => {
  idle(p, t, c);
  const k = abs(sin(t * 8));
  hands(p, 0.012 + 0.1 * k, 1.03, 0.36, 0.75, { p: 0.1 });
  put(p, { smile: 1, glad: 0.7, open: 0.3, np: 0.04 * k, up: 0.4 });
};
const laugh: Draw = (p, t, c) => {
  idle(p, t, c);
  const k = sin(t * 13);
  put(p, { sp: 0.2 + k * 0.025, np: -0.22 + 0.05 * k, hp: 0.05, smile: 1, open: 0.85 + 0.15 * k, glad: 1, up: 0.5, hy: -0.03 });
  arm(p, 'L', { k: 1, x: 0.07, y: 0.93, z: 0.2, e: 0.9, p: 0.9 });
  arm(p, 'R', { k: 1, x: -0.06, y: 0.98, z: 0.2, e: 0.9, p: 0.9 });
};
const shy: Draw = (p, t, c) => {
  idle(p, t, c);
  const s = sin(t * 1.9);
  put(p, { st: s * 0.22, ht: s * 0.12, np: 0.14, nr: 0.2, nt: -s * 0.2, smile: 0.8, glad: 0.18, ey: -0.2, ex: 0.15, up: 0.3 });
  hands(p, 0.03, 0.72, 0.21 + (c.wide ? 0.05 : 0), 0.5, { p: 0.9 });
  leg(p, 'R', { z: 0.07, p: 0.5, e: 0.5, t: -0.3 + s * 0.3 });
};
const oops: Draw = (p, t, c) => {
  idle(p, t, c);
  const k = smooth(t, 0, 0.3);
  put(p, { np: 0.3 * k, sp: 0.12 * k, nr: 0.08, nt: 0.1 * sin(t * 2.2), smile: 0.1, sad: 0.8, lid: 0.8 * k, up: 0.2 });
  arm(p, 'R', { k, x: -0.1, y: 1.36, z: 0.26, e: 0.6, p: 1.3, w: 0.35 });
};
const surprise: Draw = (p, t, c) => {
  idle(p, t, c);
  const k = 1 - smooth(t, 0, 0.25) * 0.4;
  put(p, { sp: -0.12 * k, np: -0.08, hy: 0.02 * k, open: 1, smile: 0.2, up: 1, kiss: 0.35 });
  hands(p, 0.15, 1.2, 0.2, 0.3, { p: 1.1 });
};
const think: Draw = (p, t, c) => {
  idle(p, t, c);
  put(p, { np: 0.05, nr: 0.14, nt: 0.18, ex: 0.3, ey: -0.3, up: 0.5, smile: 0.1, kiss: 0.18 });
  arm(p, 'R', { k: 1, x: -0.02, y: 1.18 + 0.012 * sin(t * 6), z: 0.22, e: 0.4, p: 1.1, w: 0.4 });
  arm(p, 'L', { k: 1, x: -0.08, y: 0.95, z: 0.22, e: 0.5, p: 0.8 });
};
const point: Draw = (p, t, c) => {
  idle(p, t, c);
  const [x, y, z] = c.at ?? [0, 1.2, 0.6];
  arm(p, 'R', { k: 1, x, y, z, e: 0.8, p: 0.6 });
  put(p, { up: 0.4, open: 0.2, smile: 0.6 });
};

// ─────────────────────────────── hands at work
const carry: Draw = (p, t, c) => {
  hands(p, 0.15, 0.96, 0.31, 0.55, { p: 0.35, w: 0.1 });
  put(p, { sp: p[C.sp] - 0.05 });
};
/** One-handed work at a table; `t` keeps time. */
const chop: Draw = (p, t, c) => {
  idle(p, t, c);
  const k = max(0, sin(t * 15));
  arm(p, 'L', { k: 1, x: 0.1, y: 0.97, z: 0.4, e: 0.7, p: 1.2, w: 0.3 });
  arm(p, 'R', { k: 1, x: -0.07 + 0.03 * sin(t * 1.9), y: 1.0 + 0.1 * k, z: 0.4, e: 0.9, p: 0.9 });
  put(p, { sp: 0.14, np: 0.26, nr: 0.05, smile: 0.5, hy: -0.01 });
};
const knead: Draw = (p, t, c) => {
  idle(p, t, c);
  const a = t * 7;
  arm(p, 'L', { k: 1, x: 0.09 + 0.03 * cos(a), y: 0.98 + 0.03 * sin(a), z: 0.42 + 0.05 * sin(a), e: 0.8, p: 1.1, w: -0.2 });
  arm(p, 'R', { k: 1, x: -0.09 - 0.03 * cos(a + PI), y: 0.98 + 0.03 * sin(a + PI), z: 0.42 + 0.05 * sin(a + PI), e: 0.8, p: 1.1, w: -0.2 });
  put(p, { sp: 0.2 + 0.03 * sin(a), np: 0.24, hp: 0.04, hy: -0.015 });
};
const stir: Draw = (p, t, c) => {
  idle(p, t, c);
  const a = t * 6;
  arm(p, 'R', { k: 1, x: -0.05 + 0.08 * cos(a), y: 1.06, z: 0.42 + 0.08 * sin(a), e: 1, p: 0.9 });
  arm(p, 'L', { k: 1, x: 0.17, y: 0.98, z: 0.36, e: 0.7, p: 0.8 });
  put(p, { sp: 0.12, np: 0.24 });
};
/** Something quick at a counter or a wall: a hand goes out and comes back. */
const press: Draw = (p, t, c) => {
  idle(p, t, c);
  const [x, y, z] = c.at ?? [-0.05, 1.05, 0.5];
  const k = bump(t, 0, 0.14, 0.26, 0.55);
  arm(p, 'R', { k: max(k, 0.0001), x, y, z, e: 0.7, p: 0.9 });
  put(p, { sp: 0.14 * k, st: 0.2 * k, np: 0.05 * k });
};
const slam: Draw = (p, t, c) => {
  idle(p, t, c);
  const [x, y, z] = c.at ?? [-0.05, 0.98, 0.46];
  const up = bump(t, 0, 0.05, 0.05, 0.14);
  const k = 1 - smooth(t, 0.4, 0.7);
  arm(p, 'R', { k: max(k, 0.0001), x, y: y + 0.32 * up, z: z - 0.1 * up, e: 0.8, p: 1 });
  put(p, { sp: (0.24 - 0.2 * up) * k, st: 0.25 * k, np: 0.08 * k, hy: -0.03 * k, open: 0.4 * k });
};
const toss: Draw = (p, t, c) => {
  idle(p, t, c);
  const back = bump(t, 0, 0.12, 0.14, 0.3);
  const go = bump(t, 0.12, 0.3, 0.4, 0.75);
  const k = 1 - smooth(t, 0.5, 0.8);
  arm(p, 'R', { k: max(k, 0.0001), x: -0.16 + 0.1 * go, y: 1.0 + 0.42 * back + 0.2 * go, z: 0.24 - 0.3 * back + 0.32 * go, e: 1.1, p: 0.6 });
  arm(p, 'L', { s: 0.5 * go, l: 0.5 * k, b: 0.6 });
  put(p, { st: -0.35 * back + 0.4 * go, sp: -0.08 * back + 0.2 * go, open: 0.4 * go, up: 0.4 * go });
  leg(p, 'L', { z: 0.12 * k });
};
const paint: Draw = (p, t, c) => {
  idle(p, t, c);
  const [x, y, z] = c.at ?? [-0.08 + 0.09 * sin(t * 2.3), 1.12 + 0.08 * sin(t * 3.1 + 1), 0.5];
  arm(p, 'R', { k: 1, x, y, z, e: 0.8, p: 0.9 });
  arm(p, 'L', { k: 1, x: 0.17, y: 0.95, z: 0.27, e: 0.6, p: 1.3 });
  put(p, { nr: 0.1, nt: -0.1, np: -0.02, kiss: 0.12, smile: 0.4 });
};
const stroke: Draw = (p, t, c) => {
  stand(p, c.wide);
  const s = sin(t * 3.4);
  put(p, { hy: -0.42, hz: -0.08, hp: 0.42, sp: 0.4, np: -0.05, nr: 0.12, smile: 1, glad: 0.7 });
  leg(p, 'L', { x: 0.14, z: 0.14, o: 0.35 });
  leg(p, 'R', { x: -0.12, z: -0.22, p: 0.95, e: 0.95, o: 0.35 });
  const [x, y, z] = c.at ?? [0, 0.42, 0.55];
  arm(p, 'R', { k: 1, x: x - 0.04, y, z: z + 0.07 * s, e: 0.7, p: 1.3, w: 0.2 });
  arm(p, 'L', { k: 1, x: 0.15, y: 0.5, z: 0.22, e: 0.6, p: 0.9 });
};
const dig: Draw = (p, t, c) => {
  idle(p, t, c);
  const u = (t * 1.35) % 1;
  const down = bump(u, 0, 0.28, 0.4, 0.62);
  const up = bump(u, 0.45, 0.68, 0.78, 1);
  put(p, { hy: -0.09 - 0.09 * down, hp: 0.16 + 0.16 * down, sp: 0.2 + 0.26 * down - 0.12 * up, st: 0.45 * up, np: 0.12, kiss: 0.15 * down });
  leg(p, 'L', { x: 0.13, z: 0.2, o: 0.2 });
  leg(p, 'R', { x: -0.13, z: -0.16, p: 0.4, e: 0.4 });
  arm(p, 'L', { k: 1, x: 0.05 + 0.16 * up, y: 0.6 - 0.26 * down + 0.2 * up, z: 0.45 + 0.03 * down, e: 0.7, p: 0.8 });
  arm(p, 'R', { k: 1, x: -0.1 + 0.05 * up, y: 0.92 - 0.2 * down + 0.05 * up, z: 0.24 + 0.05 * down, e: 0.9, p: 0.8 });
};
/** At the controls of the little plane. */
const pilot: Draw = (p, t, { seat = 0.3, at }) => {
  sit(p, t, { seat });
  const [roll, pitch] = at ?? [0, 0];
  put(p, { sp: 0.05, np: 0.02 - pitch * 0.2, nt: -roll * 0.35, nr: roll * 0.18, sr: roll * 0.1, smile: 0.9, open: 0.15 });
  leg(p, 'L', { x: 0.11, y: seat * 0.4, z: 0.5, p: -0.35 });
  leg(p, 'R', { x: -0.11, y: seat * 0.4, z: 0.5, p: -0.35 });
  const c = cos(roll * 0.8);
  const s = sin(roll * 0.8);
  arm(p, 'L', { k: 1, x: 0.105 * c, y: seat + 0.42 - 0.105 * s, z: 0.4 - pitch * 0.05, e: 0.6, p: 0.4 });
  arm(p, 'R', { k: 1, x: -0.105 * c, y: seat + 0.42 + 0.105 * s, z: 0.4 - pitch * 0.05, e: 0.6, p: 0.4 });
};

/** The same feeling, shown from a chair: hips and legs stay where they are. */
const seated =
  (draw: Draw): Draw =>
  (p, t, c) => {
    const seat = c.seat ?? 0.46;
    draw(p, t, c);
    const lift = Math.max(0, p[C.hy]) * 0.35;
    const low = 0.79 - (seat + 0.105);
    // Hands that reach for a place come down with the body.
    for (const s of ['L', 'R'] as const) if (p[C[`${s}k`]] > 0.5) p[C[`${s}y`]] -= low;
    put(p, { hx: 0, hy: -low + lift, hz: 0, hp: -0.06, ht: 0, hr: 0 });
    leg(p, 'L', { x: 0.1, y: 0, z: 0.37, p: 0, o: 0.12, t: 0.1 });
    leg(p, 'R', { x: -0.1, y: 0, z: 0.35, p: 0, o: 0.12, t: -0.1 });
  };

/** Moves that take the whole body. */
export const MOVES = {
  idle,
  wave,
  open: openArms,
  hug,
  kiss,
  blow: blowKiss,
  dance,
  groove,
  twist,
  disco,
  hop,
  slow,
  sit,
  cards,
  sitLaugh: seated(laugh),
  sitClap: seated(clap),
  sitCheer: seated(cheer),
  sitOops: seated(oops),
  sitBlow: seated(blowKiss),
  lie,
  warm,
  guitar,
  cheer,
  clap,
  laugh,
  shy,
  oops,
  surprise,
  think,
  point,
  chop,
  knead,
  stir,
  press,
  slam,
  toss,
  paint,
  stroke,
  dig,
  pilot,
  air,
} satisfies Record<string, Draw>;
export type MoveName = keyof typeof MOVES;

/** What the arms may do while the legs keep going. */
export const HOLDS = { carry } satisfies Record<string, Draw>;
export type HoldName = keyof typeof HOLDS;

/** The hand on that side reaches for a place (holding hands, a lantern, a door). */
export function reachFor(p: Pose, side: Side, x: number, y: number, z: number, k = 1) {
  arm(p, side, { k, x, y, z, e: 0.25, p: 0.4 });
}
