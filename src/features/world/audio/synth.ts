/**
 * Every sound of the world as a recipe: numbers, no recordings. tools/art/sounds.mjs
 * works them out once and packs them; notes of the music are in notes.ts.
 * Each recipe returns one channel between -1 and 1.
 */
export type Rnd = () => number;
type Buf = Float32Array<ArrayBuffer>;
const TAU = Math.PI * 2;
const { sin, exp, max, min, floor, abs, PI, tanh } = Math;

const make = (sr: number, seconds: number): Buf => new Float32Array(Math.ceil(sr * seconds));
const fill = (b: Buf, f: (t: number, i: number) => number, sr: number) => {
  for (let i = 0; i < b.length; i++) b[i] = f(i / sr, i);
  return b;
};
const noise = (n: number, rnd: Rnd): Buf => {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = rnd() * 2 - 1;
  return b;
};

type Shape = 'low' | 'high' | 'band';
/** A resonant filter whose frequency may move. */
function filter(b: Buf, sr: number, shape: Shape, freq: number | ((t: number) => number), q = 0.7): Buf {
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  let [b0, b1, b2, a1, a2] = [0, 0, 0, 0, 0];
  const moving = typeof freq === 'function';
  const set = (f: number) => {
    const w = (TAU * min(max(f, 15), sr * 0.45)) / sr;
    const c = Math.cos(w);
    const al = sin(w) / (2 * q);
    const a0 = 1 + al;
    if (shape === 'low') [b0, b1, b2] = [(1 - c) / 2, 1 - c, (1 - c) / 2];
    else if (shape === 'high') [b0, b1, b2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2];
    else [b0, b1, b2] = [al, 0, -al];
    b0 /= a0;
    b1 /= a0;
    b2 /= a0;
    a1 = (-2 * c) / a0;
    a2 = (1 - al) / a0;
  };
  if (!moving) set(freq);
  for (let i = 0; i < b.length; i++) {
    if (moving && i % 32 === 0) set(freq(i / sr));
    const x = b[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    b[i] = y;
  }
  return b;
}
const env = (b: Buf, sr: number, f: (t: number) => number) => fill(b, (t, i) => b[i] * f(t), sr);
const add = (a: Buf, b: Buf, gain = 1, at = 0) => {
  for (let i = 0; i < b.length && i + at < a.length; i++) a[i + at] += b[i] * gain;
  return a;
};
/** Loudest point brought to `top`, with a soft ceiling and no click at the end. */
function finish(b: Buf, sr: number, top = 0.9, tail = 0.004): Buf {
  let p = 1e-9;
  for (const v of b) p = max(p, abs(v));
  const n = min(b.length, floor(sr * tail));
  for (let i = 0; i < b.length; i++) b[i] = (b[i] / p) * top * min(1, (b.length - 1 - i) / n);
  return b;
}
/** Makes a stretch of sound repeat without a seam. */
function seamless(b: Buf, sr: number, seconds: number, top = 0.8): Buf {
  const n = floor(sr * seconds);
  const k = b.length - n;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const m = i < k ? i / k : 1;
    out[i] = b[i] * Math.sqrt(m) + (i < k ? b[n + i] * Math.sqrt(1 - m) : 0);
  }
  let p = 1e-9;
  for (const v of out) p = max(p, abs(v));
  for (let i = 0; i < n; i++) out[i] = (out[i] / p) * top;
  return out;
}
const hit = (attack: number, decay: number) => (t: number) => min(1, t / attack) * exp(-max(0, t - attack) / decay);
const tone = (sr: number, seconds: number, freq: (t: number) => number, e: (t: number) => number, wave: (p: number) => number = sin) => {
  let p = 0;
  return fill(
    make(sr, seconds),
    (t) => {
      p += (TAU * freq(t)) / sr;
      return wave(p) * e(t);
    },
    sr,
  );
};
const burst = (sr: number, seconds: number, rnd: Rnd, shape: Shape, f: number | ((t: number) => number), q: number, e: (t: number) => number) =>
  env(filter(noise(ceil(sr * seconds), rnd), sr, shape, f, q), sr, e);
const ceil = Math.ceil;
const saw = (p: number) => 2 * ((p / TAU) % 1) - 1;
const square = (p: number) => tanh(sin(p) * 4);
const smoothstep = (x: number) => {
  const t = min(1, max(0, x));
  return t * t * (3 - 2 * t);
};

/** Many tiny random grains: gravel, snow, embers, clapping. */
function grains(sr: number, seconds: number, rnd: Rnd, rate: (t: number) => number, one: (rnd: Rnd) => Buf, gain: (rnd: Rnd) => number = (r) => 0.3 + 0.7 * r()): Buf {
  const out = make(sr, seconds);
  let t = 0;
  while (t < seconds) {
    t += -Math.log(1 - rnd()) / max(rate(t), 0.01);
    if (t < seconds) add(out, one(rnd), gain(rnd), floor(t * sr));
  }
  return out;
}

const bells = (sr: number, seconds: number, f: number, parts: [number, number, number][], strike = 0): Buf => {
  const b = make(sr, seconds);
  for (const [r, a, d] of parts)
    if (f * r < sr * 0.45)
      add(
        b,
        tone(
          sr,
          seconds,
          () => f * r,
          (t) => a * min(1, t / 0.0015) * exp(-t / d),
        ),
      );
  if (strike) for (let i = 0; i < sr * 0.004; i++) b[i] += strike * (i % 2 ? 1 : -1) * (1 - i / (sr * 0.004)) * 0.2;
  return b;
};

type Recipe = (sr: number, rnd: Rnd) => Buf;
const step =
  (thud: [number, number, number], scuff: [Shape, number, number, number, number], click = 0): Recipe =>
  (sr, rnd) => {
    const v = 0.9 + rnd() * 0.25;
    const b = make(sr, 0.26);
    add(
      b,
      tone(sr, 0.12, (t) => thud[0] * v * (1 + 0.8 * exp(-t / 0.012)), hit(0.002, thud[1])),
      thud[2],
    );
    const [shape, f, q, len, g] = scuff;
    add(b, burst(sr, 0.2, rnd, shape, f * v, q, hit(0.004, len)), g);
    add(b, burst(sr, 0.16, rnd, shape, f * 1.2 * v, q, hit(0.012, len * 0.8)), g * 0.6, floor(sr * (0.045 + rnd() * 0.02)));
    if (click) add(b, burst(sr, 0.02, rnd, 'band', 2600 * v, 1.2, hit(0.0005, 0.004)), click);
    return finish(b, sr, 0.8, 0.03);
  };
const chirp = (sr: number, notes: [number, number, number, number, number?][]): Buf => {
  const total = notes.reduce((m, [at, d]) => max(m, at + d), 0) + 0.05;
  const b = make(sr, total);
  for (const [at, d, f0, f1, wob = 0] of notes)
    add(
      b,
      tone(
        sr,
        d,
        (t) => f0 + (f1 - f0) * (t / d) + wob * sin(t * TAU * 38),
        (t) => sin((PI * t) / d) ** 0.7,
      ),
      0.7,
      floor(at * sr),
    );
  return finish(b, sr, 0.7);
};
const bubble = (sr: number, lo: number, hi: number) => (r: Rnd) => {
  const f = lo * (hi / lo) ** r();
  const d = 0.012 + (r() * 14) / f;
  return tone(
    sr,
    d * 4,
    (t) => f * (1 + t * 7),
    (t) => min(1, t / 0.002) * exp(-t / d),
  );
};
const crack =
  (sr: number, lo: number, hi: number, d = 0.004) =>
  (r: Rnd) =>
    burst(sr, d * 6, r, 'band', lo + (hi - lo) * r(), 1.5, hit(0.0004, d * (0.4 + r())));

const voice = (sr: number, seconds: number, f: (t: number) => number, formants: [(t: number) => number, number, number][], e: (t: number) => number, rnd: Rnd, breath = 0.03) => {
  const src = tone(sr, seconds, f, () => 1, saw);
  add(src, noise(src.length, rnd), breath);
  const b = make(sr, seconds);
  for (const [fr, q, g] of formants) add(b, filter(src.slice(), sr, 'band', fr, q), g);
  return finish(env(b, sr, e), sr, 0.75, 0.02);
};

export const SOUNDS = {
  // ── feet
  grass: step([90, 0.03, 0.35], ['band', 2600, 0.7, 0.035, 0.7]),
  stone: step([150, 0.022, 0.7], ['band', 3400, 0.8, 0.014, 0.4], 0.8),
  wood: (sr, rnd) => {
    const v = 0.92 + rnd() * 0.18;
    const b = make(sr, 0.28);
    for (const [f, d, g] of [
      [128, 0.05, 1],
      [236, 0.04, 0.7],
      [391, 0.028, 0.4],
      [655, 0.016, 0.22],
    ])
      add(
        b,
        tone(sr, 0.25, () => f * v, hit(0.0015, d)),
        g,
      );
    add(b, burst(sr, 0.03, rnd, 'band', 1900 * v, 1, hit(0.0005, 0.006)), 0.7);
    return finish(b, sr, 0.8, 0.03);
  },
  sand: step([80, 0.03, 0.3], ['band', 1500, 0.6, 0.05, 0.8]),
  snowstep: (sr, rnd) =>
    finish(
      add(
        grains(sr, 0.24, rnd, (t) => 900 * exp(-t / 0.09), crack(sr, 900, 3600, 0.002)),
        tone(sr, 0.1, () => 85, hit(0.003, 0.03)),
        0.5,
      ),
      sr,
      0.7,
      0.05,
    ),
  land: (sr, rnd) =>
    finish(
      add(
        tone(sr, 0.22, (t) => 110 * exp(-t * 4) + 45, hit(0.002, 0.06)),
        burst(sr, 0.2, rnd, 'low', 900, 0.7, hit(0.003, 0.05)),
        0.6,
      ),
      sr,
      0.85,
      0.03,
    ),
  jump: (sr, rnd) =>
    finish(
      burst(
        sr,
        0.22,
        rnd,
        'band',
        (t) => 500 + t * 4200,
        1.1,
        (t) => sin(min(1, t / 0.2) * PI),
      ),
      sr,
      0.4,
      0.03,
    ),
  swish: (sr, rnd) =>
    finish(
      burst(
        sr,
        0.3,
        rnd,
        'band',
        (t) => 700 + 2600 * sin((t / 0.3) * PI),
        1.4,
        (t) => sin((t / 0.3) * PI) ** 2,
      ),
      sr,
      0.6,
      0.02,
    ),

  // ── the two of us
  kiss: (sr, rnd) => {
    const b = make(sr, 0.24);
    add(
      b,
      burst(
        sr,
        0.09,
        rnd,
        'band',
        (t) => 1300 + t * 26000,
        3,
        (t) => (t / 0.09) ** 2 * 0.9,
      ),
      0.55,
    );
    add(
      b,
      tone(sr, 0.09, (t) => 480 + 1500 * (1 - exp(-t / 0.018)), hit(0.001, 0.014)),
      0.9,
      floor(sr * 0.088),
    );
    add(b, burst(sr, 0.04, rnd, 'band', 2400, 1.4, hit(0.0005, 0.007)), 0.7, floor(sr * 0.088));
    return finish(b, sr, 0.75, 0.03);
  },
  hug: (sr) => {
    const b = make(sr, 1.9);
    [293.7, 370, 440, 587.3].forEach((f, i) =>
      add(
        b,
        bells(sr, 1.6, f, [
          [1, 1, 0.55],
          [2, 0.3, 0.3],
          [3.01, 0.12, 0.16],
        ]),
        0.5,
        floor(sr * i * 0.07),
      ),
    );
    return finish(b, sr, 0.6, 0.1);
  },
  heart: (sr) =>
    finish(
      add(
        tone(sr, 0.42, (t) => 62 * (1 + 0.7 * exp(-t / 0.02)), hit(0.004, 0.07)),
        tone(sr, 0.2, (t) => 74 * (1 + 0.7 * exp(-t / 0.02)), hit(0.004, 0.05)),
        0.7,
        floor(sr * 0.19),
      ),
      sr,
      0.9,
      0.05,
    ),
  clap: (sr, rnd) => finish(add(burst(sr, 0.1, rnd, 'band', 1400 + rnd() * 700, 1.1, hit(0.0008, 0.012)), burst(sr, 0.05, rnd, 'high', 3000, 0.7, hit(0.0005, 0.004)), 0.5), sr, 0.75, 0.02),
  applause: (sr, rnd) =>
    finish(
      env(
        grains(
          sr,
          2.6,
          rnd,
          () => 95,
          (r) => burst(sr, 0.05, r, 'band', 900 + r() * 1500, 1.2, hit(0.0008, 0.011)),
        ),
        sr,
        (t) => min(1, t / 0.25) * min(1, (2.6 - t) / 1.2),
      ),
      sr,
      0.7,
      0.1,
    ),
  giggle: (sr, rnd) => {
    const b = make(sr, 0.8);
    for (let i = 0; i < 4; i++)
      add(
        b,
        voice(
          sr,
          0.12,
          (t) => 470 - i * 28 + 60 * sin(t * 26),
          [
            [() => 780, 5, 1],
            [() => 1500, 7, 0.6],
          ],
          (t) => sin((t / 0.12) * PI),
          rnd,
          0.25,
        ),
        0.8 - i * 0.12,
        floor(sr * i * 0.15),
      );
    return finish(b, sr, 0.5, 0.03);
  },

  // ── buttons and signs
  tap: (sr) =>
    finish(
      tone(sr, 0.07, (t) => 900 * exp(-t * 9) + 260, hit(0.001, 0.014)),
      sr,
      0.5,
      0.01,
    ),
  ok: (sr) =>
    finish(
      add(
        add(
          make(sr, 0.5),
          bells(sr, 0.4, 784, [
            [1, 1, 0.12],
            [2, 0.3, 0.07],
          ]),
        ),
        bells(sr, 0.4, 1174.7, [
          [1, 1, 0.14],
          [2, 0.3, 0.07],
        ]),
        0.9,
        floor(sr * 0.07),
      ),
      sr,
      0.5,
      0.05,
    ),
  no: (sr) =>
    finish(
      filter(
        tone(
          sr,
          0.34,
          (t) => (t < 0.13 ? 196 : 147),
          (t) => (t < 0.12 || (t > 0.14 && t < 0.32) ? 1 : 0.1),
          square,
        ),
        sr,
        'low',
        900,
      ),
      sr,
      0.45,
      0.04,
    ),
  invite: (sr) => {
    const b = make(sr, 1.4);
    [659.3, 880, 1108.7, 1318.5].forEach((f, i) =>
      add(
        b,
        bells(sr, 0.9, f, [
          [1, 1, 0.3],
          [2.76, 0.25, 0.12],
          [5.4, 0.1, 0.05],
        ]),
        0.7,
        floor(sr * i * 0.11),
      ),
    );
    return finish(b, sr, 0.6, 0.1);
  },
  tick: (sr) =>
    finish(
      bells(
        sr,
        0.16,
        880,
        [
          [1, 1, 0.045],
          [3, 0.3, 0.02],
        ],
        1,
      ),
      sr,
      0.6,
      0.02,
    ),
  go: (sr) =>
    finish(
      add(
        bells(
          sr,
          0.7,
          1318.5,
          [
            [1, 1, 0.2],
            [2, 0.5, 0.12],
            [3, 0.2, 0.08],
          ],
          1,
        ),
        bells(sr, 0.7, 1760, [[1, 0.6, 0.2]]),
      ),
      sr,
      0.7,
      0.05,
    ),
  sparkle: (sr, rnd) => {
    const b = make(sr, 1.1);
    [1568, 1975.5, 2349.3, 2637, 3136, 3951].forEach((f, i) =>
      add(
        b,
        bells(sr, 0.6, f, [
          [1, 1, 0.14],
          [2.76, 0.2, 0.05],
        ]),
        0.4 + rnd() * 0.4,
        floor(sr * (i * 0.055 + rnd() * 0.02)),
      ),
    );
    return finish(b, sr, 0.5, 0.05);
  },
  pop: (sr) =>
    finish(
      tone(sr, 0.11, (t) => 320 + 900 * (1 - exp(-t / 0.02)), hit(0.0015, 0.02)),
      sr,
      0.6,
      0.02,
    ),
  star: (sr) =>
    finish(
      bells(sr, 1, 1046.5, [
        [1, 1, 0.28],
        [2.76, 0.3, 0.12],
        [5.4, 0.15, 0.06],
        [8.93, 0.06, 0.03],
      ]),
      sr,
      0.6,
      0.05,
    ),
  shutter: (sr, rnd) =>
    finish(add(add(make(sr, 0.22), burst(sr, 0.03, rnd, 'band', 2800, 1, hit(0.0005, 0.006))), burst(sr, 0.05, rnd, 'band', 1900, 1, hit(0.0005, 0.01)), 0.9, floor(sr * 0.085)), sr, 0.7, 0.02),
  gong: (sr) =>
    finish(
      bells(
        sr,
        2.6,
        196,
        [
          [1, 1, 0.9],
          [1.48, 0.6, 0.7],
          [2.09, 0.5, 0.5],
          [2.93, 0.35, 0.35],
          [4.1, 0.2, 0.2],
          [5.6, 0.12, 0.1],
        ],
        1,
      ),
      sr,
      0.8,
      0.2,
    ),
  drumroll: (sr, rnd) =>
    finish(
      env(
        grains(
          sr,
          1.6,
          rnd,
          () => 34,
          (r) =>
            add(
              burst(sr, 0.09, r, 'band', 1900, 0.8, hit(0.001, 0.022)),
              tone(sr, 0.08, () => 185, hit(0.001, 0.02)),
              0.6,
            ),
        ),
        sr,
        (t) => 0.35 + 0.65 * (t / 1.6),
      ),
      sr,
      0.7,
      0.02,
    ),
  shovel: (sr, rnd) =>
    finish(
      add(
        burst(
          sr,
          0.34,
          rnd,
          'band',
          (t) => 1700 - t * 2200,
          0.8,
          (t) => sin(min(1, t / 0.32) * PI) ** 1.3,
        ),
        tone(sr, 0.12, () => 105, hit(0.002, 0.035)),
        0.7,
      ),
      sr,
      0.7,
      0.03,
    ),

  // ── kitchen
  chop: (sr, rnd) => {
    const v = 0.93 + rnd() * 0.14;
    const b = add(make(sr, 0.14), burst(sr, 0.02, rnd, 'high', 3200, 0.8, hit(0.0004, 0.003)), 0.8);
    for (const [f, d, g] of [
      [330, 0.02, 1],
      [612, 0.014, 0.7],
      [1020, 0.009, 0.4],
    ])
      add(
        b,
        tone(sr, 0.12, () => f * v, hit(0.0008, d)),
        g,
      );
    return finish(b, sr, 0.8, 0.02);
  },
  dough: (sr, rnd) =>
    finish(
      add(
        burst(sr, 0.16, rnd, 'low', 700, 0.8, hit(0.002, 0.03)),
        tone(sr, 0.14, (t) => 120 * exp(-t * 5) + 50, hit(0.002, 0.04)),
        0.9,
      ),
      sr,
      0.8,
      0.03,
    ),
  splat: (sr, rnd) =>
    finish(
      add(
        burst(sr, 0.26, rnd, 'low', (t) => 2600 * exp(-t * 14) + 250, 2.4, hit(0.002, 0.06)),
        grains(sr, 0.24, rnd, () => 60, bubble(sr, 300, 900)),
        0.5,
      ),
      sr,
      0.7,
      0.04,
    ),
  drop: (sr, rnd) =>
    finish(
      add(
        tone(sr, 0.1, () => 260, hit(0.001, 0.016)),
        burst(sr, 0.05, rnd, 'band', 1300, 1, hit(0.0008, 0.01)),
        0.7,
      ),
      sr,
      0.5,
      0.02,
    ),
  grab: (sr, rnd) =>
    finish(
      add(
        burst(
          sr,
          0.09,
          rnd,
          'band',
          (t) => 900 + t * 9000,
          1.4,
          (t) => sin((t / 0.09) * PI),
        ),
        tone(sr, 0.06, (t) => 380 + t * 3600, hit(0.002, 0.015)),
        0.6,
      ),
      sr,
      0.45,
      0.02,
    ),
  plate: (sr) =>
    finish(
      bells(
        sr,
        0.6,
        1720,
        [
          [1, 1, 0.09],
          [1.72, 0.7, 0.06],
          [2.61, 0.45, 0.05],
          [3.9, 0.25, 0.03],
        ],
        1,
      ),
      sr,
      0.5,
      0.04,
    ),
  ding: (sr) =>
    finish(
      bells(
        sr,
        1.5,
        2093,
        [
          [1, 1, 0.42],
          [2.01, 0.5, 0.22],
          [2.98, 0.3, 0.12],
          [4.6, 0.12, 0.06],
        ],
        1,
      ),
      sr,
      0.55,
      0.1,
    ),
  coin: (sr, rnd) => {
    const b = make(sr, 0.9);
    add(b, burst(sr, 0.05, rnd, 'band', 1500, 1, hit(0.0008, 0.012)), 0.7);
    add(
      b,
      bells(sr, 0.7, 1975.5, [
        [1, 1, 0.1],
        [2.4, 0.4, 0.05],
      ]),
      0.7,
      floor(sr * 0.06),
    );
    add(
      b,
      bells(sr, 0.7, 2637, [
        [1, 1, 0.2],
        [2.4, 0.4, 0.08],
      ]),
      0.8,
      floor(sr * 0.13),
    );
    return finish(b, sr, 0.55, 0.06);
  },
  flame: (sr, rnd) =>
    finish(
      burst(
        sr,
        0.8,
        rnd,
        'low',
        (t) => 300 + 1500 * sin(min(1, t / 0.7) * PI),
        0.9,
        (t) => sin(min(1, t / 0.8) * PI) ** 0.8,
      ),
      sr,
      0.7,
      0.05,
    ),
  steam: (sr, rnd) =>
    finish(
      burst(sr, 0.9, rnd, 'high', 2600, 0.7, (t) => min(1, t / 0.05) * exp(-t / 0.3)),
      sr,
      0.45,
      0.05,
    ),

  // ── planes
  ring: (sr) =>
    finish(
      bells(sr, 0.9, 1318.5, [
        [1, 1, 0.22],
        [1.5, 0.7, 0.2],
        [2, 0.5, 0.14],
        [3, 0.2, 0.08],
      ]),
      sr,
      0.6,
      0.06,
    ),
  boost: (sr, rnd) => {
    const b = burst(
      sr,
      1.1,
      rnd,
      'band',
      (t) => 300 + 3800 * min(1, t / 0.5),
      1.2,
      (t) => min(1, t / 0.08) * exp(-max(0, t - 0.25) / 0.3),
    );
    add(
      b,
      filter(
        tone(
          sr,
          0.9,
          (t) => 110 + 330 * min(1, t / 0.6),
          (t) => min(1, t / 0.05) * exp(-t / 0.35),
          saw,
        ),
        sr,
        'low',
        1400,
      ),
      0.5,
    );
    return finish(b, sr, 0.75, 0.08);
  },
  crash: (sr, rnd) =>
    finish(
      add(
        burst(sr, 0.5, rnd, 'low', (t) => 3000 * exp(-t * 9) + 200, 0.8, hit(0.002, 0.11)),
        tone(sr, 0.3, (t) => 130 * exp(-t * 6) + 40, hit(0.002, 0.09)),
        1,
      ),
      sr,
      0.85,
      0.05,
    ),

  // ── tower
  slide: (sr, rnd) =>
    finish(
      env(filter(noise(floor(sr * 1.5), rnd), sr, 'low', 260, 1.2), sr, (t) => (0.55 + 0.45 * sin(t * 47) * sin(t * 13)) * min(1, t / 0.12) * min(1, (1.5 - t) / 0.25)),
      sr,
      0.85,
      0.02,
    ),
  lever: (sr, rnd) =>
    finish(
      add(
        add(
          make(sr, 0.5),
          bells(
            sr,
            0.35,
            310,
            [
              [1, 1, 0.05],
              [2.3, 0.7, 0.04],
              [3.7, 0.4, 0.03],
            ],
            1,
          ),
        ),
        burst(sr, 0.12, rnd, 'band', 900, 1, hit(0.001, 0.03)),
        0.9,
        floor(sr * 0.09),
      ),
      sr,
      0.7,
      0.04,
    ),
  lock: (sr, rnd) =>
    finish(
      add(
        add(make(sr, 0.4), burst(sr, 0.02, rnd, 'band', 3300, 2, hit(0.0004, 0.004))),
        bells(
          sr,
          0.25,
          640,
          [
            [1, 1, 0.03],
            [2.7, 0.6, 0.02],
          ],
          1,
        ),
        0.9,
        floor(sr * 0.11),
      ),
      sr,
      0.65,
      0.03,
    ),
  solved: (sr) => {
    const b = make(sr, 1.9);
    [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) =>
      add(
        b,
        bells(sr, 1.3, f, [
          [1, 1, 0.4],
          [2, 0.35, 0.2],
          [3, 0.12, 0.1],
        ]),
        0.6,
        floor(sr * i * 0.085),
      ),
    );
    return finish(b, sr, 0.65, 0.1);
  },
  clock: (sr, rnd) =>
    finish(
      add(
        burst(sr, 0.03, rnd, 'band', 2300, 3, hit(0.0004, 0.004)),
        tone(sr, 0.05, () => 1150, hit(0.0005, 0.008)),
        0.4,
      ),
      sr,
      0.4,
      0.01,
    ),

  // ── animals
  bird1: (sr) =>
    chirp(sr, [
      [0, 0.07, 3100, 4300],
      [0.1, 0.06, 4200, 3400],
      [0.19, 0.12, 3300, 4700, 220],
    ]),
  bird2: (sr) =>
    chirp(sr, [
      [0, 0.16, 2700, 2300],
      [0.2, 0.16, 2250, 2050],
    ]),
  bird3: (sr) =>
    chirp(
      sr,
      Array.from({ length: 8 }, (_, i) => [i * 0.058, 0.045, 4700 - i * 90, 3700 - i * 60] as [number, number, number, number]),
    ),
  bird4: (sr) =>
    chirp(sr, [
      [0, 0.05, 5200, 3000],
      [0.075, 0.05, 5200, 3000],
      [0.15, 0.2, 2900, 3900, 380],
    ]),
  owl: (sr) => {
    const b = make(sr, 1.7);
    for (const [at, d, f] of [
      [0, 0.26, 392],
      [0.42, 0.18, 385],
      [0.7, 0.55, 370],
    ])
      add(
        b,
        tone(
          sr,
          d,
          (t) => f * (1 + 0.012 * sin(t * 34)) * (1 - 0.05 * (t / d)),
          (t) => sin((t / d) * PI) ** 0.8,
        ),
        0.8,
        floor(at * sr),
      );
    return finish(b, sr, 0.5, 0.05);
  },
  meow: (sr, rnd) =>
    voice(
      sr,
      0.62,
      (t) => 520 + 260 * sin(min(1, t / 0.5) * PI) - 90 * t,
      [
        [(t) => 700 + 900 * sin(min(1, t / 0.55) * PI), 5, 1],
        [() => 2300, 8, 0.5],
      ],
      (t) => min(1, t / 0.05) * min(1, (0.62 - t) / 0.2),
      rnd,
    ),
  bark: (sr, rnd) =>
    voice(
      sr,
      0.19,
      (t) => 380 * exp(-t * 4) + 150,
      [
        [() => 640, 3, 1],
        [() => 1250, 4, 0.7],
      ],
      hit(0.006, 0.055),
      rnd,
      0.35,
    ),
  squeak: (sr, rnd) =>
    voice(
      sr,
      0.2,
      (t) => 1100 + 700 * sin((t / 0.2) * PI),
      [
        [() => 1600, 3, 1],
        [() => 2900, 4, 0.5],
      ],
      (t) => sin((t / 0.2) * PI),
      rnd,
    ),
  // ── cards
  /** A card leaves the hand. */
  card: (sr, rnd) =>
    finish(
      add(
        burst(
          sr,
          0.11,
          rnd,
          'band',
          (t) => 2400 + 2600 * (t / 0.11),
          0.9,
          (t) => sin(min(1, t / 0.1) * PI) ** 1.4,
        ),
        burst(sr, 0.03, rnd, 'high', 3600, 0.8, hit(0.0005, 0.004)),
        0.5,
        floor(sr * 0.075),
      ),
      sr,
      0.55,
      0.01,
    ),
  /** A card slapped on the table, as one does to take. */
  slap: (sr, rnd) =>
    finish(
      add(
        add(burst(sr, 0.09, rnd, 'band', 1900, 0.7, hit(0.0006, 0.011)), burst(sr, 0.05, rnd, 'high', 4200, 0.7, hit(0.0004, 0.004)), 0.5),
        tone(sr, 0.09, (t) => 150 + 90 * exp(-t / 0.01), hit(0.001, 0.026)),
        0.85,
      ),
      sr,
      0.8,
      0.01,
    ),
  /** The pack is mixed: two halves run into each other. */
  riffle: (sr, rnd) => {
    const b = make(sr, 1.05);
    const flick = (r: Rnd) => burst(sr, 0.02, r, 'band', 2300 + r() * 1500, 1.1, hit(0.0004, 0.0032));
    add(
      b,
      grains(
        sr,
        0.55,
        rnd,
        (t) => 34 + 70 * (t / 0.55),
        flick,
        (r) => 0.5 + 0.4 * r(),
      ),
      0.9,
    );
    add(
      b,
      burst(
        sr,
        0.3,
        rnd,
        'band',
        (t) => 1500 + 2600 * t,
        0.8,
        (t) => sin(min(1, t / 0.28) * PI) * 0.5,
      ),
      0.7,
      floor(sr * 0.58),
    );
    add(b, burst(sr, 0.06, rnd, 'band', 1400, 0.8, hit(0.0008, 0.012)), 0.9, floor(sr * 0.93));
    return finish(b, sr, 0.6, 0.03);
  },
  /** A rocket climbs. */
  whistle: (sr, rnd) =>
    finish(
      add(
        tone(
          sr,
          1.05,
          (t) => 760 + 1500 * (t / 1.05) ** 1.4 + 26 * sin(TAU * 13 * t),
          (t) => min(1, t / 0.08) * max(0, 1 - t / 1.05) ** 0.7 * 0.5,
        ),
        burst(
          sr,
          1.05,
          rnd,
          'band',
          (t) => 1400 + 2200 * t,
          1.2,
          (t) => min(1, t / 0.05) * max(0, 1 - t / 1.05),
        ),
        0.6,
      ),
      sr,
      0.6,
      0.05,
    ),
  /** It bursts, far away over the clouds. */
  boom: (sr, rnd) =>
    finish(
      add(
        add(
          burst(sr, 1.7, rnd, 'low', (t) => 1500 * exp(-t / 0.09) + 130, 0.7, hit(0.002, 0.3)),
          tone(sr, 1.7, (t) => 38 + 62 * exp(-t / 0.07), hit(0.002, 0.3)),
          0.95,
        ),
        burst(sr, 0.05, rnd, 'high', 2000, 0.7, hit(0.0005, 0.009)),
        0.35,
      ),
      sr,
      0.95,
      0.1,
    ),
  /** Golden rain: hundreds of tiny cracks. */
  crackle: (sr, rnd) =>
    finish(
      grains(
        sr,
        1.7,
        rnd,
        (t) => 95 * exp(-t / 0.75),
        (r) => burst(sr, 0.012, r, 'high', 2600 + r() * 2600, 0.8, hit(0.0002, 0.0016)),
        (r) => 0.3 + 0.7 * r() ** 2,
      ),
      sr,
      0.6,
      0.1,
    ),
  /** A "youyou", as at a Tunisian wedding: a high voice that trills between two notes. */
  youyou: (sr, rnd) => {
    const [len, rate] = [1.5, 9.5];
    const wave_ = (t: number) => 0.5 + 0.5 * sin(TAU * rate * t);
    const one = (f: number, at: number, seconds: number) => {
      const env_ = (t: number) => min(1, t / 0.07) * min(1, max(0, seconds - t) / 0.16) * (0.5 + 0.5 * wave_(t));
      const v = voice(
        sr,
        seconds,
        (t) => f * (1 + 0.1 * smoothstep(t / 0.22) - 0.12 * smoothstep((t - seconds + 0.2) / 0.2)) * (1 + 0.14 * wave_(t)),
        [
          [(t) => 900 + 420 * wave_(t), 2.2, 1],
          [(t) => 2100 + 500 * wave_(t), 4, 0.45],
          [() => 3300, 6, 0.16],
        ],
        env_,
        rnd,
        0.05,
      );
      add(b, v, at ? 0.55 : 0.9, floor(sr * at));
    };
    const b = make(sr, len + 0.2);
    one(830, 0, len);
    one(990, 0.17, len - 0.2);
    return finish(b, sr, 0.6, 0.05);
  },
} satisfies Record<string, Recipe>;
export type SoundName = keyof typeof SOUNDS;
/** Different takes of sounds one hears often. */
export const TAKES: Partial<Record<SoundName, number>> = { grass: 4, stone: 4, wood: 4, sand: 3, snowstep: 4, chop: 3, clap: 3, crash: 2, dough: 2, card: 4, slap: 3 };

/** Sounds that go on and on. */
export const LOOPS = {
  wind: (sr, rnd) => {
    const b = make(sr, 9);
    const n = noise(b.length, rnd);
    add(
      b,
      filter(n.slice(), sr, 'band', (t) => 330 + 170 * sin(t * 0.9) + 90 * sin(t * 2.3), 0.8),
      1,
    );
    add(
      b,
      filter(n, sr, 'band', (t) => 900 + 420 * sin(t * 0.7 + 1), 1.2),
      0.35,
    );
    return seamless(
      env(b, sr, (t) => 0.62 + 0.25 * sin(t * 0.8) + 0.13 * sin(t * 1.9 + 2)),
      sr,
      7.5,
      0.7,
    );
  },
  leaves: (sr, rnd) =>
    seamless(
      env(
        grains(sr, 7.5, rnd, (t) => 420 + 300 * sin(t * 1.1), crack(sr, 2600, 7600, 0.003)),
        sr,
        (t) => 0.5 + 0.5 * sin(t * 1.1) ** 2,
      ),
      sr,
      6,
      0.6,
    ),
  brook: (sr, rnd) => {
    const b = grains(
      sr,
      6.8,
      rnd,
      () => 130,
      bubble(sr, 380, 1900),
      (r) => 0.15 + 0.85 * r() ** 2,
    );
    return seamless(add(b, filter(noise(b.length, rnd), sr, 'band', 750, 0.6), 0.22), sr, 5.6, 0.7);
  },
  falls: (sr, rnd) => seamless(add(filter(noise(floor(sr * 5), rnd), sr, 'low', 1500, 0.5), filter(noise(floor(sr * 5), rnd), sr, 'low', 220, 0.7), 1.4), sr, 4.2, 0.6),
  fire: (sr, rnd) => {
    const b = env(filter(noise(floor(sr * 6), rnd), sr, 'low', 190, 0.8), sr, (t) => 0.7 + 0.3 * sin(t * 9) * sin(t * 3.7));
    add(
      b,
      grains(
        sr,
        6,
        rnd,
        () => 13,
        crack(sr, 900, 4200, 0.0035),
        (r) => 0.2 + r() ** 3 * 2.2,
      ),
      0.9,
    );
    return seamless(b, sr, 5, 0.8);
  },
  rain: (sr, rnd) =>
    seamless(
      add(
        filter(noise(floor(sr * 5), rnd), sr, 'high', 2600, 0.6),
        grains(sr, 5, rnd, () => 210, crack(sr, 1200, 5200, 0.0016)),
        1.1,
      ),
      sr,
      4.2,
      0.55,
    ),
  crickets: (sr) => {
    const b = make(sr, 4);
    for (const [f, rate, on, at, g] of [
      [4300, 27, 0.5, 0, 1],
      [4720, 31, 0.36, 0.33, 0.6],
      [3950, 24, 0.62, 0.7, 0.45],
    ])
      add(
        b,
        tone(
          sr,
          4,
          () => f,
          (t) => {
            const k = (t + at) % 1;
            return k < on ? max(0, sin(k * TAU * rate)) ** 1.4 * sin((k / on) * PI) ** 0.5 * g : 0;
          },
        ),
      );
    return finish(b, sr, 0.5, 0.002);
  },
  sizzle: (sr, rnd) =>
    seamless(
      add(
        filter(noise(floor(sr * 2.6), rnd), sr, 'high', 4200, 0.7),
        grains(sr, 2.6, rnd, () => 70, crack(sr, 2500, 7000, 0.002)),
        1.6,
      ),
      sr,
      2.1,
      0.5,
    ),
  /** One second of a small propeller plane, played faster or slower. */
  engine: (sr, rnd) => {
    const f = 62;
    const b = fill(
      make(sr, 1),
      (t) => {
        const p = (t * f) % 1;
        return tanh(3 * exp(-p * 5) * sin(p * TAU * 3)) + 0.45 * saw(t * f * TAU) + 0.3 * sin(t * TAU * f * 0.5);
      },
      sr,
    );
    add(
      b,
      env(filter(noise(b.length, rnd), sr, 'band', 1100, 0.8), sr, (t) => 0.5 + 0.5 * sin(t * TAU * f)),
      0.35,
    );
    return finish(filter(b, sr, 'low', 2100, 0.7), sr, 0.7, 0.0002);
  },
  purr: (sr, rnd) =>
    finish(
      env(filter(noise(sr, rnd), sr, 'low', 240, 1), sr, (t) => max(0, sin(t * TAU * 24)) ** 1.5 * (0.6 + 0.4 * sin(t * TAU))),
      sr,
      0.8,
      0.002,
    ),
  crowd: (sr, rnd) =>
    seamless(
      env(
        filter(noise(floor(sr * 5), rnd), sr, 'band', (t) => 480 + 130 * sin(t * 5.1), 1.1),
        sr,
        (t) => 0.7 + 0.3 * sin(t * 7.3) * sin(t * 2.1),
      ),
      sr,
      4,
      0.5,
    ),
} satisfies Record<string, Recipe>;
export type LoopName = keyof typeof LOOPS;

/** Drums and instruments of the music. */
export const KIT = {
  /** The darbuka: a deep stroke in the middle, a dry one on the rim. */
  dum: (sr, rnd) =>
    finish(
      add(
        tone(sr, 0.34, (t) => 78 + 46 * exp(-t / 0.018), hit(0.0015, 0.1)),
        burst(sr, 0.03, rnd, 'band', 900, 0.8, hit(0.0006, 0.006)),
        0.35,
      ),
      sr,
      0.9,
      0.03,
    ),
  tek: (sr, rnd) =>
    finish(
      add(
        bells(sr, 0.14, 760, [
          [1, 0.8, 0.028],
          [1.62, 0.7, 0.02],
          [2.37, 0.5, 0.013],
        ]),
        burst(sr, 0.06, rnd, 'band', 3300, 0.8, hit(0.0005, 0.007)),
        1.1,
      ),
      sr,
      0.6,
      0.01,
    ),
  kick: (sr) =>
    finish(
      tone(sr, 0.3, (t) => 46 + 120 * exp(-t / 0.022), hit(0.001, 0.09)),
      sr,
      0.95,
      0.03,
    ),
  snare: (sr, rnd) =>
    finish(
      add(
        burst(sr, 0.2, rnd, 'high', 1500, 0.7, hit(0.001, 0.05)),
        tone(sr, 0.12, () => 190, hit(0.001, 0.03)),
        0.8,
      ),
      sr,
      0.7,
      0.03,
    ),
  brush: (sr, rnd) =>
    finish(
      burst(sr, 0.18, rnd, 'band', 3800, 0.6, (t) => sin(min(1, t / 0.17) * PI) ** 0.7 * exp(-t / 0.07)),
      sr,
      0.45,
      0.02,
    ),
  hat: (sr, rnd) => finish(burst(sr, 0.07, rnd, 'high', 7200, 0.8, hit(0.0006, 0.013)), sr, 0.45, 0.01),
  openhat: (sr, rnd) => finish(burst(sr, 0.3, rnd, 'high', 6800, 0.8, hit(0.0008, 0.08)), sr, 0.42, 0.03),
  shaker: (sr, rnd) =>
    finish(
      burst(sr, 0.09, rnd, 'band', 5600, 0.9, (t) => sin(min(1, t / 0.085) * PI)),
      sr,
      0.35,
      0.01,
    ),
  tamb: (sr, rnd) =>
    finish(
      add(
        burst(sr, 0.16, rnd, 'high', 6000, 1, hit(0.001, 0.035)),
        bells(sr, 0.16, 5200, [
          [1, 1, 0.03],
          [1.31, 0.8, 0.03],
          [1.63, 0.6, 0.02],
        ]),
        0.5,
      ),
      sr,
      0.4,
      0.02,
    ),
  rim: (sr) =>
    finish(
      bells(
        sr,
        0.08,
        820,
        [
          [1, 1, 0.012],
          [2.2, 0.7, 0.008],
        ],
        1,
      ),
      sr,
      0.5,
      0.01,
    ),
  clap: (sr, rnd) => {
    const b = make(sr, 0.25);
    for (const at of [0, 0.011, 0.024]) add(b, burst(sr, 0.2, rnd, 'band', 1500, 1, hit(0.0008, at === 0.024 ? 0.05 : 0.006)), 0.8, floor(sr * at));
    return finish(b, sr, 0.6, 0.02);
  },
} satisfies Record<string, Recipe>;
export type DrumName = keyof typeof KIT;
