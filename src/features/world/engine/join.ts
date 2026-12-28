import { BufferAttribute, BufferGeometry, Matrix3, type Matrix4, Vector3 } from 'three';

/** Many standing things as one: drawn in a single go. */
export function join(parts: { g: BufferGeometry; m: Matrix4 }[]): BufferGeometry {
  const n = parts.reduce((s, p) => s + p.g.attributes.position.count, 0);
  const t = parts.reduce((s, p) => s + p.g.index!.count, 0);
  const pos = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const nor = new Int8Array(n * 4);
  const tint = new Uint8Array(n * 4);
  const mat = new Uint8Array(n * 4);
  const idx = n > 65535 ? new Uint32Array(t) : new Uint16Array(t);
  const v = new Vector3();
  const nm = new Matrix3();
  let at = 0;
  let f = 0;
  for (const { g, m } of parts) {
    const { position, normal } = g.attributes;
    nm.getNormalMatrix(m);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i)
        .applyMatrix4(m)
        .toArray(pos, (at + i) * 3);
      v.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize().multiplyScalar(127);
      nor.set([v.x, v.y, v.z], (at + i) * 4);
    }
    uv.set(g.attributes.uv0.array, at * 2);
    tint.set(g.attributes.aTint.array, at * 4);
    mat.set(g.attributes.aMat.array, at * 4);
    const src = g.index!.array;
    for (let i = 0; i < src.length; i++) idx[f + i] = src[i] + at;
    at += position.count;
    f += src.length;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 4, true));
  g.setAttribute('uv0', new BufferAttribute(uv, 2));
  g.setAttribute('aTint', new BufferAttribute(tint, 4, true));
  g.setAttribute('aMat', new BufferAttribute(mat, 4));
  g.setIndex(new BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}
