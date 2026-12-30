import { type AvatarSpec, type Face, HAIR_COLORS, IRISES, plainFace } from '@/design/components/avatar-spec';
import type { Presentation } from '@/lib/types';

/**
 * From a photo to an avatar, without the photo: what the face reader found
 * (478 points, which pixels are hair) and a few colours become the handful of
 * numbers an avatar is made of. Nothing here can tell who somebody is.
 */
export type Point = { x: number; y: number; z: number };
export type Picture = { data: Uint8ClampedArray; width: number; height: number };
/** Why a photo cannot be used. */
export type Trouble = 'none' | 'small' | 'turned' | 'dark';
export type HairLength = 'unseen' | 'buzz' | 'short' | 'bun' | 'bob' | 'long';
export type Reading = { face: Face; skin: string; hair: { length: HairLength; curl: number; color: string | null }; iris: string | null; beard: AvatarSpec['beard']; glasses: boolean };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
type Rgb = [number, number, number];
const hex = (c: Rgb) =>
  `#${c
    .map((v) =>
      Math.round(clamp(v, 0, 255))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const rgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Colours the way eyes compare them. */
export function lab([r, g, b]: Rgb): Rgb {
  const [x, y, z] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const X = f((0.4124 * x + 0.3576 * y + 0.1805 * z) / 0.9505);
  const Y = f(0.2126 * x + 0.7152 * y + 0.0722 * z);
  const Z = f((0.0193 * x + 0.1192 * y + 0.9505 * z) / 1.089);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
const apart = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const nearest = (c: string, among: readonly string[]) => {
  const v = lab(rgb(c));
  return among.reduce((best, o, i) => (apart(v, lab(rgb(o))) < apart(v, lab(rgb(among[best]))) ? i : best), 0);
};

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

/** Points of the face mesh that are measured. */
const M = { left: 454, right: 234, top: 10, chin: 152, jawL: 397, jawR: 172, nose: 1, noseTop: 168, noseLow: 2 };

/**
 * The average face of the same mesh, as shares of its width or height, and how
 * far people usually are from it: that much makes a trait half as strong as it can be.
 */
const AVERAGE = {
  tall: [1.1525, 0.075],
  jaw: [0.7751, 0.055],
  eyes: [0.1733, 0.016],
  gap: [0.2422, 0.022],
  nose: [0.243, 0.034],
  noseLong: [0.307, 0.026],
  mouth: [0.334, 0.04],
  lips: [0.1137, 0.032],
  brow: [0.0372, 0.011],
} as const;

export function traits(p: Point[], w: number, h: number, smile = 0): Face {
  const d = (a: number, b: number) => Math.hypot((p[a].x - p[b].x) * w, (p[a].y - p[b].y) * h, (p[a].z - p[b].z) * w);
  const W = d(M.left, M.right);
  const H = d(M.top, M.chin);
  const far = (k: keyof typeof AVERAGE, v: number) => clamp(((v - AVERAGE[k][0]) / AVERAGE[k][1]) * 0.5, -1, 1);
  const tall = far('tall', H / W);
  return {
    ...plainFace(),
    wide: -tall * 0.7,
    long: tall,
    jaw: far('jaw', d(M.jawL, M.jawR) / W),
    eyes: far('eyes', (d(33, 133) + d(362, 263)) / 2 / W),
    gap: far('gap', d(133, 362) / W),
    nose: far('nose', d(129, 358) / W),
    noseLong: far('noseLong', d(M.noseTop, M.noseLow) / H),
    // A smile widens the mouth and thins the lips: that is not how the face is at rest.
    mouth: far('mouth', d(61, 291) / W / (1 + 0.26 * smile)),
    lips: far('lips', (d(0, 13) + d(14, 17)) / H / (1 - 0.18 * smile)),
    brow: far('brow', (d(105, 52) + d(334, 282)) / 2 / H),
  };
}

/** Is the face large enough, and looking at us? */
export function trouble(p: Point[], w: number, h: number): Trouble | null {
  const flat = (a: number, b: number) => Math.hypot((p[a].x - p[b].x) * w, (p[a].y - p[b].y) * h);
  if (flat(M.left, M.right) < 90) return 'small';
  const [l, r] = [flat(M.nose, M.left), flat(M.nose, M.right)];
  return Math.min(l, r) / Math.max(l, r) < 0.5 ? 'turned' : null;
}

/** The middle colour of small discs around points, leaving out hair. */
function around(pic: Picture, p: Point[], ids: number[], size: number, hair: Uint8Array | null): Rgb | null {
  const { data, width: w, height: h } = pic;
  const mid: Rgb[] = [];
  for (const id of ids) {
    const cx = p[id].x * w;
    const cy = p[id].y * h;
    const px: Rgb[] = [];
    const r = Math.max(2, Math.round(size));
    for (let y = Math.max(0, Math.round(cy) - r); y <= Math.min(h - 1, cy + r); y++)
      for (let x = Math.max(0, Math.round(cx) - r); x <= Math.min(w - 1, cx + r); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > r * r || hair?.[y * w + x]) continue;
        const i = (y * w + x) * 4;
        px.push([data[i], data[i + 1], data[i + 2]]);
      }
    if (px.length > 6) mid.push([0, 1, 2].map((c) => median(px.map((q) => q[c]))) as Rgb);
  }
  if (!mid.length) return null;
  // One cheek is often in the shade: the lighter half of the discs speaks for the skin.
  mid.sort((a, b) => luma(...b) - luma(...a));
  const half = mid.slice(0, Math.ceil(mid.length / 2));
  return [0, 1, 2].map((c) => half.reduce((s, q) => s + q[c], 0) / half.length) as Rgb;
}

/** What to do in front of the camera; `hold` when the picture can be taken. */
export type Hint = 'none' | 'far' | 'near' | 'aside' | 'turned' | 'dark' | 'hold';
/** Where the face should be, in pixels of the picture. */
export type Oval = { x: number; y: number; rx: number; ry: number };

export function aim(pic: Picture, p: Point[], oval: Oval): Hint {
  const at = (i: number) => [p[i].x * pic.width, p[i].y * pic.height];
  const [l, r, t, b] = [at(M.left), at(M.right), at(M.top), at(M.chin)];
  const wide = Math.hypot(l[0] - r[0], l[1] - r[1]);
  const [x, y] = [(l[0] + r[0]) / 2, (t[1] + b[1]) / 2];
  const how = trouble(p, pic.width, pic.height);
  if (wide < oval.rx * 1.05) return 'far';
  if (wide > oval.rx * 2.15) return 'near';
  if (Math.abs(x - oval.x) > oval.rx * 0.4 || Math.abs(y - oval.y) > oval.ry * 0.35) return 'aside';
  if (how === 'turned') return 'turned';
  const skin = around(pic, p, [50, 280, 151], wide * 0.04, null);
  return skin && luma(...skin) < 48 ? 'dark' : 'hold';
}

/** How much brighter the photo should be for its lightest parts to be white. */
export function exposure({ data }: Picture) {
  const bins = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i < data.length; i += 4 * 7) {
    bins[Math.round(luma(data[i], data[i + 1], data[i + 2]))]++;
    n++;
  }
  let v = 255;
  for (let seen = 0; v > 1; v--) {
    seen += bins[v];
    if (seen > n * 0.04) break;
  }
  return clamp(228 / v, 1, 1.35);
}

/** How light each of the six skins looks on our characters by day: that is what a photo is compared with. */
const SEEN = [82, 77, 70, 62, 52, 36];

/** Where a skin lies between the six of the app. */
export function toneOf(color: string) {
  const L = lab(rgb(color))[0];
  let t = 0;
  if (L <= SEEN[SEEN.length - 1]) t = SEEN.length - 1;
  else for (let i = 0; i < SEEN.length - 1; i++) if (L <= SEEN[i] && L > SEEN[i + 1]) t = i + (SEEN[i] - L) / (SEEN[i] - SEEN[i + 1]);
  const tone = Math.round(t * 100) / 100;
  return { skin: Math.round(tone), tone };
}

export function irisIndex(color: string) {
  const [r, g, b] = rgb(color);
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  const L = lab([r, g, b])[0];
  // Eyes of one colour differ mostly in light: green and blue only show against red.
  if (L > 32 && b > r * 1.04) return hi - lo < 22 ? 5 : 4;
  if (L > 34 && g > r * 1.02) return 3;
  if (L > 46 && hi - lo < 16) return 5;
  return nearest(color, IRISES.slice(0, 3));
}

/** Reads the hair: how long, how curly, which colour. */
export function hairOfPhoto(pic: Picture, p: Point[], mask: Uint8Array): Reading['hair'] {
  const { data, width: w, height: h } = pic;
  const at = (i: number) => [p[i].x * w, p[i].y * h];
  const [ex, ey] = [(at(33)[0] + at(263)[0]) / 2, (at(33)[1] + at(263)[1]) / 2];
  const [tx, ty] = at(M.top);
  const [bx, by] = at(M.chin);
  const H = Math.hypot(tx - bx, ty - by);
  const W = Math.hypot(at(M.left)[0] - at(M.right)[0], at(M.left)[1] - at(M.right)[1]);
  const [dx, dy] = [(bx - tx) / H, (by - ty) / H];
  const top = ((tx - ex) * dx + (ty - ey) * dy) / H;
  const face = (W * H * Math.PI) / 4;
  const jump = Math.max(1, Math.round(W / 130));
  const side: number[] = [];
  const all: number[] = [];
  const spots: [number, number][] = [];
  const tones: Rgb[] = [];
  let low = 0;
  for (let y = 0; y < h; y += jump)
    for (let x = 0; x < w; x += jump) {
      if (!mask[y * w + x]) continue;
      const u = ((x - ex) * dy - (y - ey) * dx) / W;
      const v = ((x - ex) * dx + (y - ey) * dy) / H;
      if (Math.abs(u) > 1.6) continue;
      all.push(v);
      if (Math.abs(u) > 0.36) side.push(v);
      if (v > 0.72) low++;
      spots.push([u, v]);
      const i = (y * w + x) * 4;
      tones.push([data[i], data[i + 1], data[i + 2]]);
    }
  const area = (n: number) => (n * jump * jump) / face;
  if (area(all.length) < 0.05) return { length: 'unseen', curl: 0, color: null };
  const share = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))] ?? 0;
  const drop = side.length ? share(side, 0.96) : 0;
  const peak = share(all, 0.004);
  const crown = top - peak;
  // A bun is a small ball on top; a head narrows much later.
  const tip = spots.filter(([, v]) => v < peak + 0.15).map(([u]) => u);
  const tipWide = tip.length > 8 ? share(tip, 0.96) - share(tip, 0.04) : 9;
  const length: HairLength = drop > 0.8 && area(low) > 0.08 ? 'long' : crown > 0.3 && tipWide < 0.46 && drop < 0.4 ? 'bun' : drop > 0.38 ? 'bob' : crown < 0.085 ? 'buzz' : 'short';
  // The darkest and the shiniest strands say little about the colour.
  tones.sort((a, b) => luma(...a) - luma(...b));
  const mid = tones.slice(Math.floor(tones.length * 0.35), Math.ceil(tones.length * 0.8));
  const color = [0, 1, 2].map((c) => mid.reduce((s, q) => s + q[c], 0) / mid.length) as Rgb;
  return { length, curl: curlOf(pic, mask, W / 150), color: hex(color) };
}

/** 0 for strands that run together, towards 1 for hair that winds: how much neighbouring edges disagree. */
export function curlOf({ data, width: w, height: h }: Picture, mask: Uint8Array, unit: number) {
  const s = Math.max(1, unit);
  const [cols, rows] = [Math.floor(w / s), Math.floor(h / s)];
  const g = new Float32Array(cols * rows);
  const on = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = Math.floor(y * s) * w + Math.floor(x * s);
      g[y * cols + x] = luma(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
      on[y * cols + x] = mask[i];
    }
  let sum = 0;
  let weight = 0;
  const R = 5;
  for (let y = R + 1; y < rows - R - 1; y += 3)
    for (let x = R + 1; x < cols - R - 1; x += 3) {
      let [xx, yy, xy] = [0, 0, 0];
      let inside = true;
      for (let j = -R; j <= R && inside; j++)
        for (let i = -R; i <= R; i++) {
          const k = (y + j) * cols + x + i;
          if (!on[k]) {
            inside = false;
            break;
          }
          const gx = g[k + 1] - g[k - 1];
          const gy = g[k + cols] - g[k - cols];
          xx += gx * gx;
          yy += gy * gy;
          xy += gx * gy;
        }
      const e = xx + yy;
      if (!inside || e < 400) continue;
      const k = Math.sqrt(e);
      sum += k * (1 - Math.hypot(xx - yy, 2 * xy) / e);
      weight += k;
    }
  return weight ? clamp(sum / weight, 0, 1) : 0;
}

/** How light a patch is, and how uneven: hairs make a surface rough, a shadow does not. */
function patch({ data, width: w, height: h }: Picture, p: Point[], ids: number[], size: number) {
  const each = ids.map((id) => {
    const [cx, cy, r] = [p[id].x * w, p[id].y * h, Math.max(3, Math.round(size))];
    let [n, sum, rough] = [0, 0, 0];
    const l = (x: number, y: number) => {
      const i = (Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))) * 4;
      return luma(data[i], data[i + 1], data[i + 2]);
    };
    const d = Math.max(1, Math.round(size / 5));
    for (let y = Math.round(cy) - r; y <= cy + r; y++)
      for (let x = Math.round(cx) - r; x <= cx + r; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
        const v = l(x, y);
        sum += v;
        rough += Math.abs(2 * v - l(x - d, y) - l(x + d, y)) + Math.abs(2 * v - l(x, y - d) - l(x, y + d));
        n++;
      }
    const v = sum / n;
    return { light: lab([v, v, v])[0], rough: rough / n / Math.max(12, v) };
  });
  return { light: median(each.map((e) => e.light)), rough: median(each.map((e) => e.rough)) };
}

/** Hair on the face makes chin, jaw and upper lip darker than the cheeks, and rougher. */
export function beardOf(pic: Picture, p: Point[], size: number): AvatarSpec['beard'] {
  const cheek = patch(pic, p, [50, 280, 117, 346], size);
  /** 2 for a grown beard, 1 for a few days, 0 for skin. */
  const grown = (ids: number[], s = size) => {
    const c = patch(pic, p, ids, s);
    const [dark, rough] = [cheek.light - c.light, c.rough - cheek.rough];
    if (dark > 15 && (rough > 0.05 || dark > 34)) return 2;
    return dark > 9 && rough > 0.025 ? 1 : 0;
  };
  const chin = grown([199, 200, 175]);
  const jaw = grown([136, 365, 135, 364, 169, 394]);
  const lip = grown([165, 391, 167, 393], size * 0.6);
  if (chin === 2) return jaw === 2 ? 'full' : 'goatee';
  if (lip === 2 && !jaw) return 'moustache';
  return chin && jaw ? 'stubble' : 'none';
}

/**
 * How far a line across the top of the nose stands out from the skin above and below it.
 * That skin is smooth (under 0.05 in every picture tried) unless glasses rest on it (0.3).
 */
export function bridgeOf({ data, width: w, height: h }: Picture, p: Point[]) {
  const W = Math.hypot((p[M.left].x - p[M.right].x) * w, (p[M.left].y - p[M.right].y) * h);
  const down = [(p[M.chin].x - p[M.top].x) * w, (p[M.chin].y - p[M.top].y) * h];
  const long = Math.hypot(down[0], down[1]);
  const [vx, vy] = [down[0] / long, down[1] / long];
  const l = (x: number, y: number) => {
    const i = (clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)) * 4;
    return luma(data[i], data[i + 1], data[i + 2]);
  };
  const d = W * 0.022;
  const paths = [-2, -1, 0, 1, 2].map((c) => {
    const [ox, oy] = [p[168].x * w + vy * c * 0.012 * W, p[168].y * h - vx * c * 0.012 * W];
    const at = (s: number) => l(ox + vx * s, oy + vy * s);
    let best = 0;
    for (let s = -0.05 * W; s <= 0.12 * W; s += Math.max(1, W * 0.004)) {
      const [a, b, mid] = [at(s - d), at(s + d), at(s)];
      // Darker than both sides, or lighter than both: a line, not the edge of a shadow.
      best = Math.max(best, (Math.min(a, b) - mid) / Math.max(20, Math.min(a, b)), (mid - Math.max(a, b)) / Math.max(20, Math.max(a, b)));
    }
    return best;
  });
  return median(paths);
}

/** The coloured ring of the eyes: below the shade of the lid, without the pupil, the reflections and the white. */
function ringOf({ data, width: w, height: h }: Picture, p: Point[]): Rgb | null {
  if (p.length < 478) return null;
  const px: Rgb[] = [];
  for (const [mid, a, b] of [
    [468, 469, 471],
    [473, 474, 476],
  ]) {
    const r = Math.hypot((p[a].x - p[b].x) * w, (p[a].y - p[b].y) * h) / 2;
    if (r < 5) return null;
    const [cx, cy] = [p[mid].x * w, p[mid].y * h];
    for (let y = Math.max(0, Math.round(cy - r * 0.25)); y <= Math.min(h - 1, cy + r * 0.75); y++)
      for (let x = Math.max(0, Math.round(cx - r)); x <= Math.min(w - 1, cx + r); x++) {
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d < 0.48 || d > 0.8) continue;
        const i = (y * w + x) * 4;
        const c: Rgb = [data[i], data[i + 1], data[i + 2]];
        const [hi, lo] = [Math.max(...c), Math.min(...c)];
        if (hi > 175 && hi - lo < hi * 0.22) continue;
        px.push(c);
      }
  }
  if (px.length < 24) return null;
  return [0, 1, 2].map((k) => median(px.map((q) => q[k]))) as Rgb;
}

/** Everything the photo tells. The picture itself is not kept. */
export function read(pic: Picture, p: Point[], mask: Uint8Array, smile: number): Reading | Trouble {
  const { width: w, height: h } = pic;
  const bad = trouble(p, w, h);
  if (bad) return bad;
  const W = Math.hypot((p[M.left].x - p[M.right].x) * w, (p[M.left].y - p[M.right].y) * h);
  const gain = exposure(pic);
  const lit = (c: Rgb) => hex(c.map((v) => v * gain) as Rgb);
  const skin = around(pic, p, [50, 280, 117, 346, 151, 108, 337], W * 0.035, mask);
  if (!skin || luma(...skin) * gain < 28) return 'dark';
  const hair = hairOfPhoto(pic, p, mask);
  const iris = ringOf(pic, p);
  return {
    face: traits(p, w, h, smile),
    skin: lit(skin),
    hair: { ...hair, color: hair.color && lit(rgb(hair.color)) },
    iris: iris && lit(iris),
    beard: beardOf(pic, p, W * 0.03),
    glasses: bridgeOf(pic, p) > 0.13,
  };
}

const STYLE: Record<Exclude<HairLength, 'unseen'>, [AvatarSpec['hair'], AvatarSpec['hair'], AvatarSpec['hair']]> = {
  buzz: ['buzz', 'buzz', 'buzz'],
  short: ['short', 'short', 'curly'],
  bun: ['bun', 'bun', 'bun'],
  bob: ['bob', 'bob', 'curly'],
  long: ['long', 'wavy', 'curls'],
};

/** The avatar of a reading. What a photo cannot tell stays as it was. */
export function avatarFrom(r: Reading, was: AvatarSpec, presentation: Presentation): AvatarSpec {
  const { length, curl, color } = r.hair;
  const step = (v: number) => Math.round(v * 20) / 20;
  return {
    ...was,
    ...toneOf(r.skin),
    // Hair tied behind the head looks short from the front.
    hair: length === 'unseen' ? was.hair : presentation === 'girl' && curl <= 0.55 && (length === 'short' || length === 'buzz') ? 'bun' : STYLE[length][curl > 0.55 ? 2 : curl > 0.42 ? 1 : 0],
    hairColor: color ? nearest(color, HAIR_COLORS) : was.hairColor,
    // Hair darker than our darkest would lose its strands.
    dye: color && lab(rgb(color))[0] > 13 ? color : null,
    iris: r.iris ? irisIndex(r.iris) : was.iris,
    beard: presentation === 'girl' ? 'none' : r.beard,
    accessory: r.glasses ? 'glasses' : was.accessory,
    eyes: 'round',
    face: Object.fromEntries(Object.entries(r.face).map(([k, v]) => [k, step(v)])) as Face,
    made: 'photo',
  };
}
