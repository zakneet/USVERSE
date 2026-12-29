import {
  BufferAttribute,
  Color,
  CustomBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  ShaderMaterial,
  Sphere,
  Vector3,
} from 'three';
import type { Bits } from '../engine/bits';
import type { World } from '../world';
import { clamp, random } from './map';

/** What a shell opens into. */
const FORMS = ['peony', 'double', 'willow', 'ring', 'heart', 'star'] as const;
type Form = (typeof FORMS)[number];
const TAU = Math.PI * 2;
const COLORS = ['#ffa91f', '#ff1f66', '#2f6dff', '#22ff6b', '#a033ff', '#ffdf9e', '#ff2a18', '#14d8ff'].map((c) => new Color(c));
const v = new Vector3();

/** One spark is a streak from where it was to where it is: it flies, slows down and falls by itself. */
const VERT = /* glsl */ `
attribute vec3 aDir; attribute vec4 aRnd;
uniform vec3 uAt, uFace; uniform float uAge, uPower, uFall, uDrag, uTail, uWidth;
varying vec2 vP; varying vec4 vRnd; varying float vHead;
vec3 way(float t) {
  float e = (1. - exp(-uDrag * t)) / uDrag;
  vec3 d = uFace.z > .5 ? vec3(aDir.x * uFace.x + aDir.z * uFace.y, aDir.y, aDir.z * uFace.x - aDir.x * uFace.y) : aDir;
  return uAt + d * uPower * e - vec3(0., uFall / uDrag * (t - e), 0.);
}
void main() {
  vec4 a = viewMatrix * vec4(way(max(0., uAge - uTail * (.5 + aRnd.x))), 1.);
  vec4 b = viewMatrix * vec4(way(uAge), 1.);
  vec2 d = b.xy - a.xy;
  float l = length(d);
  d = l > 1e-4 ? d / l : vec2(0., 1.);
  float w = uWidth * (.7 + .6 * aRnd.y);
  vec4 p = mix(a, b, position.y);
  p.xy += vec2(d.y, -d.x) * position.x * w + d * (position.y * 2. - 1.) * w;
  vP = position.xy; vRnd = aRnd; vHead = w / max(l + 2. * w, 1e-4);
  gl_Position = projectionMatrix * p;
}`;
const FRAG = /* glsl */ `
uniform vec3 uOne, uTwo; uniform float uAge, uLife, uTwinkle;
varying vec2 vP; varying vec4 vRnd; varying float vHead;
void main() {
  float k = uAge / uLife;
  float side = exp(-vP.x * vP.x * 5.) * (1. - vP.x * vP.x);
  float y = clamp(vP.y, 0., 1.), h = (1. - y - vHead) / max(vHead, .02);
  float along = pow(y, 2.6) * .55 + exp(-h * h * 2.) * 1.5;
  float dies = 1. - smoothstep(.45 + .4 * vRnd.x, 1., k);
  float blink = mix(1., step(.45, fract(vRnd.y * 7. + uAge * (7. + 9. * vRnd.x))) * 1.7, uTwinkle * smoothstep(.35, .75, k));
  vec3 c = mix(uOne, uTwo, max(vRnd.w, smoothstep(.15, .8, k) * (1. - vP.y * .5)));
  c = mix(c * (1. + 1.2 * exp(-uAge * 2.2)), vec3(1.6), .6 * exp(-uAge * 7.));
  gl_FragColor = vec4(c * side * along * dies * blink, 0.);
}`;

/** Which way each spark flies, for one form. */
function sparks(form: Form, n: number) {
  const rnd = random(form.length * 77 + n);
  const dir = new Float32Array(n * 3);
  const more = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    let p: number[];
    let two = 0;
    // A ball with even spaces between its sparks.
    const ball = (k: number, of: number, r: number) => {
      const y = 1 - (2 * (k + 0.5)) / of;
      const q = Math.sqrt(1 - y * y);
      const a = k * 2.399963;
      return [Math.cos(a) * q * r, y * r, Math.sin(a) * q * r];
    };
    const t = i / n;
    if (form === 'ring') {
      const core = i % 4 === 0;
      p = core ? ball(i / 4, n / 4, 0.36) : [Math.cos(t * TAU), Math.sin(t * TAU) * 0.42, Math.sin(t * TAU) * 0.9];
      two = core ? 1 : 0;
    } else if (form === 'heart') {
      const a = t * TAU;
      const r = i % 5 === 0 ? 0.55 : 1;
      p = [((16 * Math.sin(a) ** 3) / 16.5) * r, ((13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16.5) * r + 0.12, 0];
      two = i % 5 === 0 ? 1 : 0;
    } else if (form === 'star') {
      const s = t * 10;
      const at = (k: number) => {
        const a = (k / 10) * TAU;
        const r = k % 2 ? 0.42 : 1;
        return [Math.sin(a) * r, Math.cos(a) * r];
      };
      const [a, b] = [at(Math.floor(s)), at(Math.floor(s) + 1)];
      const f = s % 1;
      p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 0];
    } else if (form === 'double') {
      const inner = i % 3 === 0;
      p = ball(i, n, inner ? 0.5 : 1);
      two = inner ? 1 : 0;
    } else p = ball(i, n, 0.93 + rnd() * 0.12);
    dir.set(p, i * 3);
    more.set([rnd(), rnd(), rnd(), two], i * 4);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aDir', new InstancedBufferAttribute(dir, 3));
  g.setAttribute('aRnd', new InstancedBufferAttribute(more, 4));
  g.instanceCount = n;
  g.boundingSphere = new Sphere(new Vector3(), 1e5);
  return g;
}

type Shell = { s: number; x: number; y: number; z: number; w: number };
const KIND: Record<Form, { power: number; fall: number; drag: number; tail: number; life: number; twinkle: number; width: number; n: number }> = {
  peony: { power: 24, fall: 2.8, drag: 1.55, tail: 0.32, life: 2.6, twinkle: 0.5, width: 0.23, n: 1 },
  double: { power: 25, fall: 2.8, drag: 1.6, tail: 0.26, life: 2.6, twinkle: 0.9, width: 0.22, n: 1.15 },
  willow: { power: 17, fall: 4, drag: 1.1, tail: 1.15, life: 3.9, twinkle: 1, width: 0.17, n: 0.8 },
  ring: { power: 25, fall: 2.4, drag: 1.6, tail: 0.2, life: 2.4, twinkle: 0.4, width: 0.26, n: 0.66 },
  heart: { power: 22, fall: 1.3, drag: 1.7, tail: 0.13, life: 3, twinkle: 0.25, width: 0.32, n: 0.62 },
  star: { power: 24, fall: 1.4, drag: 1.7, tail: 0.13, life: 2.8, twinkle: 0.4, width: 0.3, n: 0.62 },
};

/** Fireworks above the sea of clouds. Everything about a shell follows from its seed, so both phones see the same one. */
export class Fireworks {
  private readonly forms = new Map<Form, InstancedBufferGeometry>();
  private readonly pool: { mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>; born: number; life: number }[] = [];
  private rockets: { shell: Shell; t0: number }[] = [];
  private time = 0;
  private slot = -1;
  private glow = 0;
  /** What goes up by itself, one stretch after another: seconds, and the time between two. */
  private plan: { until: number; gap: number; chance: number }[] = [];
  private seen = -99;
  hearts = false;

  constructor(
    private readonly world: World,
    private readonly scene: { add(o: Mesh): unknown; remove(o: Mesh): unknown; environmentIntensity: number },
    private readonly bits: Bits,
  ) {}

  /** A show that goes on by itself: a finale at midnight, a bouquet to begin the evening, then one now and then. */
  show(kind: 'none' | 'evening' | 'finale') {
    const t = this.time;
    const evening = (from: number) => [
      { until: from + 75, gap: 3.4, chance: 0.62 },
      { until: Infinity, gap: 13, chance: 0.7 },
    ];
    this.plan = kind === 'none' || this.world.setup.still ? [] : kind === 'finale' ? [{ until: t + 42, gap: 0.55, chance: 0.92 }, ...evening(t + 42)] : evening(t);
    if (kind !== 'none') this.world.sound.prepare(['whistle', 'boom', 'crackle']);
  }

  /** Where one opens so that I see it: in my own sky, over the clouds, wherever I happen to look. */
  private aim(camera: PerspectiveCamera, seed: number): Shell {
    const rnd = random(seed);
    camera.getWorldDirection(v);
    const half = (camera.fov * Math.PI) / 360;
    const side = Math.atan(Math.tan(half) * camera.aspect);
    const w = Math.atan2(v.x, v.z) + (rnd() - 0.5) * 1.1 * side;
    const up = 0.4 + rnd() * (camera.aspect < 0.85 ? 0.32 : 0.16);
    const far = 48 + rnd() * 16;
    return { s: seed, x: camera.position.x + Math.sin(w) * far, y: camera.position.y + Math.tan(up) * far, z: camera.position.z + Math.cos(w) * far, w };
  }
  /** Sends one up. The same number gives the same shape and colours on both phones. */
  fire(seed: number, camera: PerspectiveCamera, look = true) {
    if (!Number.isSafeInteger(seed) || seed < 0 || this.rockets.length > 9) return;
    this.rockets.push({ shell: this.aim(camera, seed), t0: this.time });
    if (look) this.seen = this.time;
    this.world.sound.play('whistle', { gain: 0.12, rate: 0.85 + random(seed ^ 5)() * 0.35 });
  }
  /** Whether there is something to look up for. */
  get on() {
    return this.time - this.seen < 5 && !this.world.setup.still;
  }

  private open({ s, x, y, z, w }: Shell) {
    const { sound, engine } = this.world;
    const rnd = random(s ^ 0x3c1);
    const r = rnd();
    const form: Form = this.hearts
      ? r < 0.55
        ? 'heart'
        : r < 0.8
          ? 'peony'
          : 'willow'
      : r < 0.3
        ? 'peony'
        : r < 0.54
          ? 'double'
          : r < 0.74
            ? 'willow'
            : r < 0.85
              ? 'ring'
              : r < 0.94
                ? 'heart'
                : 'star';
    const kind = KIND[form];
    let g = this.forms.get(form);
    if (!g) this.forms.set(form, (g = sparks(form, Math.round((engine.quality.tier < 2 ? 120 : 210) * kind.n))));
    let one = this.pool.find((p) => this.time - p.born > p.life);
    if (!one) {
      if (this.pool.length >= 9) return;
      const mesh = new Mesh(
        g,
        new ShaderMaterial({
          vertexShader: VERT,
          fragmentShader: FRAG,
          transparent: true,
          depthWrite: false,
          // Light is only ever added.
          blending: CustomBlending,
          blendSrc: OneFactor,
          blendDst: OneMinusSrcAlphaFactor,
          uniforms: Object.fromEntries(
            ['uAge', 'uLife', 'uPower', 'uFall', 'uDrag', 'uTail', 'uWidth', 'uTwinkle']
              .map((n) => [n, { value: 0 }] as [string, { value: unknown }])
              .concat([
                ['uAt', { value: new Vector3() }],
                ['uFace', { value: new Vector3() }],
                ['uOne', { value: new Color() }],
                ['uTwo', { value: new Color() }],
              ]),
          ),
        }),
      );
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.pool.push((one = { mesh, born: 0, life: 0 }));
    }
    const u = one.mesh.material.uniforms;
    one.mesh.geometry = g;
    one.born = this.time;
    one.life = kind.life;
    const flat = form === 'heart' || form === 'star' || form === 'ring';
    const gold = form === 'willow';
    const first = form === 'heart' ? COLORS[rnd() < 0.7 ? 1 : 6] : gold ? COLORS[0] : COLORS[Math.floor(rnd() * COLORS.length)];
    const second = gold ? COLORS[5] : COLORS[Math.floor(rnd() * COLORS.length)];
    // As bright at noon as at night, when the eye opens wide.
    const k = 3.1 / Math.max(0.5, engine.post.exposure);
    (u.uOne.value as Color).copy(first).multiplyScalar(k);
    (u.uTwo.value as Color).copy(second).multiplyScalar(k);
    (u.uAt.value as Vector3).set(x, y, z);
    // Flat ones face whoever they were aimed for.
    (u.uFace.value as Vector3).set(-Math.cos(w), Math.sin(w), flat ? 1 : 0);
    Object.assign(u.uLife, { value: kind.life });
    Object.assign(u.uPower, { value: kind.power * (0.85 + rnd() * 0.3) });
    Object.assign(u.uFall, { value: kind.fall });
    Object.assign(u.uDrag, { value: kind.drag });
    Object.assign(u.uTail, { value: kind.tail });
    Object.assign(u.uWidth, { value: kind.width });
    Object.assign(u.uTwinkle, { value: kind.twinkle });
    this.glow = 1;
    const light = (size: number, life: number, f: number) =>
      this.bits.burst({ kind: 'spark', at: { x, y, z }, n: 1, size, life, speed: 0, up: 0, gravity: 0, color: [first.r * k * f, first.g * k * f, first.b * k * f] });
    light(3.2, 0.22, 1.4);
    // The haze around it takes its colour.
    light(22, 1.4, 0.05);
    // Light is faster than sound.
    sound.play('boom', { gain: 0.42, delay: 0.16, rate: 0.85 + rnd() * 0.3 });
    if (kind.twinkle > 0.8) sound.play('crackle', { gain: 0.2, delay: 1.1 });
  }

  update(dt: number, time: number, camera: PerspectiveCamera) {
    this.time = time;
    while (this.plan.length && time > this.plan[0].until) this.plan.shift();
    const now = this.plan[0];
    if (now) {
      // Counted on the shared clock, so that both see the same one at the same moment.
      const slot = Math.floor(this.world.link.now() / now.gap);
      if (slot !== this.slot) {
        this.slot = slot;
        const seed = (slot * 7919) % 2 ** 31;
        if (random(seed ^ 0x77)() < now.chance) this.fire(seed, camera, now.gap < 10);
      }
    }
    for (const r of this.rockets) {
      const k = (time - r.t0) / 1.05;
      if (k < 1) {
        const { x, y, z } = r.shell;
        const e = 1 - (1 - k) ** 2;
        this.bits.burst({ kind: 'spark', at: { x: x + Math.sin(k * 9) * 0.25, y: y - 34 * (1 - e), z }, n: 1, size: 0.26, life: 0.4, speed: 0.4, up: -0.5, gravity: 1, color: [3.4, 2.1, 0.9] });
      } else this.open(r.shell);
    }
    this.rockets = this.rockets.filter((r) => time - r.t0 < 1.05);
    for (const p of this.pool) {
      const age = time - p.born;
      p.mesh.visible = age < p.life;
      p.mesh.material.uniforms.uAge.value = age;
    }
    if (this.glow > 0 && !this.world.setup.still) {
      // The whole island lights up for a moment.
      this.glow = Math.max(0, this.glow - dt / 0.9);
      this.scene.environmentIntensity = this.world.island!.sky.mood.sky * (1 + 0.75 * this.glow * this.glow * this.world.island!.sky.mood.night);
    }
  }

  dispose() {
    for (const p of this.pool) {
      this.scene.remove(p.mesh);
      p.mesh.material.dispose();
    }
    for (const g of this.forms.values()) g.dispose();
  }
}
