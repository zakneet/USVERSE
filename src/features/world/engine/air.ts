import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  CustomBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Sphere,
  Vector3,
  Vector4,
} from 'three';
import { COMMON, FOG, shared } from './gl';

/** Everything light enough to float: pollen, petals, fireflies, rain, snow, smoke, sparks, clouds. */
const quad = () => {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.boundingSphere = new Sphere(new Vector3(), 1e5);
  return g;
};
const seeds = (n: number, rnd: () => number) => {
  const a = new Float32Array(n * 4);
  for (let i = 0; i < a.length; i++) a[i] = rnd();
  return new InstancedBufferAttribute(a, 4);
};

const MOTES = /* glsl */ `
${COMMON}
attribute vec4 aSeed; uniform vec3 uCenter, uBox, uFall; uniform vec4 uLook; uniform float uKind, uFade;
varying vec2 vP; varying float vA, vS; varying vec3 vWorld;
void main() {
  // The same drops for ever: those that leave the box come back on the other side.
  vec3 v = uFall * (.75 + .5 * aSeed.w);
  v.xz += uWind.xy * uWind.z * uLook.w;
  vec3 p = fract(aSeed.xyz + (v * uTime - uCenter) / uBox) * uBox - uBox * .5;
  vec3 wob = vec3(sin(uTime * (.7 + aSeed.y) + aSeed.x * 40.), sin(uTime * (.9 + aSeed.z) + aSeed.y * 40.) * .4, cos(uTime * (.6 + aSeed.x) + aSeed.z * 40.)) * uLook.y;
  p += wob;
  vec3 e = abs(p) / (uBox * .5);
  vA = smoothstep(1., .72, max(e.x, max(e.y, e.z))) * uFade;
  p += uCenter;
  vS = aSeed.w; vP = position.xy; vWorld = p;
  vec4 mv = viewMatrix * vec4(p, 1.);
  float size = uLook.x * (.6 + .8 * aSeed.w);
  vec2 q = position.xy;
  if (uKind > .5 && uKind < 1.5) { // petals and leaves turn as they fall
    float a = uTime * (1.4 + aSeed.x * 2.) + aSeed.y * 30.;
    q = mat2(cos(a), sin(a), -sin(a), cos(a)) * (q * vec2(1., .35 + .65 * abs(sin(uTime * (2. + aSeed.z * 2.) + aSeed.x * 20.))));
  }
  if (uKind > 2.5 && uKind < 3.5) { // rain
    vec3 dir = normalize((viewMatrix * vec4(v, 0.)).xyz);
    vec2 d = normalize(dir.xy + vec2(0., 1e-4));
    mv.xy += d * position.y * uLook.z + vec2(-d.y, d.x) * position.x * size;
  } else mv.xy += q * max(size, -mv.z * .0011);
  if (uKind > 1.5 && uKind < 2.5) vA *= pow(.5 + .5 * sin(uTime * (.9 + aSeed.x * 1.3) + aSeed.y * 50.), 3.); // fireflies blink
  if (uKind < .5) vA *= .35 + .65 * pow(clamp(dot(normalize(p - cameraPosition), uSunDir) * .5 + .5, 0., 1.), 5.);
  vA *= smoothstep(.25, 1.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const MOTES_F = /* glsl */ `
${COMMON}${FOG}
uniform float uKind; uniform vec3 uColor; varying vec2 vP; varying float vA, vS; varying vec3 vWorld;
void main() {
  float r = length(vP), a = 0.; vec3 c = uColor;
  if (uKind < .5) { a = exp(-r * r * 5.) * .8; c *= uSunColor * .14 + uSkyUp; }
  else if (uKind < 1.5) {
    float w = .62 * (1. - vP.y * .35) ; a = smoothstep(1., .86, length(vec2(vP.x / w, vP.y)));
    c *= (.75 + .35 * vS) * (uSunColor * .16 + uSkyUp * 1.3) * (.8 + .3 * vP.y);
  } else if (uKind < 2.5) { a = (exp(-r * r * 26.) + .12 * exp(-r * r * 4.)) * max(1. - r, 0.); c *= 6.; }
  else if (uKind < 3.5) { a = (1. - abs(vP.x)) * (1. - abs(vP.y)) * .30; c *= uSunColor * .10 + uSkyUp * 1.7 + .03; }
  else { a = smoothstep(1., .25, r) * .92; c *= uSunColor * .17 + uSkyUp * 1.6; }
  a *= vA; if (a < .004) discard;
  float add = uKind < .5 || (uKind > 1.5 && uKind < 2.5) ? 1. : 0.;
  gl_FragColor = vec4((add > .5 ? c : worldFog(c, vWorld)) * a, a * (1. - add));
}`;

export type MoteKind = 'pollen' | 'petal' | 'firefly' | 'rain' | 'snow';
const KIND: Record<MoteKind, { k: number; box: [number, number, number]; fall: [number, number, number]; look: [number, number, number, number]; color: [number, number, number] }> = {
  pollen: { k: 0, box: [20, 7, 20], fall: [0.05, 0.03, 0.02], look: [0.014, 0.35, 0, 0.12], color: [1, 0.86, 0.6] },
  petal: { k: 1, box: [15, 8, 15], fall: [0.1, -0.55, 0.05], look: [0.055, 0.45, 0, 0.5], color: [1, 0.62, 0.7] },
  firefly: { k: 2, box: [34, 2.6, 34], fall: [0.06, 0.02, 0.05], look: [0.07, 0.6, 0, 0], color: [0.75, 1, 0.28] },
  rain: { k: 3, box: [18, 13, 18], fall: [0, -11, 0], look: [0.006, 0, 0.26, 1.1], color: [0.9, 0.95, 1] },
  snow: { k: 4, box: [22, 13, 22], fall: [0, -1.15, 0], look: [0.022, 0.4, 0, 0.6], color: [1, 1, 1] },
};

export class Motes extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  readonly center = new Vector3();
  constructor(kind: MoteKind, n: number, rnd: () => number) {
    const g = quad();
    g.setAttribute('aSeed', seeds(n, rnd));
    g.instanceCount = n;
    const o = KIND[kind];
    super(
      g,
      new ShaderMaterial({
        vertexShader: MOTES,
        fragmentShader: MOTES_F,
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        uniforms: {
          ...shared,
          uCenter: { value: new Vector3() },
          uBox: { value: new Vector3(...o.box) },
          uFall: { value: new Vector3(...o.fall) },
          uLook: { value: new Vector4(...o.look) },
          uKind: { value: o.k },
          uFade: { value: 1 },
          uColor: { value: new Color().setRGB(...o.color) },
        },
      }),
    );
    this.material.uniforms.uCenter.value = this.center;
    this.frustumCulled = false;
    this.renderOrder = 20;
  }
  /** 0 hides it for free. */
  set amount(v: number) {
    this.visible = v > 0.01;
    this.material.uniforms.uFade.value = Math.min(1, v);
  }
  get color() {
    return this.material.uniforms.uColor.value as Color;
  }
}

const PLUME = /* glsl */ `
${COMMON}
attribute vec4 aSeed; uniform vec3 uFrom, uSpread, uRise; uniform vec4 uSize; uniform float uRate, uOn;
varying vec2 vP; varying float vT, vS; varying vec3 vWorld;
void main() {
  float t = fract(uTime * uRate * (.8 + .4 * aSeed.w) + aSeed.x);
  vec3 p = uFrom + (vec3(aSeed.y, aSeed.z, fract(aSeed.w * 7.3)) - .5) * uSpread + uRise * t;
  p.xz += uWind.xy * uWind.z * uSize.z * t * t;
  p += vec3(sin(uTime * 1.3 + aSeed.x * 30.), 0., cos(uTime * 1.1 + aSeed.y * 30.)) * uSize.w * t;
  float size = mix(uSize.x, uSize.y, t) * (.7 + .6 * aSeed.y) * step(aSeed.z, uOn);
  float a = aSeed.w * 6.28 + uTime * (aSeed.x - .5) * .8;
  vP = position.xy; vT = t; vS = aSeed.y; vWorld = p;
  vec4 mv = viewMatrix * vec4(p, 1.);
  mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size;
  gl_Position = projectionMatrix * mv;
}`;
const PLUME_F = /* glsl */ `
${COMMON}${FOG}
uniform vec4 uA, uB; uniform float uLit; varying vec2 vP; varying float vT, vS; varying vec3 vWorld;
void main() {
  float r = length(vP);
  float n = noise2(vP * 2.2 + vS * 40.) * .6 + noise2(vP * 5. + vS * 90.) * .4;
  float a = smoothstep(1., .15, r + (n - .5) * .7) * smoothstep(0., .12, vT) * (1. - vT);
  vec4 c = mix(uA, uB, vT);
  vec3 col = c.rgb;
  if (uLit > .5) col *= uSunColor * .10 * (.7 + .5 * vP.y) + uSkyUp * 1.6;
  a *= abs(c.a); if (a < .003) discard;
  gl_FragColor = vec4((uLit > .5 ? worldFog(col, vWorld) : col) * a, c.a < 0. ? 0. : a);
}`;

type PlumeOptions = {
  n: number;
  from: Vector3;
  spread?: [number, number, number];
  rise: [number, number, number];
  size: [number, number, number, number];
  rate: number;
  /** Colour and strength at birth and at the end; negative strength adds light. */ a: [number, number, number, number];
  b: [number, number, number, number];
  lit?: boolean;
};
/** Puffs that are born, rise and vanish: smoke, steam, sparks, spray. */
export class Plume extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor(o: PlumeOptions, rnd: () => number) {
    const g = quad();
    g.setAttribute('aSeed', seeds(o.n, rnd));
    g.instanceCount = o.n;
    super(
      g,
      new ShaderMaterial({
        vertexShader: PLUME,
        fragmentShader: PLUME_F,
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        uniforms: {
          ...shared,
          uFrom: { value: o.from },
          uSpread: { value: new Vector3(...(o.spread ?? [0, 0, 0])) },
          uRise: { value: new Vector3(...o.rise) },
          uSize: { value: new Vector4(...o.size) },
          uRate: { value: o.rate },
          uOn: { value: 1 },
          uA: { value: new Vector4(...o.a) },
          uB: { value: new Vector4(...o.b) },
          uLit: { value: o.lit === false ? 0 : 1 },
        },
      }),
    );
    const reach = Math.hypot(...o.rise) + Math.max(o.size[0], o.size[1]) * 2 + 2;
    g.boundingSphere = new Sphere(o.from.clone(), reach);
    this.renderOrder = 21;
  }
  get from() {
    return this.material.uniforms.uFrom.value as Vector3;
  }
  set amount(v: number) {
    this.visible = v > 0.01;
    this.material.uniforms.uOn.value = v;
  }
}

const FLAME = /* glsl */ `
uniform vec3 uFrom; uniform vec2 uSize; varying vec2 vP;
void main() { vP = position.xy; vec4 mv = viewMatrix * vec4(uFrom, 1.); mv.xy += (position.xy + vec2(0., 1.)) * uSize; gl_Position = projectionMatrix * mv; }`;
const FLAME_F = /* glsl */ `
${COMMON}
uniform float uSeed, uOn; varying vec2 vP;
void main() {
  vec2 p = vP; float y = p.y * .5 + .5; float t = uTime * 1.7 + uSeed;
  p.x += (noise2(vec2(p.x * 1.5 + uSeed, y * 2.4 - t * 1.6)) - .5) * .9 * y + uWind.x * uWind.z * .12 * y;
  float n = noise2(vec2(p.x * 3. + uSeed, y * 3.2 - t * 2.4)) * .6 + noise2(vec2(p.x * 7., y * 7. - t * 4.)) * .4;
  float w = .62 * pow(1. - y, .62) * smoothstep(-.02, .16, y);
  float d = 1. - abs(p.x) / max(w, 1e-3);
  float f = smoothstep(.0, .55, d + (n - .55) * 1.5 * (.35 + y)) * uOn;
  vec3 c = mix(vec3(2.6, .42, .05), vec3(5.2, 2.5, .5), smoothstep(.25, .95, f * (1.25 - y)));
  c = mix(c, vec3(6.4, 5., 2.4), smoothstep(.75, 1., f) * smoothstep(.55, .1, y));
  if (f < .01) discard;
  gl_FragColor = vec4(c * f, f * .35);
}`;
/** A living flame that always faces us. */
export class Flame extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor(from: Vector3, width: number, height: number, seed = 0) {
    const g = quad();
    g.instanceCount = 1;
    g.boundingSphere = new Sphere(from.clone(), height * 2);
    super(
      g,
      new ShaderMaterial({
        vertexShader: FLAME,
        fragmentShader: FLAME_F,
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        uniforms: { ...shared, uFrom: { value: from }, uSize: { value: { x: width / 2, y: height / 2 } }, uSeed: { value: seed }, uOn: { value: 1 } },
      }),
    );
    this.renderOrder = 22;
  }
  set amount(v: number) {
    this.visible = v > 0.01;
    this.material.uniforms.uOn.value = v;
  }
}

const CLOUD = /* glsl */ `
${COMMON}
attribute vec4 aSeed; attribute vec4 aAt; varying vec2 vP; varying float vS, vD; varying vec3 vWorld;
void main() {
  vec3 p = aAt.xyz; float a = uTime * .0016 * (.6 + aSeed.x) ;
  p.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xz;
  p.y += sin(uTime * .05 + aSeed.y * 20.) * .8;
  vWorld = p; vP = position.xy; vS = aSeed.z * 50.;
  vec4 mv = viewMatrix * vec4(p, 1.);
  // Level with the horizon, however the camera leans.
  vec2 u = normalize(vec2(viewMatrix[1][0], viewMatrix[1][1]) + vec2(0., 1e-3)), k = position.xy * aAt.w * vec2(1., .52 + .16 * aSeed.w);
  mv.xy += vec2(u.y, -u.x) * k.x + u * k.y;
  vD = smoothstep(6., 26., -mv.z);
  vWorld += (inverse(viewMatrix) * vec4(position.xy * aAt.w * .5, 0., 0.)).xyz;
  gl_Position = projectionMatrix * mv;
}`;
const CLOUD_F = /* glsl */ `
${COMMON}${FOG}
varying vec2 vP; varying float vS, vD; varying vec3 vWorld;
float puff(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * noise2(p); p = p * 2.1 + 9.3; a *= .5; } return s; }
void main() {
  vec2 q = vP * 1.5 + vS; float t = uTime * .02;
  float n = puff(q * 1.3 + t) * .84 + puff(q * 3.7 - t) * .16;
  float r = length(vP * vec2(1., 1.12 + .35 * step(vP.y, 0.)));
  float d = smoothstep(.95, .05, r) * 1.25 + (n - .5) * 1.25 - .32;
  float a = smoothstep(.02, .42, d) * vD;
  if (a < .004) discard;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 l = vec2(dot(uSunDir, right), dot(uSunDir, up));
  float n2 = puff((q + l * .20) * 1.3 + t) * .84 + puff((q + l * .10) * 3.7 - t) * .16;
  float lit = clamp(.42 + (n - n2) * 3.4 + dot(vP, l) * .55 + vP.y * .3, 0., 1.);
  vec3 view = normalize(vWorld - cameraPosition);
  float back = pow(clamp(dot(view, uSunDir), 0., 1.), 4.);
  // Shade from the sky above and the bright sea of clouds below, sun on the side that faces it.
  vec3 c = mix(uSkyUp * .62 + uFogColor * .42, uSkyUp * .72 + uFogColor * .70, lit) + uSunColor * (lit * lit * .10 + back * (1. - a * .8) * .16);
  gl_FragColor = vec4(worldFog(c, vWorld) * a, a);
}`;
/** Soft clouds one can float past. `at` holds position and size. */
export function clouds(at: [number, number, number, number][], rnd: () => number) {
  const g = quad();
  g.setAttribute('aSeed', seeds(at.length, rnd));
  g.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(at.flat()), 4));
  g.instanceCount = at.length;
  const m = new Mesh(
    g,
    new ShaderMaterial({
      vertexShader: CLOUD,
      fragmentShader: CLOUD_F,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      uniforms: { ...shared },
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 15;
  return m;
}

const GLOW = /* glsl */ `
uniform float uTime; attribute vec4 aAt; attribute vec3 aCol; varying vec2 vP; varying vec3 vC; uniform float uGlow;
void main() { vP = position.xy; vC = aCol * uGlow; vec4 mv = viewMatrix * vec4(aAt.xyz, 1.); mv.xyz += normalize(-mv.xyz) * .25; mv.xy += position.xy * aAt.w; gl_Position = projectionMatrix * mv; }`;
/** Halos around lanterns, seen only when they are lit. */
export function halos(at: [number, number, number, number][], color: [number, number, number][]) {
  const g = quad();
  g.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(at.flat()), 4));
  g.setAttribute('aCol', new InstancedBufferAttribute(new Float32Array(color.flat()), 3));
  g.instanceCount = at.length;
  const m = new Mesh(
    g,
    new ShaderMaterial({
      vertexShader: GLOW,
      fragmentShader: /* glsl */ `varying vec2 vP; varying vec3 vC; void main() { float r = length(vP); float a = exp(-r * r * 6.) * (1. - r); if (a < .003) discard; gl_FragColor = vec4(vC * a, 0.); }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { ...shared },
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 23;
  return m;
}
