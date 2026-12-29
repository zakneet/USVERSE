import { BufferAttribute, type BufferGeometry, Color } from 'three';
import { LAYER } from './surfaces';

const c = new Color();
/** A plain shape made ready for our painted surfaces: which one it wears, its colour, and how much it shines or glows. */
export function dress<G extends BufferGeometry>(
  g: G,
  o: { layer: string; tint?: string; rough?: number; metal?: number; glow?: number; /** Metres one round of the shape's own texture covers. */ size?: number },
): G {
  const n = g.attributes.position.count;
  const mat = new Uint8Array(n * 4);
  const tint = new Uint8Array(n * 4);
  c.set(o.tint ?? '#ffffff');
  for (let i = 0; i < n; i++) {
    mat.set([LAYER[o.layer], (o.rough ?? 1) * 128, (o.metal ?? 0) * 255, (o.glow ?? 0) * 255], i * 4);
    tint.set([Math.sqrt(c.r) * 255, Math.sqrt(c.g) * 255, Math.sqrt(c.b) * 255, 255], i * 4);
  }
  const uv = g.attributes.uv ? new Float32Array(g.attributes.uv.array) : new Float32Array(n * 2);
  for (let i = 0; i < uv.length; i++) uv[i] *= o.size ?? 1;
  g.setAttribute('uv0', new BufferAttribute(uv, 2));
  g.setAttribute('aMat', new BufferAttribute(mat, 4));
  g.setAttribute('aTint', new BufferAttribute(tint, 4, true));
  g.deleteAttribute('uv');
  return g;
}
