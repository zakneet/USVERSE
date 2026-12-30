import { Color, DataTexture, type DepthTexture, LinearFilter, type Material, Matrix4, RedFormat, RepeatWrapping, ShaderChunk, Vector2, Vector3, Vector4 } from 'three';

/** Numbers every material of the world reads: one sun, one haze, one wind, one weather. */
export const LAMPS = 8;

/** A square of random numbers: looking one up costs a phone far less than working it out for every pixel. */
const CHANCE = 256;
function chance() {
  const d = new Uint8Array(CHANCE * CHANCE);
  let s = 20260420;
  for (let i = 0; i < d.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    d[i] = s >>> 24;
  }
  const t = new DataTexture(d, CHANCE, CHANCE, RedFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
export const shared = {
  uChance: { value: chance() },
  uTime: { value: 0 },
  /** Towards the sun (or the moon). */
  uSunDir: { value: new Vector3(0.6, 0.3, 0.6) },
  uSunColor: { value: new Color(1, 1, 1) },
  uSkyUp: { value: new Color(0.4, 0.5, 0.8) },
  uSkyDown: { value: new Color(0.3, 0.25, 0.2) },
  uFogColor: { value: new Color(1, 1, 1) },
  uFogSun: { value: new Color(1, 1, 1) },
  /** Density, how fast it thins with height, the height it lies at, the most it may hide. */
  uFog: { value: new Vector4(0.004, 0.05, 0, 0.9) },
  /** Direction (x, z), strength, gusts. */
  uWind: { value: new Vector4(0.8, 0.6, 1, 1) },
  uSnow: { value: 0 },
  uWet: { value: 0 },
  uMoss: { value: 0 },
  /** How far lanterns and windows are lit, 0 to 1. */
  uGlow: { value: 0 },
  uLampPos: { value: Array.from({ length: LAMPS }, () => new Vector4(0, -999, 0, 1)) },
  uLampColor: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
  /** Where the two of us stand (x, y, z, radius), so that grass bends away. */
  uFeet: { value: [new Vector4(0, -999, 0, 0.5), new Vector4(0, -999, 0, 0.5), new Vector4(0, -999, 0, 0.4)] },
  /** Whom the camera follows (x, y, z, 1): leaves in between step aside. */
  uSee: { value: new Vector4(0, 0, 0, 0) },
  /** Shadows of what never moves, drawn once (still.ts): the picture, where it lies, whether there is one and its size. */
  uStill: { value: null as DepthTexture | null },
  uStillAt: { value: new Matrix4() },
  uStillOn: { value: new Vector2(0, 1) },
  /** Whoever moves, as balls (x, y, z, radius): only in their shade is the moving shadow looked up. */
  uMovers: { value: Array.from({ length: 4 }, () => new Vector4(0, -999, 0, 0)) },
};
export type Shared = typeof shared;

export const COMMON = /* glsl */ `
uniform float uTime, uSnow, uWet, uMoss, uGlow;
uniform vec3 uSunDir, uSunColor, uSkyUp, uSkyDown, uFogColor, uFogSun;
uniform vec4 uFog, uWind, uSee;
uniform highp sampler2D uChance;
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
/* Soft random hills, from 0 to 1. */
float noise2(vec2 p) {
  vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  return textureLod(uChance, (i + f + .5) / ${CHANCE}., 0.).r;
}
/* The same without steps, for those who measure how steep they are. */
float fineNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
`;

export const FOG = /* glsl */ `
vec3 worldFog(vec3 col, vec3 wp) {
  vec3 d = wp - cameraPosition;
  float L = length(d);
  vec3 v = d / max(L, 1e-3);
  float a = uFog.y * (cameraPosition.y - uFog.z), t = uFog.y * d.y;
  float f = uFog.x * max(L - 7., 0.) * exp(-clamp(a, -6., 20.)) * (abs(t) > 1e-3 ? (1. - exp(-t)) / t : 1.);
  f = min(1. - exp(-f), uFog.w);
  float s = pow(clamp(dot(v, uSunDir) * .5 + .5, 0., 1.), 7.);
  return mix(col, mix(uFogColor, uFogSun, s), f);
}
`;

export const LIGHTS = /* glsl */ `
uniform vec4 uLampPos[${LAMPS}];
uniform vec3 uLampColor[${LAMPS}];
vec3 lampLight(vec3 wp, vec3 n) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 d = uLampPos[i].xyz - wp;
    float r = uLampPos[i].w, q = dot(d, d);
    float a = max(1. - q / (r * r), 0.);
    if (a <= 0.) continue;
    float nl = dot(n, d) / sqrt(q + 1e-4) * .75 + .25;
    sum += uLampColor[i] * (a * a * max(nl, 0.) / (1. + q * .35));
  }
  return sum;
}
`;

/**
 * The library's look at the shadows of the sun, with the kept ones laid over it.
 * Takes the place of `#include <shadowmap_pars_fragment>`, after COMMON.
 */
export const SHADOWS = `${ShaderChunk.shadowmap_pars_fragment.replace('float getSunShadow(', 'float movingShadow(')}
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_SUN_LIGHT_SHADOWS > 0
uniform sampler2DShadow uStill;
uniform mat4 uStillAt;
uniform vec2 uStillOn;
uniform vec4 uMovers[4];
float getSunShadow(sampler2DShadow map, SunLightShadow s, int k) {
  if (uStillOn.x < .5) return movingShadow(map, s, k);
  vec4 p = vec4(vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * s.shadowNormalBias, 1.);
  float lit = getShadow(uStill, vec2(uStillOn.y), 1., s.shadowBias, s.shadowRadius, uStillAt * p);
  if (lit <= 0.) return lit;
  bool near = false;
  for (int i = 0; i < 4; i++) {
    vec3 d = cross(uMovers[i].xyz - p.xyz, uSunDir);
    near = near || dot(d, d) < uMovers[i].w * uMovers[i].w;
  }
  return near ? min(lit, movingShadow(map, s, k)) : lit;
}
#endif`;
const INCLUDE = '#include <shadowmap_pars_fragment>';
export const withShadows = (fragment: string) => fragment.replace(INCLUDE, SHADOWS);

/** Lets a material made elsewhere, like the finishes of the Dream House, lie in the kept shadows. */
export function inShadows(m: Material) {
  if (m.userData.kept) return;
  m.userData.kept = true;
  m.onBeforeCompile = (sh) => {
    share(sh.uniforms);
    sh.fragmentShader = withShadows(sh.fragmentShader).replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;');
  };
  m.customProgramCacheKey = () => 'kept';
  m.needsUpdate = true;
}

/** Gives a compiled shader the shared numbers. */
export function share(uniforms: Record<string, { value: unknown }>) {
  Object.assign(uniforms, shared);
}
