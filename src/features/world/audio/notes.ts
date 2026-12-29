/** Notes of the instruments, worked out on the device when the music first needs them. */
export type Rnd = () => number;
type Buf = Float32Array<ArrayBuffer>;
const TAU = Math.PI * 2;
const { abs, exp, floor, max, min, sin, cos } = Math;

/** Loudest point brought to `top`, and no click at the end. */
function finish(b: Buf, sr: number, top: number, tail: number): Buf {
  let p = 1e-9;
  for (const v of b) p = max(p, abs(v));
  const n = min(b.length, floor(sr * tail));
  for (let i = 0; i < b.length; i++) b[i] = (b[i] / p) * top * min(1, (b.length - 1 - i) / n);
  return b;
}
/** Adds a dying sine: turned a little further each sample, which is far cheaper than asking for its value. */
function ring(b: Buf, sr: number, f: number, gain: number, decay: number, attack = 0.0015) {
  if (f > sr * 0.45) return;
  const k = exp(-1 / (decay * sr));
  const [c, s] = [cos((TAU * f) / sr) * k, sin((TAU * f) / sr) * k];
  let [x, y] = [gain, 0];
  const up = attack * sr;
  for (let i = 0; i < b.length; i++) {
    b[i] += y * (i < up ? i / up : 1);
    const nx = x * c - y * s;
    y = x * s + y * c;
    x = nx;
    if (abs(x) + abs(y) < 1e-5) break;
  }
}
/** One resonance of a wooden body or a filter that lets a band through. */
function band(b: Buf, sr: number, f: number, q: number): Buf {
  const w = (TAU * min(f, sr * 0.45)) / sr;
  const al = sin(w) / (2 * q);
  const [g, a1, a2] = [al / (1 + al), (-2 * cos(w)) / (1 + al), (1 - al) / (1 + al)];
  const out = new Float32Array(b.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < b.length; i++) {
    const x = b[i];
    const y = g * (x - x2) - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    out[i] = y;
  }
  return out;
}
/** Two gentle low-pass steps whose corner may move. */
function soften(b: Buf, sr: number, f: (t: number) => number): Buf {
  let [p, q, k] = [0, 0, 0];
  for (let i = 0; i < b.length; i++) {
    if (i % 64 === 0) k = 1 - exp((-TAU * f(i / sr)) / sr);
    p += (b[i] - p) * k;
    q += (p - q) * k;
    b[i] = q;
  }
  return b;
}
const saws = (sr: number, seconds: number, parts: [number, number][]): Buf => {
  const b = new Float32Array(floor(sr * seconds));
  for (const [f, g] of parts) {
    const d = f / sr;
    let p = 0.13;
    for (let i = 0; i < b.length; i++) {
      p += d;
      if (p >= 1) p -= 1;
      // The corner is rounded off, or it would whistle.
      const e = p < d ? p / d : p > 1 - d ? (p - 1) / d : 0;
      b[i] += g * (2 * p - 1 - (p < d ? 2 * e - e * e - 1 : p > 1 - d ? e * e + 2 * e + 1 : 0));
    }
  }
  return b;
};

/** A plucked string (Karplus and Strong's loop), warm or bright. */
export function pluck(sr: number, rnd: Rnd, f: number, seconds = 1.6, bright = 0.5, damp = 0.996): Buf {
  // The loop's own filter adds a little delay: take it off, or high notes come out flat.
  const mix = 0.5 - 0.45 * bright;
  const n = max(2, sr / f - mix);
  const len = floor(n);
  const frac = n - len;
  const line = new Float32Array(len + 1);
  let lp = 0;
  for (let i = 0; i <= len; i++) {
    lp += (rnd() * 2 - 1 - lp) * (0.25 + 0.7 * bright);
    line[i] = lp * (i < len * 0.5 ? 1 : 0.7);
  }
  const b = new Float32Array(floor(sr * seconds));
  let k = 0;
  let prev = 0;
  for (let i = 0; i < b.length; i++) {
    const a = line[k];
    const c = line[(k + 1) % (len + 1)];
    const v = a + (c - a) * (1 - frac);
    line[k] = damp * (v * (1 - mix) + prev * mix);
    prev = v;
    k = (k + 1) % (len + 1);
    b[i] = v;
  }
  const [lo, hi] = [band(b, sr, 210, 1.4), band(b, sr, 430, 1.6)];
  for (let i = 0; i < b.length; i++) b[i] += lo[i] * 0.7 + hi[i] * 0.5;
  return finish(b, sr, 0.85, 0.05);
}

export type Voice = 'guitar' | 'harp' | 'mandolin' | 'bass' | 'box' | 'marimba' | 'piano' | 'accordion' | 'pizz' | 'stab' | 'oud';
/** One note of an instrument. */
export function note(sr: number, rnd: Rnd, v: Voice, f: number): Buf {
  const make = (seconds: number) => new Float32Array(floor(sr * seconds));
  const shape = (b: Buf, e: (t: number) => number) => {
    for (let i = 0; i < b.length; i++) b[i] *= e(i / sr);
    return b;
  };
  switch (v) {
    case 'guitar':
      return pluck(sr, rnd, f, 1.9, 0.42, 0.9965);
    case 'harp':
      return pluck(sr, rnd, f, 2.2, 0.28, 0.998);
    case 'mandolin': {
      const [a, b] = [pluck(sr, rnd, f, 0.7, 0.85, 0.992), pluck(sr, rnd, f * 1.004, 0.7, 0.85, 0.992)];
      for (let i = 0; i < a.length; i++) a[i] += b[i];
      return finish(a, sr, 0.7, 0.05);
    }
    case 'oud': {
      // Two strings a hair apart, a short neck without frets, a round and dark body.
      const [a, b] = [pluck(sr, rnd, f, 1.1, 0.36, 0.9915), pluck(sr, rnd, f * 1.0025, 1.1, 0.3, 0.9915)];
      const low = band(a, sr, 170, 1.2);
      for (let i = 0; i < a.length; i++) a[i] = a[i] + b[i] * 0.8 + low[i] * 0.6;
      return finish(
        shape(a, (t) => 0.35 + 0.65 * exp(-t / 0.3)),
        sr,
        0.8,
        0.08,
      );
    }
    case 'pizz':
      return finish(
        shape(pluck(sr, rnd, f, 0.5, 0.2, 0.985), (t) => exp(-t / 0.14)),
        sr,
        0.8,
        0.03,
      );
    case 'bass': {
      const b = make(0.7);
      ring(b, sr, f, 1, 0.26, 0.004);
      ring(b, sr, f * 2, 0.34, 0.17, 0.003);
      ring(b, sr, f * 3, 0.2, 0.09, 0.002);
      ring(b, sr, f * 4, 0.1, 0.05, 0.002);
      return finish(b, sr, 0.9, 0.05);
    }
    case 'box': {
      const b = make(1.6);
      ring(b, sr, f, 1, 0.5);
      ring(b, sr, f * 2, 0.18, 0.3);
      ring(b, sr, f * 4.07, 0.22, 0.1);
      ring(b, sr, f * 6.3, 0.1, 0.05);
      return finish(b, sr, 0.65, 0.1);
    }
    case 'marimba': {
      const b = make(0.7);
      ring(b, sr, f, 1, 0.16);
      ring(b, sr, f * 3.93, 0.3, 0.05);
      ring(b, sr, f * 9.2, 0.1, 0.02);
      return finish(b, sr, 0.75, 0.05);
    }
    case 'piano': {
      const b = make(2);
      for (let k = 1; k < 9; k++) ring(b, sr, f * k * Math.sqrt(1 + 0.0004 * k * k), 0.9 / k ** 1.25, 0.9 / (0.9 + k * 0.55), 0.003);
      return finish(b, sr, 0.8, 0.15);
    }
    case 'accordion': {
      const b = soften(
        saws(sr, 0.5, [
          [f, 1],
          [f * 1.006, 0.8],
          [f * 2.003, 0.22],
        ]),
        sr,
        () => 2900,
      );
      return finish(
        shape(b, (t) => min(1, t / 0.02) * min(1, max(0, 0.5 - t) / 0.12)),
        sr,
        0.55,
        0.02,
      );
    }
    case 'stab': {
      const b = soften(
        saws(sr, 0.3, [
          [f, 1],
          [f * 1.008, 0.9],
        ]),
        sr,
        (t) => 800 + 3600 * exp(-t / 0.05),
      );
      return finish(
        shape(b, (t) => min(1, t / 0.004) * exp(-t / 0.08)),
        sr,
        0.6,
        0.03,
      );
    }
  }
}
