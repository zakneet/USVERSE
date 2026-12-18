/**
 * Procedural surface patterns. Pure functions that paint an RGBA buffer, so
 * every material in the library has a believable texture with zero assets.
 * One buffer = one tile of `MaterialDef.scale` metres; tiles repeat seamlessly.
 */
import { hexRgb, type MaterialDef } from '../catalog/materials';

type RGB = [number, number, number];

// ───────────────────────────────── seamless value noise
function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 100000) / 100000;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Value noise with period `p` cells, so it tiles across the texture edge. */
function noise(u: number, v: number, p: number, seed = 1) {
  const x = u * p;
  const y = v * p;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const w = (n: number) => ((n % p) + p) % p;
  const a = hash(w(x0), w(y0), seed);
  const b = hash(w(x0 + 1), w(y0), seed);
  const c = hash(w(x0), w(y0 + 1), seed);
  const d = hash(w(x0 + 1), w(y0 + 1), seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(u: number, v: number, p: number, octaves = 4, seed = 1) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(u, v, p << i, seed + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const frac = (x: number) => x - Math.floor(x);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const line = (d: number, w: number) => (d < w ? 1 - d / w : 0);

/** Distance from `t` (in cell units) to the nearest integer. */
const edge = (t: number) => Math.min(frac(t), 1 - frac(t));

type Painter = (u: number, v: number) => RGB;

function painter(def: MaterialDef, base: RGB, alt: RGB): Painter {
  switch (def.pattern) {
    case 'planks': {
      const rows = 8;
      return (u, v) => {
        const row = Math.floor(v * rows);
        const off = hash(row, 3, 7);
        const pieces = 2;
        const uu = frac(u + off);
        const piece = Math.floor(uu * pieces);
        const board = hash(row, piece, 11);
        const grain = fbm(u * 0.5 + board, v * 4, 8, 3, row + 1);
        const streak = 0.5 + 0.5 * Math.sin((v * rows * 6 + grain * 6) * Math.PI);
        let c = mix(base, alt, clamp01(board * 0.7 + streak * 0.25));
        c = shade(c, 0.94 + grain * 0.12);
        const seam = Math.max(line(edge(v * rows) / rows, 0.0025), line(edge(uu * pieces) / pieces, 0.0018));
        return mix(c, shade(alt, 0.55), seam * 0.85);
      };
    }
    case 'herringbone': {
      const k = 6;
      return (u, v) => {
        const col = Math.floor(u * k);
        const cu = frac(u * k);
        const s = v * k * 2 + (col % 2 === 0 ? cu : 1 - cu);
        const board = Math.floor(s);
        const tone = hash(col, board, 5);
        const grain = fbm(u * 2, v * 2 + tone, 8, 3, col + 3);
        let c = mix(base, alt, clamp01(tone * 0.8 + grain * 0.2));
        c = shade(c, 0.95 + grain * 0.1);
        const seam = Math.max(line(edge(s), 0.06), line(edge(u * k), 0.025));
        return mix(c, shade(alt, 0.5), seam * 0.8);
      };
    }
    case 'grain':
      return (u, v) => {
        const g = fbm(u * 0.4, v * 3, 8, 4, 2);
        const ring = 0.5 + 0.5 * Math.sin((v * 22 + g * 8) * Math.PI);
        return shade(mix(base, alt, ring * 0.45), 0.95 + g * 0.1);
      };
    case 'marble':
      return (u, v) => {
        const n = fbm(u, v, 4, 5, 9);
        const vein = Math.abs(Math.sin((u * 3 + v * 2 + n * 3.2) * Math.PI));
        const fine = Math.abs(Math.sin((u * 7 - v * 5 + fbm(u, v, 8, 4, 4) * 5) * Math.PI));
        let c = shade(base, 0.97 + n * 0.06);
        c = mix(c, alt, (1 - clamp01(vein / 0.06)) * 0.75);
        return mix(c, alt, (1 - clamp01(fine / 0.025)) * 0.35);
      };
    case 'terrazzo': {
      const chips: { x: number; y: number; r: number; c: RGB }[] = [];
      const palette: RGB[] = [alt, shade(alt, 0.6), mix(base, alt, 0.4), [235, 235, 232], shade(base, 0.7)];
      for (let i = 0; i < 140; i++) chips.push({ x: hash(i, 1, 3), y: hash(i, 2, 3), r: 0.008 + hash(i, 3, 3) * 0.022, c: palette[i % palette.length] });
      return (u, v) => {
        let c = shade(base, 0.96 + fbm(u, v, 8, 3, 6) * 0.08);
        for (const ch of chips) {
          const dx = Math.min(Math.abs(u - ch.x), 1 - Math.abs(u - ch.x));
          const dy = Math.min(Math.abs(v - ch.y), 1 - Math.abs(v - ch.y));
          if (dx * dx + dy * dy * 1.6 < ch.r * ch.r) {
            c = ch.c;
            break;
          }
        }
        return c;
      };
    }
    case 'stone':
    case 'slate': {
      const rows = def.pattern === 'slate' ? 6 : 4;
      return (u, v) => {
        const row = Math.floor(v * rows);
        const cols = def.pattern === 'slate' ? 4 : 3;
        const uu = frac(u + (row % 2) * (0.5 / cols));
        const col = Math.floor(uu * cols);
        const tone = hash(row, col, 13);
        const n = fbm(u, v, 8, 4, row * 7 + col);
        const c = shade(mix(base, alt, tone * 0.8), 0.92 + n * 0.16);
        const joint = Math.max(line(edge(v * rows) / rows, 0.004), line(edge(uu * cols) / cols, 0.004));
        return mix(c, shade(alt, 0.65), joint * 0.9);
      };
    }
    case 'ledgestone': {
      // Stacked stone: thin rows of different heights, stones of different lengths, deep joints.
      const rows = [0];
      for (let i = 0; i < 12; i++) rows.push(rows[i] + 0.55 + hash(i, 1, 51) * 0.9);
      const edges = rows.map((r) => r / rows[rows.length - 1]);
      const cuts = edges.slice(1).map((_, i) => {
        const at = [0];
        while (at[at.length - 1] < 1) at.push(at[at.length - 1] + 0.14 + hash(i, at.length, 53) * 0.32);
        const end = at[at.length - 1];
        return at.map((x) => x / end);
      });
      return (u, v) => {
        let row = 0;
        while (row < cuts.length - 1 && v >= edges[row + 1]) row++;
        const cut = cuts[row];
        const uu = frac(u + hash(row, 2, 57));
        let k = 0;
        while (k < cut.length - 2 && uu >= cut[k + 1]) k++;
        const tone = hash(row, k, 59);
        const n = fbm(u, v, 16, 4, row * 5 + k);
        const c = shade(mix(base, alt, tone * 0.6), 0.86 + n * 0.26 - (tone > 0.88 ? 0.1 : 0));
        const joint = Math.max(line(Math.min(v - edges[row], edges[row + 1] - v), 0.006), line(Math.min(uu - cut[k], cut[k + 1] - uu), 0.005));
        return mix(c, shade(alt, 0.42), joint * 0.9);
      };
    }
    case 'fluted': {
      // Reeded panels: rounded vertical flutes with the wood grain running along them.
      const flutes = 12;
      return (u, v) => {
        const x = frac(u * flutes) * 2 - 1;
        const round = Math.sqrt(Math.max(0, 1 - x * x));
        const g = fbm(u * 3, v * 0.5, 8, 3, 2);
        const ring = 0.5 + 0.5 * Math.sin((u * 40 + g * 6) * Math.PI);
        const c = shade(mix(base, alt, ring * 0.35), 0.66 + round * 0.38);
        return mix(c, shade(alt, 0.45), line(edge(u * flutes), 0.08));
      };
    }
    case 'concrete':
      return (u, v) => {
        const n = fbm(u, v, 4, 5, 21);
        const pore = hash(Math.floor(u * 512), Math.floor(v * 512), 9) > 0.992 ? 0.82 : 1;
        return shade(mix(base, alt, n * 0.5), (0.95 + n * 0.1) * pore);
      };
    case 'tiles':
    case 'checker':
    case 'zellige': {
      const n = def.pattern === 'tiles' ? 4 : def.pattern === 'checker' ? 4 : 5;
      const grout = def.pattern === 'zellige' ? 0.012 : 0.006;
      return (u, v) => {
        const cx = Math.floor(u * n);
        const cy = Math.floor(v * n);
        const tone = hash(cx, cy, 31);
        let c: RGB;
        if (def.pattern === 'checker') c = (cx + cy) % 2 === 0 ? base : alt;
        else if (def.pattern === 'zellige') {
          const glaze = fbm(u, v, 16, 3, cx * 13 + cy);
          c = shade(mix(base, alt, tone), 0.88 + glaze * 0.24);
        } else c = shade(base, 0.97 + tone * 0.06);
        const g = Math.max(line(edge(u * n) / n, grout), line(edge(v * n) / n, grout));
        const groutColor: RGB = def.pattern === 'checker' ? mix(base, alt, 0.5) : def.pattern === 'zellige' ? [232, 226, 214] : alt;
        return mix(c, groutColor, g);
      };
    }
    case 'subway':
    case 'brick': {
      const rows = def.pattern === 'brick' ? 12 : 10;
      const cols = def.pattern === 'brick' ? 4 : 3;
      return (u, v) => {
        const row = Math.floor(v * rows);
        const uu = frac(u + (row % 2) * (0.5 / cols));
        const col = Math.floor(uu * cols);
        const tone = hash(row, col, 41);
        const n = fbm(u, v, 16, 3, 5);
        const c = def.pattern === 'brick' ? shade(base, 0.82 + tone * 0.3 + n * 0.08) : shade(base, 0.97 + tone * 0.05);
        const m = Math.max(line(edge(v * rows) / rows, def.pattern === 'brick' ? 0.006 : 0.004), line(edge(uu * cols) / cols, 0.005));
        return mix(c, alt, m);
      };
    }
    case 'hex': {
      const n = 4;
      return (u, v) => {
        // axial hex grid that tiles on n × n
        const x = u * n * 1.5;
        const y = v * n * Math.sqrt(3);
        const col = Math.round(x / 1.5);
        let best = 1e9;
        let second = 1e9;
        let id = 0;
        for (let dc = -1; dc <= 1; dc++) {
          const c = col + dc;
          const off = c % 2 === 0 ? 0 : Math.sqrt(3) / 2;
          const r = Math.round((y - off) / Math.sqrt(3));
          for (let dr = -1; dr <= 1; dr++) {
            const cy = (r + dr) * Math.sqrt(3) + off;
            const cx = c * 1.5;
            const d = Math.hypot(x - cx, y - cy);
            if (d < best) {
              second = best;
              best = d;
              id = (((c % 8) + 8) % 8) * 17 + ((((r + dr) % 8) + 8) % 8);
            } else if (d < second) second = d;
          }
        }
        const motif = best < 0.42 && hash(id, 1, 5) > 0.5;
        const c = motif ? alt : shade(base, 0.96 + hash(id, 2, 5) * 0.06);
        return mix(c, [210, 204, 196], line(second - best, 0.08));
      };
    }
    case 'weave':
    case 'boucle':
    case 'velvet':
    case 'leather':
      return (u, v) => {
        if (def.pattern === 'weave') {
          const w = 0.5 + 0.25 * Math.sin(u * 2 * Math.PI * 96) + 0.25 * Math.sin(v * 2 * Math.PI * 96);
          return shade(base, 0.9 + w * 0.12 + fbm(u, v, 16, 2, 3) * 0.04);
        }
        if (def.pattern === 'boucle') return shade(base, 0.86 + noise(u, v, 96, 8) * 0.14 + noise(u, v, 48, 4) * 0.08);
        if (def.pattern === 'leather') return shade(base, 0.9 + Math.pow(noise(u, v, 64, 2), 2) * 0.15 + fbm(u, v, 8, 3, 8) * 0.06);
        return shade(base, 0.86 + fbm(u, v, 4, 3, 12) * 0.22);
      };
    case 'stripes':
      return (u, v) => {
        const k = 6;
        const s = frac(u * k);
        const c = s < 0.42 ? alt : base;
        return shade(c, 0.97 + fbm(u, v, 16, 2, 2) * 0.05);
      };
    case 'damask':
      return (u, v) => {
        const k = 3;
        const x = frac(u * k) - 0.5;
        const y = frac(v * k) - 0.5;
        const diamond = Math.abs(x) + Math.abs(y);
        const petal = Math.abs(Math.sin(Math.atan2(y, x) * 4)) * 0.14;
        const on = diamond < 0.22 + petal || Math.abs(diamond - 0.46) < 0.02;
        return shade(on ? mix(base, alt, 0.85) : base, 0.97 + fbm(u, v, 16, 2, 9) * 0.05);
      };
    case 'botanical': {
      const leaves: { x: number; y: number; a: number; s: number }[] = [];
      for (let i = 0; i < 28; i++) leaves.push({ x: hash(i, 4, 2), y: hash(i, 5, 2), a: hash(i, 6, 2) * Math.PI, s: 0.04 + hash(i, 7, 2) * 0.05 });
      return (u, v) => {
        for (const l of leaves) {
          let dx = u - l.x;
          let dy = v - l.y;
          dx -= Math.round(dx);
          dy -= Math.round(dy);
          const ca = Math.cos(l.a);
          const sa = Math.sin(l.a);
          const rx = dx * ca + dy * sa;
          const ry = -dx * sa + dy * ca;
          if ((rx * rx) / (l.s * l.s) + (ry * ry) / (l.s * l.s * 0.12) < 1) return shade(alt, 0.9 + Math.abs(ry / l.s) * 0.4);
        }
        return base;
      };
    }
    case 'brushed':
      return (u, v) => shade(base, 0.9 + noise(u * 0.02, v, 256, 3) * 0.14 + noise(u, v, 64, 5) * 0.04);
    case 'grass':
      return (u, v) => {
        const n = fbm(u, v, 8, 3, 4);
        const blade = noise(u, v, 128, 9);
        return shade(mix(base, [96, 128, 70], n), 0.82 + blade * 0.3);
      };
    case 'gravel':
      return (u, v) => {
        const cell = hash(Math.floor(u * 64), Math.floor(v * 64), 12);
        const n = noise(u, v, 64, 3);
        return shade(base, 0.72 + cell * 0.38 + n * 0.1);
      };
    case 'paving': {
      const n = 3;
      return (u, v) => {
        const tone = hash(Math.floor(u * n), Math.floor(v * n), 17);
        const c = shade(base, 0.9 + tone * 0.14 + fbm(u, v, 8, 3, 3) * 0.06);
        const g = Math.max(line(edge(u * n) / n, 0.008), line(edge(v * n) / n, 0.008));
        return mix(c, shade(base, 0.6), g);
      };
    }
    case 'water':
      return (u, v) => {
        const n = fbm(u, v, 4, 4, 5);
        const caustic = Math.pow(1 - Math.abs(Math.sin((u * 5 + n * 3) * Math.PI) * Math.sin((v * 5 - n * 3) * Math.PI)), 6);
        return mix(shade(base, 0.9 + n * 0.15), [235, 250, 255], caustic * 0.35);
      };
    case 'rooftiles': {
      const rows = 9;
      const cols = 6;
      return (u, v) => {
        const row = Math.floor(v * rows);
        const uu = frac(u + (row % 2) * (0.5 / cols));
        const x = frac(uu * cols) - 0.5;
        const y = frac(v * rows);
        const curve = Math.cos(x * Math.PI);
        const tone = hash(row, Math.floor(uu * cols), 23);
        const c = shade(mix(base, alt, tone * 0.6), 0.75 + curve * 0.25 - y * 0.12);
        return y > 0.92 ? shade(alt, 0.6) : c;
      };
    }
    case 'seam':
      return (u, v) => {
        const k = 4;
        const s = edge(u * k);
        return shade(base, s < 0.04 ? 1.18 : s < 0.07 ? 0.78 : 0.96 + noise(u, v, 32, 2) * 0.05);
      };
    case 'plain':
    default:
      return () => base;
  }
}

export function needsTexture(def: MaterialDef) {
  return def.pattern !== 'plain';
}

/** Paints one tile into an RGBA buffer (size × size). */
export function paintPattern(def: MaterialDef, size: number, tint?: string | null): Uint8Array {
  const base = hexRgb(tint || def.base);
  const alt = def.alt ? hexRgb(def.alt) : shade(base, 0.8);
  // A tint recolours the pattern while keeping its secondary contrast.
  const altTinted: RGB = tint && def.alt ? mix(shade(base, 0.75), alt, 0.25) : alt;
  const paint = painter(def, base, altTinted);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = paint((x + 0.5) / size, (y + 0.5) / size);
      const i = (y * size + x) * 4;
      data[i] = c[0] < 0 ? 0 : c[0] > 255 ? 255 : c[0];
      data[i + 1] = c[1] < 0 ? 0 : c[1] > 255 ? 255 : c[1];
      data[i + 2] = c[2] < 0 ? 0 : c[2] > 255 ? 255 : c[2];
      data[i + 3] = 255;
    }
  }
  return data;
}

/**
 * How much each pattern's light and dark areas read as relief: joints, grain
 * and weave are darker than the surface around them, so they become grooves.
 * Negative values raise the darker areas instead (zellige grout is lighter
 * than its glazed tiles). Patterns left out stay flat.
 */
const RELIEF: Partial<Record<MaterialDef['pattern'], number>> = {
  planks: 2.2,
  herringbone: 2.2,
  grain: 0.6,
  terrazzo: 0.3,
  stone: 3,
  slate: 3,
  concrete: 0.8,
  tiles: 2,
  subway: 2,
  zellige: -1.6,
  brick: 3.5,
  hex: 1.2,
  weave: 2.5,
  boucle: 4,
  velvet: 0.4,
  leather: 1.6,
  damask: 0.3,
  brushed: 0.5,
  grass: 2.5,
  gravel: 4,
  paving: 3,
  water: 1.5,
  rooftiles: 3.5,
  seam: 2,
  ledgestone: 4.5,
  fluted: 3,
};

export function hasRelief(def: MaterialDef) {
  return (RELIEF[def.pattern] ?? 0) !== 0;
}

/**
 * Tangent-space normal map and roughness map (green channel) for a painted
 * tile, derived from its brightness. Wraps at the edges, so it tiles like the
 * colour map. Grooves are a little rougher than the surface around them.
 */
export function reliefMaps(def: MaterialDef, color: Uint8Array, size: number): { normal: Uint8Array; rough: Uint8Array } {
  const strength = (RELIEF[def.pattern] ?? 0) * (size / 256);
  const n = size * size;
  const lum = new Float32Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) {
    lum[i] = (color[i * 4] * 0.2126 + color[i * 4 + 1] * 0.7152 + color[i * 4 + 2] * 0.0722) / 255;
    mean += lum[i];
  }
  mean /= n;
  const at = (x: number, y: number) => lum[(((y + size) % size) * size + ((x + size) % size)) | 0];
  const normal = new Uint8Array(n * 4);
  const rough = new Uint8Array(n * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sobel gradient of the height field (brightness × strength).
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      let nx = -gx * strength;
      let ny = -gy * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * size + x) * 4;
      normal[i] = (nx * 0.5 + 0.5) * 255;
      normal[i + 1] = (ny * 0.5 + 0.5) * 255;
      normal[i + 2] = (nz * 0.5 + 0.5) * 255;
      normal[i + 3] = 255;
      const groove = Math.max(0, mean - lum[y * size + x]) * Math.sign(strength);
      const r = clamp01(def.rough + groove * 0.6);
      rough[i] = rough[i + 1] = rough[i + 2] = r * 255;
      rough[i + 3] = 255;
    }
  }
  return { normal, rough };
}
