/**
 * Fitting a sculpted model (tools/blender/models.py) to the size of an item.
 * Plain TypeScript, so it is unit tested.
 */

/**
 * Maps one coordinate (centred on 0) from a model's natural length to a new
 * length. The last `margin` metres at each end keep their shape, so a wider
 * sofa gets longer cushions, not fatter arms. Without room for the margins it
 * scales evenly.
 */
export function stretch(v: number, from: number, to: number, margin = 0): number {
  if (from <= 0) return v;
  const h0 = from / 2;
  const h1 = to / 2;
  if (margin <= 0 || h0 <= margin * 1.5 || h1 <= margin * 1.5) return (v * to) / from;
  const a = Math.abs(v);
  const in0 = h0 - margin;
  const in1 = h1 - margin;
  const out = a <= in0 ? (a * in1) / in0 : in1 + (a - in0);
  return Math.sign(v) * out;
}

/**
 * Texture coordinates in metres, projected from the side each vertex faces
 * (like a box around the piece), so fabric weave and wood grain keep their
 * real size on any model.
 */
export function boxUv(pos: ArrayLike<number>, nor: ArrayLike<number>): Float32Array {
  const n = Math.floor(pos.length / 3);
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    const ax = Math.abs(nor[i * 3]);
    const ay = Math.abs(nor[i * 3 + 1]);
    const az = Math.abs(nor[i * 3 + 2]);
    if (ax >= ay && ax >= az) {
      uv[i * 2] = z;
      uv[i * 2 + 1] = y;
    } else if (ay >= az) {
      uv[i * 2] = x;
      uv[i * 2 + 1] = z;
    } else {
      uv[i * 2] = x;
      uv[i * 2 + 1] = y;
    }
  }
  return uv;
}
