import { BufferAttribute, BufferGeometry, type DataTexture, DoubleSide, Mesh, MeshStandardMaterial, ShaderMaterial, CustomBlending, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import { COMMON, FOG, LIGHTS, share, shared, withShadows } from './gl';

/** Still and running water: ripples, a darker middle, foam where it meets the shore. */
export function waterMaterial(field: DataTexture, half: number) {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    share(sh.uniforms);
    Object.assign(sh.uniforms, { uField: { value: field }, uHalf: { value: half } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aFlow; varying vec3 vWorld, vFlow;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.)).xyz; vFlow = aFlow;');
    sh.fragmentShader = withShadows(sh.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
        ${COMMON}${FOG}${LIGHTS}
        uniform highp sampler2D uField; uniform float uHalf; varying vec3 vWorld, vFlow;
        float waves(vec2 p) {
          vec2 f = vFlow.xy; float t = uTime;
          float s = fineNoise(p * 1.1 + vec2(t * .22, t * .17)) * .5 + fineNoise(p * 2.3 - vec2(t * .31, -t * .2) + 5.) * .28 + fineNoise(p * 5.1 + vec2(-t * .5, t * .42) + 9.) * .13;
          if (vFlow.z > .01) s = mix(s, fineNoise(p * 3.1 - f * t * 1.5) * .55 + fineNoise(p * 7. - f * t * 2.2) * .3 + fineNoise(p * 14. - f * t * 2.8) * .12, vFlow.z);
          return s;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `
        float deep = max(vWorld.y - texture2D(uField, vWorld.xz / (2. * uHalf) + .5).r, 0.);
        float w0 = waves(vWorld.xz);
        float foam = smoothstep(.15, .0, deep - .045 * sin(uTime * .9 + w0 * 7.) - .03) * smoothstep(.42, .62, noise2(vWorld.xz * 6. + uTime * .25) * .5 + w0 * .5);
        foam = max(foam, vFlow.z * smoothstep(.58, .78, w0) * .55);
        vec3 body = mix(vec3(.20, .30, .22), vec3(.012, .085, .085), smoothstep(.05, 1.1, deep));
        diffuseColor.rgb = mix(body, vec3(.86, .9, .92), foam);
        diffuseColor.a = max(mix(.16, .93, smoothstep(.0, .75, deep)), foam * .9) * smoothstep(.0, .03, deep);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
        {
          float e = .06, k = .12 + vFlow.z * .35;
          float wx = waves(vWorld.xz + vec2(e, 0.)), wz = waves(vWorld.xz + vec2(0., e));
          float far = 1. / (1. + length(vViewPosition) * .05);
          vec3 wn = normalize(vec3(-(wx - w0) / e * k * far, 1., -(wz - w0) / e * k * far));
          normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .8, foam);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular += lampLight(vWorld, vec3(0., 1., 0.)) * .06;')
      .replace(
        '#include <opaque_fragment>',
        'float fres = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 4.); diffuseColor.a = max(diffuseColor.a, fres * .9 * smoothstep(.0, .05, deep)); outgoingLight = worldFog(outgoingLight, vWorld);\n#include <opaque_fragment>',
      );
  };
  m.customProgramCacheKey = () => 'water';
  return m;
}

/** A pond (disc) or a stream (strip): `flow` is its direction and how lively it is. */
export function pool(cx: number, cz: number, r: number, y: number, m: MeshStandardMaterial) {
  const n = 40;
  const rings = 6;
  const pos: number[] = [cx, y, cz];
  const idx: number[] = [];
  for (let k = 1; k <= rings; k++)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pos.push(cx + Math.sin(a) * r * (k / rings), y, cz + Math.cos(a) * r * (k / rings));
      const j = (i + 1) % n;
      if (k === 1) idx.push(0, 1 + i, 1 + j);
      else {
        const p = 1 + (k - 2) * n;
        const q = 1 + (k - 1) * n;
        idx.push(p + i, q + i, q + j, p + i, q + j, p + j);
      }
    }
  return finish(pos, idx, new Float32Array(pos.length), m);
}

export function stream(line: { x: number; z: number }[], width: number, yAt: (x: number, z: number) => number, m: MeshStandardMaterial) {
  const pos: number[] = [];
  const flow: number[] = [];
  const idx: number[] = [];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const d = { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
    const y = yAt(p.x, p.z);
    for (const s of [-1, 0, 1]) {
      pos.push(p.x - d.z * width * 0.5 * s, y, p.z + d.x * width * 0.5 * s);
      flow.push(d.x, d.z, Math.min(1, i / 3));
    }
    if (i) for (const s of [0, 1]) idx.push((i - 1) * 3 + s, (i - 1) * 3 + s + 1, i * 3 + s + 1, (i - 1) * 3 + s, i * 3 + s + 1, i * 3 + s);
  });
  return finish(pos, idx, new Float32Array(flow), m);
}

function finish(pos: number[], idx: number[], flow: Float32Array, m: MeshStandardMaterial) {
  const g = new BufferGeometry();
  const p = new Float32Array(pos);
  const n = new Float32Array(p.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  // Always seen from above.
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    const up = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
    if (up < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  }
  g.setAttribute('position', new BufferAttribute(p, 3));
  g.setAttribute('normal', new BufferAttribute(n, 3));
  g.setAttribute('aFlow', new BufferAttribute(flow, 3));
  g.setIndex(idx);
  const o = new Mesh(g, m);
  o.receiveShadow = true;
  o.renderOrder = 12;
  return o;
}

const FALL_V = /* glsl */ `attribute vec2 uv0; varying vec2 vUv0; varying vec3 vWorld; void main() { vUv0 = uv0; vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const FALL_F = /* glsl */ `
${COMMON}${FOG}
varying vec2 vUv0; varying vec3 vWorld;
void main() {
  float x = vUv0.x * 2. - 1., y = vUv0.y; float t = uTime;
  float s = noise2(vec2(x * 7., y * 5. - t * 2.6)) * .5 + noise2(vec2(x * 17. + 4., y * 9. - t * 3.8)) * .32 + noise2(vec2(x * 38., y * 16. - t * 5.2)) * .18;
  float edge = 1. - smoothstep(.55, 1., abs(x) + (s - .5) * .5);
  float a = edge * mix(.92, .0, smoothstep(.35, 1., y)) * smoothstep(.25, .62, s + .28 * (1. - y));
  if (a < .004) discard;
  vec3 c = mix(vec3(.30, .46, .50), vec3(.95, .98, 1.), smoothstep(.35, .75, s));
  float back = pow(clamp(dot(normalize(vWorld - cameraPosition), uSunDir), 0., 1.), 3.);
  c *= uSkyUp * 1.9 + uSunColor * (.10 + back * .30);
  gl_FragColor = vec4(worldFog(c, vWorld) * a, a);
}`;
/** Water leaving the island and turning to mist on the way down. */
export function waterfall(x: number, y: number, z: number, dx: number, dz: number, width: number, height: number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const rows = 26;
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    const out = Math.sqrt(v) * 2.4 - 0.5;
    const down = v < 0.06 ? 0 : ((v - 0.06) / 0.94) ** 1.25 * height;
    const w = width * (0.5 + 0.55 * v);
    for (let k = 0; k <= 4; k++) {
      const s = (k / 4) * 2 - 1;
      const bulge = (1 - s * s) * 0.25 * v;
      pos.push(x + dx * (out + bulge) - dz * w * s, y - down, z + dz * (out + bulge) + dx * w * s);
      uv.push(k / 4, v);
      if (i && k) idx.push((i - 1) * 5 + k - 1, (i - 1) * 5 + k, i * 5 + k, (i - 1) * 5 + k - 1, i * 5 + k, i * 5 + k - 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv0', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new Mesh(
    g,
    new ShaderMaterial({
      vertexShader: FALL_V,
      fragmentShader: FALL_F,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      uniforms: { ...shared },
    }),
  );
  m.renderOrder = 13;
  return m;
}
