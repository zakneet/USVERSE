import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { COMMON, FOG, shared } from '../engine/gl';
import type { Track } from './track';

/** The white ribbon a wing tip draws in damp air. */
export class Trail extends Mesh<BufferGeometry, ShaderMaterial> {
  private readonly dots: Float32Array;
  private readonly pos: BufferAttribute;
  private readonly dir: BufferAttribute;
  private readonly how: BufferAttribute;
  private filled = 0;
  private gap = 0;

  constructor(
    private readonly n: number,
    width: number,
    color: readonly [number, number, number],
  ) {
    const g = new BufferGeometry();
    const attr = (k: number) => {
      const a = new BufferAttribute(new Float32Array(n * 2 * k), k);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    const [pos, dir, how] = [attr(3), attr(3), attr(2)];
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', pos);
    g.setAttribute('aDir', dir);
    g.setAttribute('aHow', how);
    g.setIndex(idx);
    super(
      g,
      new ShaderMaterial({
        vertexShader: /* glsl */ `
          attribute vec3 aDir; attribute vec2 aHow; uniform float uWidth; varying float vA, vS; varying vec3 vWorld;
          void main() {
            vec3 side = normalize(cross(aDir, cameraPosition - position) + 1e-5);
            vA = abs(aHow.y); vS = sign(aHow.y) * .5 + .5; vWorld = position;
            gl_Position = projectionMatrix * viewMatrix * vec4(position + side * sign(aHow.y) * uWidth * (.35 + 1.4 * aHow.x), 1.);
          }`,
        fragmentShader: /* glsl */ `
          ${COMMON}${FOG}
          uniform vec3 uColor; uniform float uOn; varying float vA, vS; varying vec3 vWorld;
          void main() {
            float a = (vA - .001) * uOn * smoothstep(0., .45, vS) * smoothstep(1., .55, vS);
            if (a < .004) discard;
            vec3 c = uColor * (uSkyUp * 1.5 + uSunColor * .12);
            gl_FragColor = vec4(worldFog(c, vWorld) * a, a * .75);
          }`,
        uniforms: { ...shared, uWidth: { value: width }, uColor: { value: color }, uOn: { value: 1 } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    this.dots = new Float32Array(n * 4);
    [this.pos, this.dir, this.how] = [pos, dir, how];
    this.frustumCulled = false;
    this.renderOrder = 18;
  }
  /** `k`: how dense the ribbon is right now. */
  draw(p: Vector3, k: number, dt: number) {
    const { dots, n } = this;
    this.gap += dt;
    const step = 0.028;
    if (this.gap >= step || !this.filled) {
      this.gap = this.gap % step;
      dots.copyWithin(4, 0, (n - 1) * 4);
      this.filled = Math.min(n, this.filled + 1);
    }
    dots.set([p.x, p.y, p.z, k], 0);
    const { pos, dir, how } = this;
    for (let i = 0; i < n; i++) {
      const j = Math.min(i, Math.max(0, this.filled - 1));
      const [a, b] = [Math.max(0, j - 1) * 4, Math.min(this.filled - 1, j + 1) * 4];
      const age = i / (n - 1);
      const on = i < this.filled ? dots[j * 4 + 3] * (1 - age) * Math.min(1, i / 2 + 0.2) : 0;
      for (let s = 0; s < 2; s++) {
        pos.setXYZ(i * 2 + s, dots[j * 4], dots[j * 4 + 1], dots[j * 4 + 2]);
        dir.setXYZ(i * 2 + s, dots[a] - dots[b], dots[a + 1] - dots[b + 1], dots[a + 2] - dots[b + 2]);
        how.setXY(i * 2 + s, age, (on + 0.001) * (s ? 1 : -1));
      }
    }
    pos.needsUpdate = dir.needsUpdate = how.needsUpdate = true;
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Streaks of air rushing past the camera. */
export class Rush extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  constructor(n: number, rnd: () => number) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(Array.from({ length: n * 4 }, rnd)), 4));
    g.instanceCount = n;
    super(
      g,
      new ShaderMaterial({
        vertexShader: /* glsl */ `
          attribute vec4 aSeed; uniform float uTime, uOn, uGo; varying float vY, vA;
          void main() {
            float a = aSeed.x * 6.2832, r = 2.6 + aSeed.y * 6.5;
            float z = mod(aSeed.z * 46. + uGo * (.8 + .5 * aSeed.w), 46.);
            vec3 c = vec3(cos(a) * r, sin(a) * r, -46. + z);
            float len = 1.6 + 2.6 * uOn;
            // Seen from the middle, a streak points at the vanishing point.
            vec3 along = vec3(0., 0., 1.), side = normalize(cross(along, -c));
            vec3 p = c + along * position.y * len + side * position.x * .012 * (1. + uOn);
            vY = position.y; vA = smoothstep(0., .25, z / 46.) * smoothstep(1., .82, z / 46.) * uOn * (.4 + .6 * aSeed.w);
            gl_Position = projectionMatrix * vec4(p, 1.);
          }`,
        fragmentShader: /* glsl */ `varying float vY, vA; void main() { float a = vA * (1. - vY * vY) * .85; if (a < .003) discard; gl_FragColor = vec4(vec3(1.5, 1.45, 1.35) * a, a * .8); }`,
        uniforms: { uTime: shared.uTime, uOn: { value: 0 }, uGo: { value: 0 } },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 30;
  }
  /** 0 calm, 1 full speed. */
  go(on: number, dt: number) {
    const u = this.material.uniforms;
    u.uOn.value += (on - (u.uOn.value as number)) * (1 - Math.exp(-dt * 5));
    u.uGo.value = ((u.uGo.value as number) + dt * (30 + 50 * on)) % 46000;
    this.visible = (u.uOn.value as number) > 0.02;
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** A soap bubble around a plane. */
export class Bubble extends Mesh<SphereGeometry, ShaderMaterial> {
  private on = 0;
  constructor(radius: number) {
    super(
      new SphereGeometry(radius, 40, 26),
      new ShaderMaterial({
        vertexShader: /* glsl */ `varying vec3 vN, vV; uniform float uTime; void main() { vec3 p = position * (1. + .025 * sin(position.y * 2.4 + uTime * 5.) + .02 * sin(position.x * 3.1 - uTime * 4.)); vec4 mv = modelViewMatrix * vec4(p, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: /* glsl */ `
          ${COMMON}
          uniform float uOn; varying vec3 vN, vV;
          void main() {
            float n = abs(dot(normalize(vN), normalize(vV))); float rim = pow(1. - n, 2.4);
            float film = noise2(vN.xy * 2.4 + uTime * .35) * 1.2 + (1. - n) * 2.2;
            vec3 c = .55 + .45 * cos(6.2832 * (film + vec3(0., .33, .67)));
            vec3 r = reflect(-vV, normalize(vN));
            float spark = pow(max(0., dot(r, normalize(vec3(-.5, .75, .45)))), 40.) * 1.6 + pow(max(0., dot(r, normalize(vec3(.6, -.5, .6)))), 60.) * .6;
            vec3 o = c * (rim * 1.25 + .05) * (uSkyUp * 2. + uSunColor * .05) + spark;
            gl_FragColor = vec4(o * uOn, rim * .30 * uOn);
          }`,
        uniforms: { ...shared, uOn: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    this.visible = false;
    this.renderOrder = 24;
  }
  show(on: boolean, dt: number) {
    this.on += ((on ? 1 : 0) - this.on) * (1 - Math.exp(-dt * (on ? 7 : 16)));
    this.visible = this.on > 0.02;
    this.material.uniforms.uOn.value = this.on;
    this.scale.setScalar(0.6 + 0.4 * this.on + (on ? 0 : (1 - this.on) * 0.5));
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Blades too quick to see. */
export function blur(radius: number) {
  const g = new PlaneGeometry(radius * 2, radius * 2);
  return new Mesh(
    g,
    new ShaderMaterial({
      vertexShader: /* glsl */ `varying vec2 vP; varying vec3 vWorld; void main() { vP = position.xy / ${radius.toFixed(2)}; vWorld = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        ${COMMON}${FOG}
        uniform float uSpin, uOn; varying vec2 vP; varying vec3 vWorld;
        void main() {
          float r = length(vP); if (r > 1. || r < .12) discard;
          float a = atan(vP.y, vP.x);
          float s = .5 + .5 * cos(a * 3. - uSpin); s = pow(s, 5.) * .55 + .16;
          float tip = smoothstep(.80, .86, r) * smoothstep(1., .95, r);
          vec3 c = mix(vec3(.30, .16, .09), vec3(.95, .68, .28), tip) * (uSkyUp * 1.3 + uSunColor * .10);
          float al = s * uOn * smoothstep(1., .96, r) * (.65 + .35 * tip);
          gl_FragColor = vec4(worldFog(c, vWorld) * al, al);
        }`,
      uniforms: { ...shared, uSpin: { value: 0 }, uOn: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    }),
  );
}

/** The wind that blows along the course: a pale band of light under the planes that shows the way. */
export class Wind extends Mesh<BufferGeometry, ShaderMaterial> {
  constructor(track: Track) {
    const g = new BufferGeometry();
    const n = Math.round(track.length / 2.5);
    const pos = new Float32Array((n + 1) * 6);
    const how = new Float32Array((n + 1) * 4);
    const idx: number[] = [];
    const p = new Vector3();
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * track.length;
      for (const k of [0, 1]) {
        track.point(s, (k - 0.5) * 5.6, -4.6, p);
        pos.set([p.x, p.y, p.z], (i * 2 + k) * 3);
        how.set([s, k * 2 - 1], (i * 2 + k) * 2);
      }
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    }
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aHow', new BufferAttribute(how, 2));
    g.setIndex(idx);
    super(
      g,
      new ShaderMaterial({
        vertexShader: /* glsl */ `attribute vec2 aHow; varying vec2 vH; varying vec3 vWorld; void main() { vH = aHow; vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
        fragmentShader: /* glsl */ `
          ${COMMON}${FOG}
          uniform float uAt, uLong; varying vec2 vH; varying vec3 vWorld;
          void main() {
            float ahead = mod(vH.x - uAt + 8., uLong) - 8.;
            float on = smoothstep(4., 26., ahead) * smoothstep(135., 70., ahead);
            if (on < .01) discard;
            float x = abs(vH.y);
            // Arrows that run ahead, and fine threads of moving air between them.
            float w = fract((vH.x + x * 5.5 - uTime * 17.) / 19.);
            float arrow = smoothstep(.0, .05, w) * smoothstep(.40, .12, w) * smoothstep(1., .78, x);
            float t = noise2(vec2(vH.y * 9., (vH.x - uTime * 26.) * .07));
            float thread = smoothstep(.60, .86, t) * smoothstep(1., .5, x);
            float a = (arrow * .72 + thread * .34) * on;
            if (a < .004) discard;
            vec3 c = mix(vec3(1.35, 1.25, 1.1), vec3(1.7, 1.15, .55), arrow) * (.55 + uSkyUp * .7 + uSunColor * .05);
            gl_FragColor = vec4(c * a, a * .55);
          }`,
        uniforms: { ...shared, uAt: { value: 0 }, uLong: { value: track.length } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 16;
  }
  follow(s: number) {
    this.material.uniforms.uAt.value = s;
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
