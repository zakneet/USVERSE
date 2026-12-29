import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import { type Detail, fileUrl } from './files';
import { grab } from './store';

/**
 * Reads the packed models of tools/art/kit.py. `solid` pieces wear the drawn
 * surfaces; `cards` are leaves and flowers.
 */
export type Mesh3 = { solid: BufferGeometry | null; cards: BufferGeometry | null };
export type ModelSet = { get(name: string): Mesh3; names: string[]; extra: Record<string, unknown> };

type Entry = {
  name: string;
  kind: 'solid' | 'cards';
  n: number;
  t: number;
  lo: number[];
  span: number[];
  ulo: number[];
  uspan: number[];
  pos: number;
  nrm: number;
  uv: number;
  tint: number;
  mat?: number;
  leaf?: number;
  idx: number;
  skin?: number;
  morphs?: [string, number, number][];
};

export function readModels(packed: Uint8Array): ModelSet {
  const raw = unzlibSync(packed);
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const headSize = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headSize))) as { meshes: Entry[]; extra: Record<string, unknown> };
  const base = 4 + headSize;
  const found = new Map<string, Mesh3>();
  for (const e of head.meshes) {
    const { n } = e;
    const g = new BufferGeometry();
    /** Columns of differences back into plain numbers. */
    const columns = (at: number, k: number, lo: number[], span: number[]) => {
      const src = new Uint16Array(buf, base + at, n * k);
      const out = new Float32Array(n * k);
      for (let c = 0; c < k; c++) {
        let v = 0;
        for (let i = 0; i < n; i++) {
          v = (v + src[c * n + i]) & 0xffff;
          out[i * k + c] = lo[c] + (v / 65535) * span[c];
        }
      }
      return out;
    };
    g.setAttribute('position', new BufferAttribute(columns(e.pos, 3, e.lo, e.span), 3));
    g.setAttribute('uv0', new BufferAttribute(columns(e.uv, 2, e.ulo, e.uspan), 2));
    const o = new Int8Array(buf, base + e.nrm, n * 2);
    const nor = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) {
      let x = o[i] / 127;
      let y = o[n + i] / 127;
      const z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) {
        const t = x;
        x = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1);
        y = (1 - Math.abs(t)) * (y >= 0 ? 1 : -1);
      }
      const l = 127 / Math.hypot(x, y, z);
      nor[i * 4] = x * l;
      nor[i * 4 + 1] = y * l;
      nor[i * 4 + 2] = z * l;
    }
    g.setAttribute('normal', new BufferAttribute(nor, 4, true));
    const t = new Uint8Array(buf, base + e.tint, n * 3);
    const m = e.mat !== undefined ? new Uint8Array(buf, base + e.mat, n * 5) : null;
    const tint = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      // Kept as a square root, so that dark colours keep their steps: the shader squares it.
      for (let c = 0; c < 3; c++) tint[i * 4 + c] = t[c * n + i];
      tint[i * 4 + 3] = m ? m[4 * n + i] : 255;
    }
    g.setAttribute('aTint', new BufferAttribute(tint, 4, true));
    if (m) {
      const mat = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) mat[i * 4 + c] = m[c * n + i];
      g.setAttribute('aMat', new BufferAttribute(mat, 4));
    } else {
      const l = new Uint8Array(buf, base + e.leaf!, n * 4);
      const leaf = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) leaf[i * 4 + c] = l[c * n + i];
      g.setAttribute('aLeaf', new BufferAttribute(leaf, 4, true));
    }
    if (e.skin !== undefined) {
      const w = new Uint8Array(buf, base + e.skin, n * 8);
      const bone = new Uint8Array(n * 4);
      const pull = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++)
        for (let c = 0; c < 4; c++) {
          bone[i * 4 + c] = w[c * n + i];
          pull[i * 4 + c] = w[(c + 4) * n + i];
        }
      g.setAttribute('skinIndex', new BufferAttribute(bone, 4));
      g.setAttribute('skinWeight', new BufferAttribute(pull, 4, true));
    }
    if (e.morphs) {
      g.morphTargetsRelative = true;
      g.morphAttributes.position = e.morphs.map(([name, range, at]) => {
        const src = new Int8Array(buf, base + at, n * 3);
        const out = new Float32Array(n * 3);
        for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) out[i * 3 + c] = (src[c * n + i] / 127) * range;
        const a = new BufferAttribute(out, 3);
        a.name = name;
        return a;
      });
    }
    const count = e.t * 3;
    const d = new Uint16Array(buf, base + e.idx, count * 2);
    const idx = n > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    let v = 0;
    for (let i = 0; i < count; i++) {
      const z = d[i] + d[count + i] * 65536;
      v += z % 2 ? -(z + 1) / 2 : z / 2;
      idx[i] = v;
    }
    g.setIndex(new BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const both = found.get(e.name) ?? { solid: null, cards: null };
    both[e.kind] = g;
    found.set(e.name, both);
  }
  return {
    names: [...found.keys()],
    extra: head.extra,
    get(name) {
      const m = found.get(name);
      if (!m) throw new Error(`model ${name}`);
      return m;
    },
  };
}

const sets = new Map<string, Promise<ModelSet>>();
/** A set of models, read once. */
export function models(set: string, detail: Detail = 'hi'): Promise<ModelSet> {
  let p = sets.get(set + detail);
  if (!p) {
    p = grab(fileUrl('model', set, detail))
      .then((r) => {
        if (!r.ok) throw new Error('not_found');
        return r.arrayBuffer();
      })
      .then((b) => readModels(new Uint8Array(b)));
    sets.set(set + detail, p);
    p.catch(() => sets.delete(set + detail));
  }
  return p;
}

export const sizeOf = (g: BufferGeometry) => g.boundingBox!.getSize(new Vector3());
