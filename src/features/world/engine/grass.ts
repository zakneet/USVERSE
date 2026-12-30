import {
  BufferAttribute,
  DoubleSide,
  type DataTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Object3D,
  ShaderMaterial,
  Sphere,
  type Texture,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { COMMON, FOG, LIGHTS, SHADOWS, shared } from './gl';
import { cardAt } from './leaves';
import { LAYER, type Surfaces } from './surfaces';

/**
 * Grass drawn blade by blade around the camera. The blades never move: as we
 * walk, those left behind reappear in front, always at the same places.
 */
const VERT = /* glsl */ `
${COMMON}
#include <common>
#include <shadowmap_pars_vertex>
uniform highp sampler2D uField; uniform highp sampler2DArray uAlb;
uniform vec2 uCenter; uniform vec4 uPatch; uniform float uHalf, uLong, uDry, uWaterLine; uniform vec4 uFeet[3];
attribute vec2 aAt; attribute vec4 aRnd;
varying vec3 vWorld, vCol, vN; varying float vT, vShadeG;
#ifdef TUFT
  uniform vec4 uCell; varying vec2 vCard;
#endif
void main() {
  vec2 xz = (fract(aAt - uCenter / uPatch.x + .5) - .5) * uPatch.x + uCenter;
  vec4 f = texture2D(uField, xz / (2. * uHalf) + .5);
  float d = distance(xz, uCenter);
  float keep = smoothstep(uPatch.x * .5, uPatch.x * .40, d) * smoothstep(uPatch.y - 1.2, uPatch.y + 1.2, d);
  float dens = f.y * smoothstep(uWaterLine, uWaterLine + .12, f.x);
  float len = (.6 + .7 * aRnd.x) * uLong * mix(.6, 1.2, f.z) * smoothstep(.12, .7, dens - aRnd.y * .3);
  len *= .72 + .56 * noise2(xz * .8);
  len *= keep;
  float t = position.y;
  float yaw = aRnd.z * 6.2831853;
  vec2 dir = vec2(cos(yaw), sin(yaw));
  float gust = noise2(xz * .13 - uWind.xy * uTime * .55) * .7 + noise2(xz * .5 - uWind.xy * uTime * 1.1) * .3;
  float lean = .22 + .35 * aRnd.w;
  vec2 bend = dir * lean + uWind.xy * uWind.z * (gust * 1.15 - .18 + .06 * sin(uTime * 3.1 + aRnd.x * 30.));
  for (int i = 0; i < 3; i++) {
    vec2 o = xz - uFeet[i].xz; float r = length(o);
    float k = smoothstep(uFeet[i].w, uFeet[i].w * .25, r) * step(abs(f.x - uFeet[i].y), .8);
    bend += o / max(r, .05) * k * 1.8; len *= 1. - .45 * k;
  }
  float b = length(bend); b = b / (1. + b * .55);
  vec2 bd = normalize(bend + 1e-4);
  #ifdef TUFT
    b *= .45;
  #endif
  vec3 p = vec3(xz.x, f.x - .02, xz.y);
  p.xz += bd * b * t * t * len;
  p.y += len * t * (1. - .42 * b * b * t);
  // Blades stay visible when seen edge-on.
  vec3 toCam = normalize(cameraPosition - p);
  #ifdef TUFT
    vec2 side = vec2(-dir.y, dir.x);
    p.xz += side * position.x * len * (1.05 + .4 * aRnd.y);
    vCard = vec2(uCell.x + (position.x * (aRnd.w > .5 ? 1. : -1.) * .5 + .5) * uCell.z, uCell.y + (.03 + t * .94) * uCell.w);
  #else
    vec2 side = normalize(vec2(-dir.y, dir.x) + vec2(-toCam.z, toCam.x) * .8);
    float w = uPatch.z * (.7 + .6 * aRnd.y) * position.x * (1. - t * t * .92) * smoothstep(.0, .08, len);
    p.xz += side * w;
  #endif
  vWorld = p; vT = t;
  vN = normalize(vec3(bd.x * b * t * .9 + side.x * position.x * 1.3, 1., bd.y * b * t * .9 + side.y * position.x * 1.3));
  vec3 ground = textureLod(uAlb, vec3(xz * .5, ${LAYER.meadow}.), 5.).rgb * mix(vec3(.90, 1.0, .86), vec3(1.16, 1.06, .82), f.z) * (.84 + .32 * noise2(xz * .21));
  vec3 tip = mix(ground * vec3(1.62, 1.66, 1.12), vec3(.30, .28, .10), aRnd.w * aRnd.w * .38 + uDry * .55);
  vCol = mix(ground * .55, tip * (.8 + .4 * aRnd.x), smoothstep(.05, 1., t));
  vCol = mix(vCol, vec3(.78, .82, .9), uSnow * smoothstep(.45, 1., t) * .75);
  vShadeG = mix(.42, 1., t) * mix(.55, 1., f.w);
  vec3 transformedNormal = mat3(viewMatrix) * vec3(0., 1., 0.);
  vec4 worldPosition = vec4(p, 1.);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  #include <shadowmap_vertex>
}`;

const FRAG = /* glsl */ `
${COMMON}
#include <common>
#include <packing>
#include <lights_pars_begin>
${SHADOWS}
${FOG}${LIGHTS}
varying vec3 vWorld, vCol, vN; varying float vT, vShadeG;
#ifdef TUFT
  uniform sampler2D uLeaf; varying vec2 vCard;
#endif
void main() {
  vec3 vc = max(vCol, vec3(0.));
  float tt = clamp(vT, 0., 1.), alpha = 1.;
  #ifdef TUFT
    vec4 lf = texture2D(uLeaf, vCard);
    vec2 dl = vCard * vec2(textureSize(uLeaf, 0));
    float lod = max(0., .5 * log2(max(dot(dFdx(dl), dFdx(dl)), dot(dFdy(dl), dFdy(dl)))));
    alpha = lf.a * (1. + lod * .3);
    alpha = clamp((alpha - .42) / max(fwidth(alpha), 1e-4) + .5, 0., 1.);
    if (alpha < .05) discard;
    vc *= .55 + 1.15 * smoothstep(.02, .42, dot(lf.rgb, vec3(.33)));
  #endif
  vec3 n = normalize(vN), v = normalize(cameraPosition - vWorld);
  float s = 1.;
  #if defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0
    s = getSunShadow(sunShadowMap[0], sunLightShadows[0], 0);
  #endif
  float nl = clamp(dot(n, uSunDir) * .72 + .28, 0., 1.);
  float back = pow(clamp(dot(-v, uSunDir), 0., 1.), 5.);
  vec3 sun = uSunColor * s * .3183;
  vec3 c = vc * (sun * nl * mix(.5, 1., tt) + (uSkyUp * 3.4 * (.65 + .35 * n.y) + uSkyDown * .22) * .3183 * 3.1416 * vShadeG * .5);
  c += pow(vc, vec3(.8)) * vec3(1.1, 1.05, .5) * sun * back * tt * 1.35;
  vec3 h = normalize(uSunDir + v);
  c += sun * pow(max(dot(n, h), 0.), 40.) * .06 * tt;
  c += lampLight(vWorld, n) * vc * .3183 * 3. * vShadeG;
  gl_FragColor = vec4(worldFog(c, vWorld), alpha);
}`;

function blade(segments: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < segments; i++) pos.push(-1, i / segments, 0, 1, i / segments, 0);
  pos.push(0, 1, 0);
  for (let i = 0; i < segments - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  const a = (segments - 1) * 2;
  idx.push(a, a + 1, a + 2);
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}

/** One upright card, for tufts that fill the space between blades. */
const CARD = { pos: new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), idx: new Uint16Array([0, 1, 2, 2, 1, 3]) };
const LONG = 0.34;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export class Grass extends Object3D {
  private mats: ShaderMaterial[] = [];
  private sown: { g: InstancedBufferGeometry; n: number }[] = [];

  constructor(s: Surfaces, leaves: Texture, field: DataTexture, half: number, count: number, waterLine: number, rnd: () => number) {
    super();
    // Fine and dense at our feet, wider and sparser further out.
    const rings: [size: number, inner: number, width: number, share: number, segments: number][] =
      count > 50000
        ? [
            [16, -9, 0.0085, 0.44, 4],
            [36, 6.8, 0.014, 0.4, 3],
            [44, -9, 0, 0.08, 0],
            [78, 19, 0, 0.08, 0],
          ]
        : [
            [12, -9, 0.012, 0.6, 3],
            [26, -9, 0, 0.17, 0],
            [70, 11, 0, 0.23, 0],
          ];
    for (const [size, inner, width, share, segments] of rings) {
      const n = Math.floor(count * share);
      const g = new InstancedBufferGeometry();
      const tuft = segments === 0;
      const b = tuft ? CARD : blade(segments);
      g.setAttribute('position', new BufferAttribute(b.pos, 3));
      g.setIndex(new BufferAttribute(b.idx, 1));
      const at = new Float32Array(n * 2);
      const r = new Float32Array(n * 4);
      const cells = Math.ceil(Math.sqrt(n));
      // In a mixed order, so that any number of the first ones covers the whole patch evenly.
      let leap = Math.floor(n * 0.618) | 1;
      while (gcd(leap, n) > 1) leap += 2;
      for (let i = 0; i < n; i++) {
        const c = (i * leap) % n;
        // Spread evenly, with a little disorder.
        at[i * 2] = ((c % cells) + rnd()) / cells;
        at[i * 2 + 1] = (Math.floor(c / cells) + rnd()) / cells;
        for (let k = 0; k < 4; k++) r[i * 4 + k] = rnd();
      }
      g.setAttribute('aAt', new InstancedBufferAttribute(at, 2));
      g.setAttribute('aRnd', new InstancedBufferAttribute(r, 4));
      g.instanceCount = n;
      this.sown.push({ g, n });
      g.boundingSphere = new Sphere(new Vector3(), 1e4);
      const m = new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: DoubleSide,
        lights: true,
        defines: tuft ? { TUFT: 1 } : {},
        uniforms: {
          ...UniformsUtils.clone(UniformsLib.lights),
          ...shared,
          ...s.uniforms,
          uField: { value: field },
          uCenter: { value: new Vector2() },
          uPatch: { value: new Vector4(size, inner, width, 0) },
          uHalf: { value: half },
          uLong: { value: LONG },
          uDry: { value: 0 },
          uWaterLine: { value: waterLine },
          uLeaf: { value: leaves },
          uCell: { value: new Vector4(cardAt('tuft').u + 0.004, cardAt('tuft').v, 0.242, 0.25) },
        },
      });
      m.alphaToCoverage = tuft;
      this.mats.push(m);
      const mesh = new Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.add(mesh);
    }
  }

  /** Only a part of the blades, for a device that has too much to do. */
  thin(part: number) {
    for (const { g, n } of this.sown) g.instanceCount = Math.floor(n * part);
  }

  /** Follows the point we look at. */
  center(x: number, z: number) {
    for (const m of this.mats) (m.uniforms.uCenter.value as Vector2).set(x, z);
  }

  season(dry: number, long: number) {
    for (const m of this.mats) {
      m.uniforms.uDry.value = dry;
      m.uniforms.uLong.value = LONG * long;
    }
  }
}
