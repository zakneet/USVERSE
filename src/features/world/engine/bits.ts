import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Sphere, Vector3 } from 'three';
import { COMMON, FOG, shared } from './gl';

/** Small things thrown into the air for a moment. */
export type BitKind = 'heart' | 'star' | 'spark' | 'confetti' | 'ring' | 'dust' | 'drop' | 'note';
const KINDS: BitKind[] = ['heart', 'star', 'spark', 'confetti', 'ring', 'dust', 'drop', 'note'];
type RGB = readonly [number, number, number];
export type Burst = {
  kind: BitKind;
  at: { x: number; y: number; z: number };
  n?: number;
  /** Speed outwards, and upwards on top. */
  speed?: number;
  up?: number;
  size?: number;
  life?: number;
  gravity?: number;
  spread?: number;
  color?: RGB | readonly RGB[];
};
const LOOK: Record<BitKind, { size: number; life: number; gravity: number; speed: number; up: number; drag: number; color: readonly RGB[] }> = {
  heart: {
    size: 0.085,
    life: 1.9,
    gravity: -0.35,
    speed: 0.55,
    up: 0.65,
    drag: 1.6,
    color: [
      [1.7, 0.1, 0.24],
      [1.9, 0.26, 0.42],
      [1.5, 0.06, 0.16],
    ],
  },
  star: {
    size: 0.09,
    life: 1.1,
    gravity: 1.2,
    speed: 1.7,
    up: 1.2,
    drag: 1.8,
    color: [
      [4.6, 2.9, 0.7],
      [5, 3.8, 1.6],
    ],
  },
  spark: { size: 0.03, life: 0.8, gravity: 3.5, speed: 2.4, up: 1.4, drag: 1.2, color: [[6, 3.2, 0.9]] },
  confetti: {
    size: 0.045,
    life: 3.2,
    gravity: 2.1,
    speed: 2.6,
    up: 3.4,
    drag: 2.2,
    color: [
      [0.95, 0.16, 0.22],
      [0.98, 0.62, 0.1],
      [0.16, 0.5, 0.92],
      [0.26, 0.72, 0.3],
      [0.92, 0.36, 0.66],
      [0.97, 0.9, 0.7],
    ],
  },
  ring: { size: 0.7, life: 0.6, gravity: 0, speed: 0, up: 0, drag: 0, color: [[3.4, 2.4, 1.1]] },
  dust: { size: 0.16, life: 0.75, gravity: -0.25, speed: 0.7, up: 0.35, drag: 3, color: [[0.66, 0.56, 0.44]] },
  drop: { size: 0.035, life: 0.7, gravity: 9, speed: 1.5, up: 2, drag: 0.3, color: [[0.7, 0.85, 1]] },
  note: { size: 0.1, life: 2, gravity: -0.3, speed: 0.4, up: 0.5, drag: 1.5, color: [[1.6, 1.1, 0.35]] },
};

const VERT = /* glsl */ `
${COMMON}
attribute vec4 aAt; attribute vec4 aHow; attribute vec4 aCol;
varying vec2 vP; varying vec4 vC; varying float vK, vT; varying vec3 vWorld;
void main() {
  vP = position.xy; vC = aCol; vK = aHow.x; vT = aHow.y; vWorld = aAt.xyz;
  float a = aHow.z, s = aAt.w;
  vec2 q = position.xy;
  if (vK > 2.5 && vK < 3.5) q.y *= .25 + .75 * abs(cos(a * 2.3)); // paper turns over
  q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
  vec4 mv = viewMatrix * vec4(aAt.xyz, 1.);
  mv.xy += q * s; mv.z += s * .5;
  gl_Position = s <= 0. ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
${COMMON}${FOG}
varying vec2 vP; varying vec4 vC; varying float vK, vT; varying vec3 vWorld;
float heart(vec2 p) { p = p * 1.12 + vec2(0., .28); p.x = abs(p.x); if (p.y + p.x > 1.) return length(p - vec2(.25, .75)) - .3536; vec2 a = p - vec2(0., 1.); float m = max(p.x + p.y, 0.) * .5; vec2 b = p - m; return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y); }
float star(vec2 p) { float a = atan(p.x, p.y), r = length(p), k = 6.2832 / 5.; a = mod(a + k * .5, k) - k * .5; vec2 q = r * vec2(cos(a), abs(sin(a))); q -= vec2(.95, 0.); vec2 d = normalize(vec2(-.62, .47)); return q.x * d.y - q.y * -d.x * -1. ; }
void main() {
  float a = 0., add = 0., r = length(vP); vec3 c = vC.rgb;
  if (vK < .5) { vec2 q = vP + vec2(0., -.12); float d = heart(vec2(q.x, q.y * .95 + .12)); a = smoothstep(.05, -.05, d); c *= .55 + .6 * smoothstep(-.9, .9, vP.y) + 1.6 * exp(-dot(vP - vec2(-.34, .34), vP - vec2(-.34, .34)) * 22.); c *= uSunColor * .10 + uSkyUp * .7 + .35; }
  else if (vK < 1.5) { float s = pow(max(0., 1. - abs(vP.x)), 5.) * exp(-abs(vP.y) * 9.) + pow(max(0., 1. - abs(vP.y)), 5.) * exp(-abs(vP.x) * 9.); a = min(1., s * 1.5 + exp(-r * r * 16.)); add = 1.; }
  else if (vK < 2.5) { a = exp(-r * r * 6.) * (1. - r); add = 1.; }
  else if (vK < 3.5) { a = step(max(abs(vP.x), abs(vP.y)), .86); c *= uSunColor * .11 + uSkyUp * 1.5 + .12; }
  else if (vK < 4.5) { a = smoothstep(.16, .0, abs(r - .8)) * .7; add = 1.; }
  else if (vK < 5.5) { float n = noise2(vP * 2. + vC.r * 30. + vWorld.xz * 3.); a = smoothstep(1., .1, r + (n - .5) * .6) * .5; c *= uSunColor * .12 + uSkyUp * 1.5; }
  else if (vK < 6.5) { a = smoothstep(1., .7, r) * .75; c *= uSunColor * .12 + uSkyUp * 1.6; }
  else { float s = min(length((vP - vec2(-.22, -.5)) * vec2(1., 1.35)) - .3, max(abs(vP.x - .05) - .06, abs(vP.y - .1) - .62)); s = min(s, max(abs(vP.x - .24) - .22, abs(vP.y - .6 + vP.x * .4) - .11)); a = smoothstep(.05, -.03, s); c *= uSunColor * .08 + uSkyUp * .5 + .5; }
  a *= vC.a * smoothstep(0., .06, vT) ;
  if (a < .004) discard;
  gl_FragColor = vec4((add > .5 ? c : worldFog(c, vWorld)) * a, a * (1. - add));
}`;

type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; size: number; a: number; va: number; k: number; g: number; drag: number; c: RGB };

export class Bits extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private live: Bit[] = [];
  private at: InstancedBufferAttribute;
  private how: InstancedBufferAttribute;
  private col: InstancedBufferAttribute;

  constructor(private readonly max = 320) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.boundingSphere = new Sphere(new Vector3(), 1e5);
    const attr = () => {
      const a = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    const [at, how, col] = [attr(), attr(), attr()];
    g.setAttribute('aAt', at);
    g.setAttribute('aHow', how);
    g.setAttribute('aCol', col);
    g.instanceCount = 0;
    super(
      g,
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        uniforms: { ...shared },
      }),
    );
    [this.at, this.how, this.col] = [at, how, col];
    this.frustumCulled = false;
    this.renderOrder = 24;
    this.visible = false;
  }

  burst({ kind, at, n = 1, speed, up, size, life, gravity, spread = 0.08, color }: Burst) {
    const l = LOOK[kind];
    const colors = (color ? (typeof color[0] === 'number' ? [color] : color) : l.color) as readonly RGB[];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 2 - 1;
      const h = Math.sqrt(1 - e * e);
      const v = (speed ?? l.speed) * (0.45 + 0.8 * Math.random());
      const [dx, dy, dz] = [Math.cos(a) * h, e, Math.sin(a) * h];
      this.live.push({
        x: at.x + dx * spread,
        y: at.y + dy * spread,
        z: at.z + dz * spread,
        vx: dx * v,
        vy: dy * v * 0.6 + (up ?? l.up) * (0.6 + 0.7 * Math.random()),
        vz: dz * v,
        t: 0,
        life: (life ?? l.life) * (0.7 + 0.5 * Math.random()),
        size: (size ?? l.size) * (kind === 'ring' ? 1 : 0.65 + 0.7 * Math.random()),
        a: kind === 'heart' || kind === 'note' ? (Math.random() - 0.5) * 0.7 : Math.random() * 6.3,
        va: kind === 'heart' || kind === 'note' ? (Math.random() - 0.5) * 0.8 : (Math.random() - 0.5) * (kind === 'confetti' ? 9 : 2.4),
        k: KINDS.indexOf(kind),
        g: gravity ?? l.gravity,
        drag: l.drag,
        c: colors[Math.floor(Math.random() * colors.length)],
      });
    }
    if (this.live.length > this.max) this.live.splice(0, this.live.length - this.max);
  }

  update(dt: number) {
    if (!this.live.length) {
      this.visible = false;
      return;
    }
    const { at, how, col } = this;
    let n = 0;
    this.live = this.live.filter((b) => (b.t += dt) < b.life);
    for (const b of this.live) {
      const e = Math.exp(-b.drag * dt);
      b.vx *= e;
      b.vy = b.vy * e - b.g * dt;
      b.vz *= e;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.a += b.va * dt;
      const u = b.t / b.life;
      const grow = b.k === 4 ? 0.25 + u * 1.2 : b.k === 5 ? 0.6 + u * 1.5 : Math.min(1, u * 9) * (b.k === 2 || b.k === 1 ? 1 - u * 0.6 : 1);
      at.setXYZW(n, b.x + (b.k === 0 ? Math.sin(b.t * 3 + b.a * 9) * 0.03 : 0), b.y, b.z, b.size * grow);
      how.setXYZW(n, b.k, u, b.a, 0);
      col.setXYZW(n, b.c[0], b.c[1], b.c[2], b.k === 3 ? Math.min(1, (1 - u) * 6) : b.k === 5 ? (1 - u) ** 1.5 : Math.min(1, (1 - u) * 2.6));
      n++;
    }
    this.geometry.instanceCount = n;
    this.visible = n > 0;
    at.needsUpdate = how.needsUpdate = col.needsUpdate = true;
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
