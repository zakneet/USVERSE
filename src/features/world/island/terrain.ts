import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RGBAFormat,
  UnsignedByteType,
  Vector4,
} from 'three';
import { LAYER, surfaceMaterial, type Surfaces, type Uniforms } from '../engine/surfaces';
import { cover, edgeAt, groundHeight, HOUSE, PIZZERIA, TOWER } from './map';

/** Half the side of the square the ground pictures cover. */
export const HALF = 37;

/** A piece of ground: its outline, its height, and what covers it where. */
export type Ground = {
  half: number;
  edge: (a: number) => number;
  height: (x: number, z: number) => number;
  cover: (x: number, z: number) => ReturnType<typeof cover>;
  shade: (x: number, z: number) => number;
};
const ISLAND: Ground = { half: HALF, edge: edgeAt, height: groundHeight, cover, shade };

/** Height, grass and cover of the ground as small pictures the graphics card can read. */
export function groundMaps(size: number, on: Ground = ISLAND) {
  const field = new Uint16Array(size * size * 4);
  const a = new Uint8Array(size * size * 4);
  const b = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size) * 2 * on.half - on.half;
      const z = ((j + 0.5) / size) * 2 * on.half - on.half;
      const k = (j * size + i) * 4;
      const inside = Math.hypot(x, z) < on.edge(Math.atan2(x, z)) + 1.5;
      const c = inside ? on.cover(x, z) : null;
      const dark = on.shade(x, z);
      field[k] = DataUtils.toHalfFloat(inside ? on.height(x, z) : -3);
      field[k + 1] = DataUtils.toHalfFloat(c ? c.grass : 0);
      field[k + 2] = DataUtils.toHalfFloat(c ? c.wild : 0);
      field[k + 3] = DataUtils.toHalfFloat(dark);
      if (!c) continue;
      a.set([c.path * 255, c.cobble * 255, c.sand * 255, c.rock * 255], k);
      b.set([c.litter * 255, c.grass * 255, c.wild * 255, dark * 255], k);
    }
  const tex = (data: Uint8Array | Uint16Array, half: boolean) => {
    const t = new DataTexture(data, size, size, RGBAFormat, half ? HalfFloatType : UnsignedByteType);
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = half ? LinearFilter : LinearMipmapLinearFilter;
    t.generateMipmaps = !half;
    t.needsUpdate = true;
    return t;
  };
  return { field: tex(field, true), a: tex(a, false), b: tex(b, false) };
}
export type GroundMaps = ReturnType<typeof groundMaps>;

/** Soft shade at the foot of the buildings. */
function shade(x: number, z: number) {
  let s = 1;
  for (const [p, w, d] of [
    [HOUSE, 3.9, 3.0],
    [PIZZERIA, 4.6, 3.6],
    [TOWER, 2.4, 2.4],
  ] as const) {
    const dx = x - p.x;
    const dz = z - p.z;
    const across = Math.abs(dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) - w;
    const along = Math.abs(dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) - d;
    const out = Math.hypot(Math.max(across, 0), Math.max(along, 0));
    s *= 1 - 0.6 * Math.exp(-out / 0.75);
  }
  return s;
}

const GROUND = /* glsl */ `
uniform sampler2D uCoverA, uCoverB; uniform vec4 uGround; uniform float uFall;
`;
const COLOR = /* glsl */ `
{
  vec2 g = vWorld.xz, cu = g * uGround.x + .5;
  vec4 A = texture2D(uCoverA, cu), B = texture2D(uCoverB, cu);
  vec2 gx = dFdx(g), gy = dFdy(g);
  float far = smoothstep(9., 34., distance(cameraPosition, vWorld));
  // The meadow, at two sizes so that it never looks like tiles.
  vec3 m2 = textureGrad(uAlb, vec3(g.yx * .137 + .31, ${LAYER.meadow}.), gx.yx * .137, gy.yx * .137).rgb;
  vec3 base = mix(alb.rgb, m2 * 1.06, .30 + .35 * far);
  base *= mix(vec3(.90, 1.0, .86), vec3(1.16, 1.06, .82), B.z) * (.84 + .32 * noise2(g * .21));
  vec2 slope = sSlope * (.8 - .35 * far); float rough = .92, hh = dot(base, vec3(.33));
  #define LAY(w, size, idx, tint) if (w > .012) { vec2 q = g / size; vec3 a = textureGrad(uAlb, vec3(q, idx), gx / size, gy / size).rgb * tint; vec3 r = textureGrad(uRel, vec3(q, idx), gx / size, gy / size).rgb; float h = dot(a, vec3(.33)); float t = smoothstep(.32, .68, w + (h - hh) * 2.6 * w * (1. - w) + (noise2(g * 6.) - .5) * .5 * w * (1. - w)); base = mix(base, a, t); slope = mix(slope, r.xy * 2. - 1., t); rough = mix(rough, max(r.z, .62), t); hh = mix(hh, h, t); }
  float fall = B.x * uFall;
  LAY(fall, 2., ${LAYER.litter}., vec3(.95))
  LAY(A.x, 2., ${LAYER.path}., vec3(.94, .86, .78))
  LAY(A.z, 2., ${LAYER.sand}., vec3(.95, .9, .82))
  LAY(A.y, 2.2, ${LAYER.cobble}., vec3(1.08, 1., .92))
  LAY(A.w, 4., ${LAYER.rock}., vec3(1.))
  // Wet sand and stones where the water begins.
  float low = 1. - smoothstep(uGround.y - .06, uGround.y + .16, vWorld.y);
  base *= 1. - .5 * low * step(.01, A.z); rough = mix(rough, .28, low * step(.01, A.z) * .8);
  sShade *= mix(1., B.w, .9);
  diffuseColor.rgb = diffuse * base; sSlope = slope; sRough = rough; sSheen = .35;
}
`;

/** What the ground wears: grass, paths and stones where the pictures say so. */
export function meadow(s: Surfaces, maps: GroundMaps, half: number, water: number) {
  const uniforms: Uniforms = { uCoverA: { value: maps.a }, uCoverB: { value: maps.b }, uGround: { value: new Vector4(1 / (2 * half), water, 0, 0) }, uFall: { value: 0 } };
  return { uniforms, material: surfaceMaterial(s, { outside: true, extra: { key: 'ground', uniforms, fragmentHead: GROUND, color: COLOR } }) };
}

/** The ground itself: rings that follow the shape of the rim. */
export function terrain(s: Surfaces, maps: GroundMaps, water: number, rings: number, sectors: number) {
  const n = (rings + 1) * sectors;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const mat = new Uint8Array(n * 4);
  const tint = new Uint8Array(n * 4).fill(255);
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j < sectors; j++) {
      const a = (j / sectors) * Math.PI * 2;
      const e = edgeAt(a);
      // Finer towards the rim, where the outline shows.
      const f = i / rings;
      const d = e * (f < 0.9 ? (f / 0.9) * 0.93 : 0.93 + ((f - 0.9) / 0.1) * 0.07);
      const x = Math.sin(a) * d;
      const z = Math.cos(a) * d;
      const k = i * sectors + j;
      const y = groundHeight(x, z);
      const q = 0.12;
      const gx = (groundHeight(x + q, z) - groundHeight(x - q, z)) / (2 * q);
      const gz = (groundHeight(x, z + q) - groundHeight(x, z - q)) / (2 * q);
      const l = Math.hypot(gx, 1, gz);
      pos.set([x, y, z], k * 3);
      nor.set([-gx / l, 1 / l, -gz / l], k * 3);
      uv.set([x, z], k * 2);
      mat.set([LAYER.meadow, 128, 0, 0], k * 4);
    }
  const index = new Uint32Array(rings * sectors * 6);
  let o = 0;
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < sectors; j++) {
      const a = i * sectors + j;
      const b = i * sectors + ((j + 1) % sectors);
      index.set([a, a + sectors, b, b, a + sectors, b + sectors], o);
      o += 6;
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('uv0', new BufferAttribute(uv, 2));
  g.setAttribute('aMat', new BufferAttribute(mat, 4));
  g.setAttribute('aTint', new BufferAttribute(tint, 4, true));
  g.setIndex(new BufferAttribute(index, 1));
  const { material, uniforms } = meadow(s, maps, HALF, water);
  const mesh = new Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return { mesh, uniforms };
}
