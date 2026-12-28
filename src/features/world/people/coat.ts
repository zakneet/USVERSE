export type Species = 'cat' | 'dog';
export const COATS = { cat: ['calico', 'ginger', 'grey', 'tuxedo', 'siamese', 'black'], dog: ['golden', 'corgi', 'husky', 'spots', 'choco', 'cream'] } as const;
export type CoatName = (typeof COATS)['cat'][number] | (typeof COATS)['dog'][number];
export type RGB = readonly [number, number, number];
/** Where things are on the standing animal. */
export type Marks = { eye: number[]; er: number; neck: number[]; ear: number[]; tail: number[][]; paw: number[]; foot: number[] };

const ss = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Soft lumps in space, 0 to 1. */
export function lumps(x: number, y: number, z: number) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [a, b, c] = [ss(x - i, 0, 1), ss(y - j, 0, 1), ss(z - k, 0, 1)];
  let s = 0;
  for (let q = 0; q < 8; q++) {
    const [u, v, w] = [q & 1, (q >> 1) & 1, q >> 2];
    s += hash(i + u, j + v, k + w) * (u ? a : 1 - a) * (v ? b : 1 - b) * (w ? c : 1 - c);
  }
  return s;
}

type Coat = { base: RGB; under?: RGB; dark?: RGB; second?: RGB; eyes?: RGB; paint: 'plain' | 'tabby' | 'patches' | 'tuxedo' | 'points' | 'mask' | 'spots' };
const WHITE: RGB = [0.8, 0.74, 0.66];
const TABLE: Record<CoatName, Coat> = {
  calico: { base: WHITE, dark: [0.62, 0.25, 0.06], second: [0.045, 0.034, 0.032], paint: 'patches' },
  ginger: { base: [0.62, 0.27, 0.075], under: [0.82, 0.62, 0.42], dark: [0.34, 0.11, 0.025], paint: 'tabby', eyes: [0.62, 0.42, 0.06] },
  grey: { base: [0.23, 0.215, 0.2], under: [0.62, 0.58, 0.53], dark: [0.055, 0.05, 0.048], paint: 'tabby' },
  tuxedo: { base: [0.02, 0.019, 0.022], under: WHITE, paint: 'tuxedo', eyes: [0.55, 0.5, 0.08] },
  siamese: { base: [0.72, 0.58, 0.43], dark: [0.055, 0.034, 0.027], paint: 'points', eyes: [0.1, 0.3, 0.72] },
  black: { base: [0.021, 0.019, 0.021], paint: 'plain', eyes: [0.66, 0.42, 0.05] },
  golden: { base: [0.62, 0.34, 0.115], under: [0.8, 0.58, 0.32], paint: 'plain' },
  corgi: { base: [0.6, 0.255, 0.07], under: WHITE, paint: 'tuxedo' },
  husky: { base: [0.105, 0.11, 0.125], under: WHITE, paint: 'mask', eyes: [0.16, 0.42, 0.78] },
  spots: { base: WHITE, dark: [0.05, 0.034, 0.028], second: [0.36, 0.15, 0.05], paint: 'spots' },
  choco: { base: [0.095, 0.042, 0.02], under: [0.16, 0.08, 0.04], paint: 'plain', eyes: [0.4, 0.22, 0.05] },
  cream: { base: [0.78, 0.62, 0.42], under: [0.86, 0.76, 0.6], paint: 'plain' },
};
export const eyesOf = (c: CoatName) => TABLE[c].eyes ?? null;
/** The colour a coat is known by, for buttons. */
export const swatch = (c: CoatName): RGB => TABLE[c].base;

/** The colour of the fur at a point of the standing animal. */
export function coatAt(name: CoatName, m: Marks, x: number, y: number, z: number): RGB {
  const c = TABLE[name];
  const ax = Math.abs(x);
  const [, ey, ez] = m.eye;
  const [, ny, nz] = m.neck;
  const t0 = m.tail[0];
  const headed = ss((y - ny) * 0.62 + (z - nz) * 0.78, 0.03, 0.085);
  const tail = ss(-z, -t0[2], -t0[2] + 0.03);
  const along = tail * Math.min(1, Math.hypot(y - t0[1], z - t0[2]) / 0.3);
  const legs = (1 - ss(y, 0.05, 0.2)) * (1 - tail);
  const paws = 1 - ss(y, 0.045, 0.075);
  const n = lumps(x * 38 + 5, y * 38, z * 38);
  const wide = n * 0.035;
  // Belly, breast, chin and muzzle.
  const belly = (1 - headed) * (1 - tail) * (1 - ss(y, ny - 0.105 + wide - 0.02, ny - 0.07 + wide - 0.02));
  const bib = (1 - ss(ax, 0.028 + wide, 0.05 + wide)) * ss(z, nz - 0.03, nz) * (1 - ss(y, ey - 0.045, ey - 0.025));
  const muzzle = 1 - ss(Math.hypot(ax * 1.05, (y - ey + 0.036) * 1.25, (z - ez - 0.03) * 0.7), 0.026, 0.044);
  const blaze = (1 - ss(ax, 0.006 + 0.012 * ss(ey + 0.03 - y, 0, 0.06), 0.013 + 0.014 * ss(ey + 0.03 - y, 0, 0.06))) * ss(z, ez - 0.07, ez - 0.03) * headed;
  const under = Math.min(1, belly * 0.9 + bib + muzzle);
  const shade = 0.93 + 0.14 * n;
  const lit = (q: RGB): RGB => [q[0] * shade, q[1] * shade, q[2] * shade];

  switch (c.paint) {
    case 'tabby': {
      const wob = lumps(x * 22, y * 22 + 9, z * 22) * 2.6;
      const ribs = Math.sin(z * 92 + wob * 1.6 + ax * 14) * (1 - headed) * (1 - tail) * ss(y, ny - 0.13, ny - 0.06);
      const back = (1 - ss(ax, 0.008, 0.02)) * ss(y, ny - 0.01, ny + 0.02) * (1 - headed);
      const rings = Math.sin(along * 34 + wob * 0.5) * tail;
      const bands = Math.sin(y * 125 + wob) * legs * (1 - paws);
      const brow = headed * ss(y, ey + 0.022, ey + 0.05) * Math.sin(ax * 260 + 1.2 + (z - ez) * 24) * ss(z, ez - 0.13, ez - 0.05);
      const cheek = headed * ss(ax, 0.062, 0.08) * (1 - ss(y, ey + 0.002, ey + 0.02)) * Math.sin(y * 210 + ax * 60);
      const k = ss(Math.max(ribs, rings, bands, brow, cheek * 0.8), 0.15, 0.6) * 0.85 + back * 0.6;
      return lit(mix(mix(c.base, c.dark!, Math.min(1, k)), c.under!, Math.min(1, under + paws * 0.8)));
    }
    case 'patches': {
      const a = lumps(x * 13 + 3.1, y * 11 + 1.7, z * 9 + 2.2);
      const b = lumps(x * 12 + 11.3, y * 10 + 4.4, z * 9 + 8.1);
      const breast = ss(z, nz - 0.02, nz + 0.02) * (1 - ss(ax, 0.045 + wide, 0.07 + wide));
      const top = Math.max(ss(y, ny - 0.075, ny - 0.03) * (1 - headed) * (1 - breast), tail * 0.9, headed * ss(y, ey + 0.012, ey + 0.03) * (1 - blaze));
      const left = headed * (x > 0 ? 1 : 0);
      const ginger = top * (headed > 0.5 ? left : ss(a, 0.47, 0.55));
      const black = top * (headed > 0.5 ? 1 - left : tail > 0.5 ? ss(along, 0.35, 0.42) : ss(b, 0.6, 0.67));
      return lit(mix(mix(c.base, c.dark!, ginger), c.second!, black * (1 - ginger * 0.4)));
    }
    case 'tuxedo':
      return lit(mix(c.base, c.under!, Math.min(1, under + paws + blaze + tail * ss(along, 0.8, 0.9))));
    case 'points': {
      const face = headed * (1 - ss(Math.hypot(ax, (y - ey + 0.018) * 0.9, (z - ez) * 0.8), 0.04, 0.095));
      const ears = headed * ss(y, m.ear[1] + 0.005, m.ear[1] + 0.03);
      return lit(mix(c.base, c.dark!, Math.min(1, face + ears + tail + (1 - ss(y, 0.05, 0.13)) * (1 - tail))));
    }
    case 'mask': {
      const cap = headed * ss(y, ey + 0.012 + ax * 0.25, ey + 0.03 + ax * 0.25) * (1 - blaze);
      const cape = (1 - headed) * ss(y, ny - 0.09 + wide, ny - 0.045 + wide) * (1 - bib);
      return lit(mix(c.under!, c.base, Math.min(1, cap + cape * (1 - tail) + tail * ss(y, t0[1] + 0.03, t0[1] + 0.07) * 0.9)));
    }
    case 'spots': {
      const a = lumps(x * 15 + 1.4, y * 13 + 7.7, z * 12 + 3.8);
      const ears = headed * Math.max(ss(ax, 0.082, 0.095) * ss(y, ey - 0.06, ey), (x > 0 ? 1 : 0) * (1 - ss(Math.hypot(ax - 0.055, y - ey - 0.008, (z - ez) * 0.7), 0.034, 0.045)));
      const spot = (1 - headed) * ss(a, 0.58, 0.63) * (1 - paws);
      return lit(mix(mix(c.base, c.dark!, spot), c.second!, ears));
    }
    default:
      return lit(mix(c.base, c.under ?? c.base, under * 0.8));
  }
}
