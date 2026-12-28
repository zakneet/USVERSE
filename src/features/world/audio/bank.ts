/**
 * Sounds packed four bits a sample (IMA ADPCM): the difference from what one
 * would expect, in steps that grow and shrink with the sound.
 */
const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544,
  598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635,
  13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
const TURN = [-1, -1, -1, -1, 2, 4, 6, 8];
type State = { v: number; i: number };
const next = (s: State, code: number) => {
  const step = STEPS[s.i];
  let d = step >> 3;
  if (code & 4) d += step;
  if (code & 2) d += step >> 1;
  if (code & 1) d += step >> 2;
  s.v = Math.max(-32768, Math.min(32767, s.v + (code & 8 ? -d : d)));
  s.i = Math.max(0, Math.min(88, s.i + TURN[code & 7]));
};

export function encode(b: Float32Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(Math.ceil(b.length / 2));
  const s: State = { v: 0, i: 0 };
  for (let i = 0; i < b.length; i++) {
    const step = STEPS[s.i];
    let d = Math.round(Math.max(-1, Math.min(1, b[i])) * 32767) - s.v;
    let code = 0;
    if (d < 0) {
      code = 8;
      d = -d;
    }
    if (d >= step) {
      code |= 4;
      d -= step;
    }
    if (d >= step >> 1) {
      code |= 2;
      d -= step >> 1;
    }
    if (d >= step >> 2) code |= 1;
    next(s, code);
    out[i >> 1] |= i & 1 ? code << 4 : code;
  }
  return out;
}
export function decode(packed: Uint8Array, n: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(n);
  const s: State = { v: 0, i: 0 };
  for (let i = 0; i < n; i++) {
    next(s, i & 1 ? packed[i >> 1] >> 4 : packed[i >> 1] & 15);
    out[i] = s.v / 32768;
  }
  return out;
}

export type Bank = { rate: number; get(key: string): Float32Array<ArrayBuffer> | null };
/** File: size of the list, the list (name, start, samples), then the sounds. */
export function pack(rate: number, sounds: [string, Float32Array][]): Uint8Array<ArrayBuffer> {
  const parts = sounds.map(([, b]) => encode(b));
  let at = 0;
  const list = sounds.map(([k, b], i) => {
    const e = [k, at, b.length];
    at += parts[i].length;
    return e;
  });
  const head = new TextEncoder().encode(JSON.stringify({ rate, list }));
  const out = new Uint8Array(4 + head.length + at);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  at = 4 + head.length;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
export function openBank(file: ArrayBuffer): Bank {
  const size = new DataView(file).getUint32(0, true);
  const { rate, list } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, size))) as { rate: number; list: [string, number, number][] };
  const at = new Map(list.map(([k, start, n]) => [k, [start, n] as const]));
  return {
    rate,
    get(key) {
      const e = at.get(key);
      return e ? decode(new Uint8Array(file, 4 + size + e[0], Math.ceil(e[1] / 2)), e[1]) : null;
    },
  };
}
