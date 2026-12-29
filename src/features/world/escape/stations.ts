import {
  AdditiveBlending,
  type BufferGeometry,
  CircleGeometry,
  Color,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Sound } from '../audio/sound';
import type { ModelSet } from '../engine/models';
import { surfaceMaterial, type Surfaces } from '../engine/surfaces';
import { angleDelta } from '../island/map';
import type { Wardrobe } from '../island/scenery';
import { type Half, type Hit, maskOf, needles, type Puzzle, type PuzzleOf, SLACK, type State, TURNS } from './rules';
import { VALVE } from './signs';

/** The colours of the six signs, in the order of `TINTS`. */
export const HUES = ['#e3223a', '#ffbe1a', '#2fa844', '#2a78ea', '#8f49dc', '#ff7716'] as const;
/** Half-steps up from the lowest bell. */
export const SCALE = [0, 2, 4, 7, 9, 12] as const;
export const pitch = (i: number) => 2 ** ((SCALE[i] - 5) / 12);

const PI = Math.PI;
const rad = (d: number) => (d * PI) / 180;
const ease = (from: number, to: number, dt: number, speed = 12) => (dt ? from + (to - from) * (1 - Math.exp(-dt * speed)) : to);
const near0 = (a: number, k: number) => (a > 0 ? Math.sin((1 - a) * PI) * k : 0);

/** White models take any colour, and light if they should shine. */
export class Paint {
  private readonly all = new Map<string, MeshStandardMaterial>();
  constructor(private readonly s: Surfaces) {}
  of(color: string, glow = 0) {
    const k = `${color} ${glow}`;
    let m = this.all.get(k);
    if (!m) {
      const c = new Color(color);
      m = surfaceMaterial(this.s, { color: c, emissive: c, emissiveIntensity: glow });
      this.all.set(k, m);
    }
    return m;
  }
  dispose() {
    for (const m of this.all.values()) m.dispose();
  }
}

export type Kit = { set: ModelSet; wear: Wardrobe; paint: Paint; play: Sound['play'] };
export type Spot = { id: string; at: Vector3 };
/** Half of a lock: a machine to touch, or the clue for the one in the other room. */
export type Station = {
  half: Half;
  root: Group;
  /** What only the one who stands before it may know. */
  secret: Group;
  spots: Spot[];
  /** How far from the middle of a part a finger may land. */
  grip: number;
  /** What a close look shows: the middle of it, its size in metres, and how far it leans back. */
  view: { at: Vector3; w: number; h: number; tilt: number };
  /** Its feet on the floor, seen from the wall behind it. */
  feet: [x0: number, z0: number, x1: number, z1: number][];
  /** Where one stands to use it, and where its middle is when it stands free. */
  front: number;
  mid: number;
  show(s: State, dt: number, time: number, done: boolean): void;
  touch?(part: string, hit: Hit): void;
};
type Made = Omit<Station, 'half' | 'root' | 'secret'>;

function mesh(k: Kit, name: string, m: Material = k.wear.solid) {
  const o = new Mesh(k.set.get(name).solid!, m);
  o.receiveShadow = true;
  return o;
}
function put<T extends Group | Mesh>(to: Group, o: T, x: number, y: number, z: number, s = 1): T {
  o.position.set(x, y, z);
  o.scale.setScalar(s);
  to.add(o);
  return o;
}
function group(to: Group, x: number, y: number, z: number, lean = 0) {
  const g = put(to, new Group(), x, y, z);
  g.rotation.x = -rad(lean);
  return g;
}
const flat = (color: number, k = 1) => new MeshBasicMaterial({ color: new Color(color).multiplyScalar(k) });
/** A soft patch of light on something. */
function pool(w: number, h: number, color: [number, number, number]) {
  const m = new ShaderMaterial({
    uniforms: { uColor: { value: new Vector3(...color) }, uOn: { value: 1 } },
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vP; uniform vec3 uColor; uniform float uOn; void main() { float r = length(vP); gl_FragColor = vec4(uColor * uOn * smoothstep(1., .1, r), 1.); }',
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  return new Mesh(new PlaneGeometry(w, h), m);
}
/** Many of one kind, each of which shines or does not. */
class Row {
  private readonly dark: InstancedMesh;
  private readonly lit: InstancedMesh;
  private was = -1;
  constructor(
    to: Group,
    g: BufferGeometry,
    dark: Material,
    lit: Material,
    private readonly at: readonly (readonly [number, number, number])[],
    private readonly size: number,
    private readonly big = 1,
  ) {
    this.dark = new InstancedMesh(g, dark, at.length);
    this.lit = new InstancedMesh(g, lit, at.length);
    this.dark.frustumCulled = this.lit.frustumCulled = false;
    to.add(this.dark, this.lit);
  }
  show(mask: number) {
    if (mask === this.was) return;
    this.was = mask;
    const m = new Matrix4();
    this.at.forEach(([x, y, z], i) => {
      const on = !!(mask & (1 << i));
      const set = (o: InstancedMesh, s: number) => o.setMatrixAt(i, m.makeScale(s, s, s).setPosition(x, y, z));
      set(this.dark, on ? 0 : this.size);
      set(this.lit, on ? this.size * this.big : 0);
    });
    this.dark.instanceMatrix.needsUpdate = this.lit.instanceMatrix.needsUpdate = true;
  }
}
const first = (n: number) => (1 << n) - 1;

// ─────────── the marble under dark glass, and the plan of its walls
const SIDE = 0.9;
const cell = (n: number, c: number) => [(((c % n) + 0.5) / n - 0.5) * SIDE, (0.5 - (Math.floor(c / n) + 0.5) / n) * SIDE] as const;
function marble(k: Kit, p: PuzzleOf<'maze'>, to: Group, lift: number) {
  const r = 0.26 / p.n;
  const ball = put(to, mesh(k, 'orb', k.paint.of('#bfe0ff', 1.5)), 0, 0, lift + r * 0.6, r);
  const [gx, gy] = cell(p.n, p.to);
  const goal = put(to, mesh(k, 'mark_0', k.paint.of(HUES[0], 1.3)), gx, gy, lift, 0.5 / p.n);
  const [sx, sy] = cell(p.n, p.from);
  const start = put(to, new Mesh(new RingGeometry(r * 1.25, r * 1.5, 28), flat(0x7fb4e8, 0.7)), sx, sy, lift + 0.002);
  let [x, y] = cell(p.n, p.from);
  let bumps = 0;
  let shake = 0;
  let from: readonly [number, number] = [x, y];
  return (s: State, dt: number, time: number, done: boolean) => {
    if (s[1] !== bumps) {
      bumps = s[1];
      shake = 0.24;
      from = [x, y];
    }
    shake = Math.max(0, shake - dt);
    const [tx, ty] = shake > 0 ? from : cell(p.n, s[0]);
    x = ease(x, tx, dt, 13);
    y = ease(y, ty, dt, 13);
    const j = shake > 0 ? Math.sin(shake * 90) * 0.012 : 0;
    ball.position.set(x + j, y + j * 0.6, lift + r * 0.6);
    goal.scale.setScalar((0.5 / p.n) * (1 + 0.1 * Math.sin(time * 4)) * (done ? 1.35 : 1));
    start.visible = p.back;
  };
}
function mazeTable(k: Kit, p: PuzzleOf<'maze'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'maze_table'));
  const field = group(secret, 0, 0.9, 0.64, 90);
  const dots = new InstancedMesh(new CircleGeometry(0.0055, 10), flat(0xc9a05a, 0.55), p.n * p.n);
  const m = new Matrix4();
  for (let c = 0; c < p.n * p.n; c++) dots.setMatrixAt(c, m.makeTranslation(...cell(p.n, c), 0.002));
  field.add(dots);
  const roll = marble(k, p, field, 0.004);
  const keys = [0, 1, 2, 3].map((i) => {
    const o = put(field, mesh(k, 'arrow'), Math.sin((i * PI) / 2) * 0.525, Math.cos((i * PI) / 2) * 0.525, 0.008, 1.08);
    o.rotation.z = (-i * PI) / 2;
    return { o, dip: 0 };
  });
  return {
    grip: 0.085,
    spots: ['n', 'e', 's', 'w'].map((id, i) => ({ id, at: new Vector3(Math.sin((i * PI) / 2) * 0.525, 0.94, 0.64 - Math.cos((i * PI) / 2) * 0.525) })),
    view: { at: new Vector3(0, 0.9, 0.64), w: 1.42, h: 1.34, tilt: rad(62) },
    feet: [[-0.6, 0.04, 0.6, 1.24]],
    front: 1.72,
    mid: 0.64,
    show(s, dt, time, done) {
      roll(s, dt, time, done);
      for (const q of keys) {
        q.dip = Math.max(0, q.dip - dt * 5);
        q.o.position.z = 0.008 - near0(q.dip, 0.014);
      }
    },
    touch: (part) => void (keys['nesw'.indexOf(part)].dip = 1),
  };
}
function mazePlan(k: Kit, p: PuzzleOf<'maze'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'maze_frame'));
  const field = group(secret, 0, 1.55, 0.066);
  const { n } = p;
  const w = SIDE / n;
  const bars: Matrix4[] = [];
  const turn = new Matrix4().makeRotationZ(PI / 2);
  for (let c = 0; c < n * n; c++) {
    const [x, y] = cell(n, c);
    const long = new Matrix4().makeScale(w + 0.02, 1, 1);
    if (c % n < n - 1 && !(p.open[c] & 2))
      bars.push(
        new Matrix4()
          .makeTranslation(x + w / 2, y, 0)
          .multiply(turn)
          .multiply(long),
      );
    if (c < n * (n - 1) && !(p.open[c] & 4)) bars.push(new Matrix4().makeTranslation(x, y - w / 2, 0).multiply(long));
  }
  const walls = new InstancedMesh(k.set.get('bar').solid!, k.wear.solid, bars.length);
  bars.forEach((m, i) => walls.setMatrixAt(i, m));
  field.add(walls);
  const roll = marble(k, p, field, 0.006);
  return { grip: 0.1, spots: [], view: { at: new Vector3(0, 1.57, 0.07), w: 1.36, h: 1.36, tilt: 0 }, feet: [[-0.6, 0, 0.6, 0.1]], front: 0.95, mid: 0, show: roll };
}

// ─────────── the boiler and its dials
const VX = [-0.47, 0, 0.47] as const;
const VY = 1.22;
function boiler(k: Kit, p: PuzzleOf<'valves'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'boiler'));
  const wheels = VX.map((x, i) => {
    const hue = HUES[VALVE[i]];
    const at = put(secret, new Group(), x, VY, 0.245);
    at.add(mesh(k, 'wheel', k.paint.of(hue)), mesh(k, 'pointer'));
    put(secret, mesh(k, `mark_${VALVE[i]}`, k.paint.of(hue, 0.35)), x, VY + 0.34, 0.215, 0.085);
    return at;
  });
  const at = [0, 0, 0];
  void p;
  return {
    grip: 0.098,
    spots: VX.flatMap((x, i) => [
      { id: `${i}-`, at: new Vector3(x - 0.115, VY - 0.33, 0.24) },
      { id: `${i}+`, at: new Vector3(x + 0.115, VY - 0.33, 0.24) },
    ]),
    view: { at: new Vector3(0, 1.24, 0.2), w: 1.62, h: 1.3, tilt: 0.06 },
    feet: [[-0.78, 0, 0.78, 0.5]],
    front: 1.05,
    mid: 0.2,
    show(s, dt) {
      wheels.forEach((o, i) => {
        at[i] = ease(at[i], s[i], dt, 9);
        o.rotation.z = -rad(-135 + (270 / TURNS) * at[i]);
      });
    },
  };
}
function gauges(k: Kit, p: PuzzleOf<'valves'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'gauges'));
  const angle = (v: number) => rad(-120 + 24 * v);
  const parts = VX.map((x, i) => {
    const [a, b] = [angle(Math.max(0, p.goal[i] - SLACK)), angle(Math.min(10, p.goal[i] + SLACK))];
    put(secret, new Mesh(new RingGeometry(0.118, 0.172, 26, 1, PI / 2 - b, b - a), flat(0x39c25a, 0.9)), x, 1.6, 0.0975);
    return { needle: put(secret, mesh(k, 'needle'), x, 1.6, 0.1), lamp: put(secret, mesh(k, 'orb'), x, 1.285, 0.075, 0.026), v: 0 };
  });
  const [on, off] = [k.paint.of('#4dff7c', 2.6), k.paint.of('#5a2420', 0)];
  return {
    grip: 0.1,
    spots: [],
    view: { at: new Vector3(0, 1.62, 0.1), w: 1.62, h: 0.92, tilt: 0 },
    feet: [[-0.7, 0, 0.7, 0.1]],
    front: 0.95,
    mid: 0,
    show(s, dt, time) {
      needles(p, s).forEach((v, i) => {
        const q = parts[i];
        q.v = ease(q.v, v, dt, 6);
        q.needle.rotation.z = -angle(q.v) + Math.sin(time * 11 + i * 2) * 0.008 * (q.v > 0.05 ? 1 : 0);
        q.lamp.material = Math.abs(v - p.goal[i]) <= SLACK ? on : off;
      });
    },
  };
}

// ─────────── the safe and its numbers
function safe(k: Kit, p: PuzzleOf<'safe'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'safe'));
  const door = put(root, new Group(), -0.44, 0.985, 0.655);
  door.add(mesh(k, 'safe_door'));
  const dial = put(door, mesh(k, 'safe_dial'), 0.44, 0.1, 0.0595);
  const handle = put(door, mesh(k, 'safe_handle'), 0.44, -0.235, 0.046);
  const n = p.order.length;
  const row = p.order.map((c, i) => {
    const o = put(secret, mesh(k, `mark_${c}`), (i - (n - 1) / 2) * 0.165, 1.59, 0.464, 0.105);
    return { o, on: k.paint.of(HUES[c], 2.4), off: k.paint.of(HUES[c], 0.3) };
  });
  let turn = 0;
  let open = 0;
  let no = 0;
  return {
    grip: 0.105,
    spots: [
      { id: 'left', at: new Vector3(-0.33, 1.085, 0.74) },
      { id: 'right', at: new Vector3(0.33, 1.085, 0.74) },
      { id: 'ok', at: new Vector3(0, 0.75, 0.76) },
    ],
    view: { at: new Vector3(0, 1.2, 0.62), w: 1.24, h: 1.16, tilt: 0.05 },
    feet: [[-0.56, 0, 0.56, 0.72]],
    front: 1.25,
    mid: 0.36,
    show(s, dt, time, done) {
      turn += angleDelta(turn, rad(s[0] * 36)) * (dt ? 1 - Math.exp(-dt * 16) : 1);
      dial.rotation.z = turn;
      open = done ? Math.min(3, open + dt) : 0;
      no = Math.max(0, no - dt);
      const swing = Math.max(0, Math.min(1, (open - 0.7) / 1.5));
      door.rotation.y = -rad(112) * swing * swing * (3 - 2 * swing);
      handle.rotation.z = -Math.min(1, open / 0.6) * rad(120) + (no > 0 ? Math.sin(no * 60) * 0.12 : 0);
      row.forEach((q, i) => (q.o.material = done || i < s[1] || (no > 0 && Math.sin(time * 40) > 0) ? q.on : q.off));
    },
    touch: (_part, hit) => void (hit === 'wrong' && (no = 0.5)),
  };
}
function library(k: Kit, p: PuzzleOf<'safe'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'library'));
  const ink = k.paint.of('#fff4dc', 0.25);
  HUES.forEach((hue, i) => {
    const [x, y] = [((i % 3) - 1) * 0.44, i < 3 ? 1.625 : 1.175];
    put(secret, mesh(k, 'shield', k.paint.of(hue, 0.04)), x, y, 0.112);
    const d = p.digits[i];
    put(secret, mesh(k, `mark_${i}`, ink), x, y + (d < 0 ? 0.02 : 0.095), 0.14, d < 0 ? 0.13 : 0.105);
    if (d >= 0) put(secret, mesh(k, `digit_${d}`, ink), x, y - 0.075, 0.14, 0.72);
  });
  return { grip: 0.1, spots: [], view: { at: new Vector3(0, 1.4, 0.14), w: 1.5, h: 1.04, tilt: 0 }, feet: [[-0.78, 0, 0.78, 0.38]], front: 1.1, mid: 0, show: () => undefined };
}

// ─────────── the stones and the magic lantern
function tablet(k: Kit, p: PuzzleOf<'runes'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'tablet'));
  const top = group(secret, 0, 1.2, 0.44, 28);
  const [calm, lit] = [k.paint.of('#ffffff'), k.paint.of('#ffc860', 1.5)];
  const stones = p.board.map((g, i) => {
    const o = put(top, new Group(), ((i % 3) - 1) * 0.29, (1 - Math.floor(i / 3)) * 0.29, 0);
    const sign = put(o, mesh(k, `glyph_${g}`, calm), 0, 0, 0.056, 0.17);
    sign.scale.z = 0.11;
    o.add(mesh(k, 'stone'));
    return { o, sign, dip: 0, glow: 0 };
  });
  const n = p.seq.length;
  const lamps = new Row(
    top,
    k.set.get('orb').solid!,
    k.paint.of('#4a4038'),
    k.paint.of('#ffce66', 3),
    p.seq.map((_, i) => [(i - (n - 1) / 2) * 0.1, 0.487, 0.05] as const),
    0.02,
    1.25,
  );
  let no = 0;
  return {
    grip: 0.138,
    spots: stones.map((q, i) => {
      const a = rad(28);
      const y = q.o.position.y;
      return { id: String(i), at: new Vector3(q.o.position.x, 1.2 + y * Math.cos(a) + 0.06 * Math.sin(a), 0.44 - y * Math.sin(a) + 0.06 * Math.cos(a)) };
    }),
    view: { at: new Vector3(0, 1.2, 0.44), w: 1.2, h: 1.2, tilt: rad(28) },
    feet: [[-0.54, 0, 0.54, 0.84]],
    front: 1.3,
    mid: 0.42,
    show(s, dt, time, done) {
      no = Math.max(0, no - dt);
      for (const q of stones) {
        q.dip = Math.max(0, q.dip - dt * 4);
        q.glow = Math.max(0, q.glow - dt * 1.6);
        q.o.position.z = -near0(q.dip, 0.026) + (no > 0 ? Math.sin(no * 70 + q.o.position.x * 9) * 0.004 : 0);
        q.sign.material = done || q.glow > 0 ? lit : calm;
      }
      lamps.show(done ? first(n) : no > 0 && Math.sin(time * 40) > 0 ? first(n) : first(s[0]));
    },
    touch(part, hit) {
      const q = stones[Number(part)];
      if (!q) return;
      q.dip = 1;
      if (hit === 'wrong') no = 0.5;
      else q.glow = 1;
    },
  };
}
function lantern(k: Kit, p: PuzzleOf<'runes'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'lantern'));
  put(secret, pool(1.5, 1.24, [0.5, 0.34, 0.14]), 0, 1.73, 0.094);
  const [ink, red] = [k.paint.of('#3b1c12'), k.paint.of('#a3222a')];
  const n = p.seq.length;
  const cols = n <= 4 ? 2 : 3;
  const [w, h] = [1.12 / cols, 0.47];
  p.seq.forEach((c, i) => {
    const x = ((i % cols) - (cols - 1) / 2) * w;
    const y = 1.735 + (0.5 - Math.floor(i / cols)) * h;
    const o = put(secret, mesh(k, `glyph_${p.board[c]}`, ink), x + 0.05, y, 0.09, cols > 2 ? 0.25 : 0.29);
    o.scale.z = 0.05;
    const d = put(secret, mesh(k, `digit_${i + 1}`, red), x - (cols > 2 ? 0.125 : 0.142), y + 0.1, 0.09, cols > 2 ? 0.42 : 0.5);
    d.scale.z = 0.3;
  });
  return { grip: 0.1, spots: [], view: { at: new Vector3(0, 1.73, 0.09), w: 1.5, h: 1.16, tilt: 0 }, feet: [[-0.86, 0, -0.38, 1.26]], front: 1.0, mid: 0, show: () => undefined };
}

// ─────────── the clocks
function hands(k: Kit, to: Group, z: number, long: number, short: number) {
  const m = put(to, mesh(k, 'hand_long'), 0, 0, z + 0.004, long);
  const h = put(to, mesh(k, 'hand_short'), 0, 0, z, short);
  m.scale.z = h.scale.z = 0.24;
  return { m, h };
}
const hourAt = (h: number, m: number) => rad(h * 30 + m * 2.5);
function clock(k: Kit, p: PuzzleOf<'clock'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'clock'));
  const face = put(secret, new Group(), 0, 1.8, 0.254);
  const { m, h } = hands(k, face, 0, 0.27, 0.19);
  const sign = put(secret, mesh(k, `glyph_${p.mark}`, k.paint.of('#ffffff', 0.1)), 0, 2.5, 0.262, 0.185);
  sign.scale.z = 0.1;
  const swing = put(root, mesh(k, 'pendulum'), 0, 1.2, 0.1);
  const doors = [-1, 1].map((s) => {
    const o = put(root, mesh(k, 'hatch'), s * 0.085, 2.235, 0.262);
    o.scale.x = -s;
    return o;
  });
  const bird = put(root, mesh(k, 'cuckoo'), 0, 2.225, 0.17, 1.1);
  const chain = put(root, mesh(k, 'chain'), 0.55, 1.18, 0.2);
  let [am, ah] = [0, 0];
  let pull = 0;
  let out = 0;
  let calls = 0;
  let was = false;
  return {
    grip: 0.098,
    spots: [
      { id: 'h-', at: new Vector3(-0.335, 1.385, 0.28) },
      { id: 'h+', at: new Vector3(-0.1, 1.385, 0.28) },
      { id: 'm-', at: new Vector3(0.1, 1.385, 0.28) },
      { id: 'm+', at: new Vector3(0.335, 1.385, 0.28) },
      { id: 'ok', at: new Vector3(0.55, 0.96, 0.25) },
    ],
    view: { at: new Vector3(0.06, 1.73, 0.25), w: 1.3, h: 1.8, tilt: 0 },
    feet: [[-0.52, 0, 0.6, 0.46]],
    front: 1.05,
    mid: 0.2,
    show(s, dt, time, done) {
      const k1 = dt ? 1 - Math.exp(-dt * 12) : 1;
      am += angleDelta(am, rad(s[1] * 30)) * k1;
      ah += angleDelta(ah, hourAt(s[0], s[1])) * k1;
      m.rotation.z = -am;
      h.rotation.z = -ah;
      swing.rotation.z = 0.13 * Math.sin(time * PI);
      if (done && !was) [out, calls] = [3.2, 3];
      was = done;
      pull = Math.max(0, pull - dt * 2.4);
      chain.position.y = 1.18 - near0(pull, 0.09);
      out = Math.max(0, out - dt);
      const a = calls ? Math.min(1, Math.max(0, Math.sin(((out * calls) / (calls === 3 ? 3.2 : 1.3)) * PI) ** 2 * 1.6)) : 0;
      const ajar = out > 0 ? Math.min(1, out * 5) : 0;
      doors.forEach((o, i) => (o.rotation.y = (i ? 1 : -1) * rad(115) * ajar));
      bird.position.z = 0.17 + 0.17 * a;
      bird.visible = out > 0;
      if (!out) calls = 0;
    },
    touch(part, hit) {
      if (part !== 'ok') return;
      pull = 1;
      if (hit === 'wrong') [out, calls] = [1.3, 1];
    },
  };
}
function clocks(k: Kit, p: PuzzleOf<'clock'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'clocks'));
  const n = p.faces.length;
  const cols = n === 4 ? 2 : 3;
  const rows = n > 3 ? 2 : 1;
  const size = n === 3 ? 1.16 : n === 4 ? 1.1 : 0.98;
  p.faces.forEach((f, i) => {
    const at = put(secret, new Group(), ((i % cols) - (cols - 1) / 2) * (cols === 2 ? 0.66 : 0.5), 1.645 - (Math.floor(i / cols) - (rows - 1) / 2) * 0.62, 0.052, size);
    at.add(mesh(k, 'clock_small'));
    const { m, h } = hands(k, at, 0.06, 0.142, 0.098);
    m.rotation.z = -rad(f.m * 30);
    h.rotation.z = -hourAt(f.h, f.m);
    put(at, mesh(k, 'badge'), 0, -0.232, 0.02);
    const g = put(at, mesh(k, `glyph_${f.mark}`, k.paint.of('#ffffff', 0.12)), 0, -0.232, 0.034, 0.118);
    g.scale.z = 0.07;
  });
  return { grip: 0.1, spots: [], view: { at: new Vector3(0, 1.6, 0.1), w: 1.7, h: 1.46, tilt: 0 }, feet: [[-0.75, 0, 0.75, 0.12]], front: 0.98, mid: 0, show: () => undefined };
}

// ─────────── the stars
const places = (n: number, gap: number, z: number) => Array.from({ length: n * n }, (_, c) => [((c % n) - (n - 1) / 2) * gap, ((n - 1) / 2 - Math.floor(c / n)) * gap, z] as const);
/** Thin lines from star to star. */
function lines(k: Kit, to: Group, line: readonly number[], at: ReturnType<typeof places>, m: Material) {
  const o = new InstancedMesh(k.set.get('bar').solid!, m, line.length - 1);
  o.frustumCulled = false;
  const q = new Matrix4();
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [at[line[i - 1]], at[line[i]]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    q.makeRotationZ(Math.atan2(b[1] - a[1], b[0] - a[0]));
    q.multiply(new Matrix4().makeScale(Math.max(0.01, l - 0.075), 0.28, 0.1)).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] - 0.002);
    o.setMatrixAt(i - 1, q);
  }
  to.add(o);
  return o;
}
function starDesk(k: Kit, p: PuzzleOf<'stars'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'star_desk'));
  const top = group(secret, 0, 1.22, 0.46, 30);
  const gap = 0.93 / p.n;
  const at = places(p.n, gap, 0.02);
  const seats = new InstancedMesh(k.set.get('star_seat').solid!, k.wear.solid, at.length);
  const m = new Matrix4();
  at.forEach(([x, y], i) => seats.setMatrixAt(i, m.makeTranslation(x, y, 0.008)));
  top.add(seats);
  const row = new Row(top, k.set.get('mark_1').solid!, k.paint.of('#4d5c8c', 0.05), k.paint.of('#ffd27a', 2.2), at, 0.058, 1.5);
  const way = lines(k, top, p.line, at, k.paint.of('#ffe3a4', 1.8));
  const c = Math.cos(rad(30));
  return {
    grip: gap * 0.49,
    spots: at.map(([x, y], i) => ({ id: String(i), at: new Vector3(x, 1.22 + y * c + 0.01, 0.46 - y * 0.5 + 0.02) })),
    view: { at: new Vector3(0, 1.22, 0.46), w: 1.24, h: 1.24, tilt: rad(30) },
    feet: [[-0.58, 0, 0.58, 0.9]],
    front: 1.36,
    mid: 0.44,
    show(s, _dt, _time, done) {
      row.show(s[0]);
      way.visible = done;
    },
  };
}
function starChart(k: Kit, p: PuzzleOf<'stars'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'star_chart'));
  const sky = put(secret, new Group(), 0, 1.6, 0.03);
  const at = places(p.n, p.n > 4 ? 0.187 : 0.243, 0.012);
  put(sky, pool(1.24, 1.24, [0.012, 0.02, 0.07]), 0, 0, 0.004);
  new Row(sky, k.set.get('mark_1').solid!, k.paint.of('#5a6896', 0.3), k.paint.of('#ffe2a0', 2.6), at, 0.02, 3.2).show(maskOf(p.line));
  lines(k, sky, p.line, at, k.paint.of('#9db8ff', 0.9));
  return { grip: 0.1, spots: [], view: { at: new Vector3(0, 1.6, 0.05), w: 1.56, h: 1.56, tilt: 0 }, feet: [[0.5, 0.36, 0.98, 0.88]], front: 1.0, mid: 0, show: () => undefined };
}

// ─────────── the bells and the music box
function bells(k: Kit, p: PuzzleOf<'bells'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'bells'));
  const gap = p.n > 5 ? 0.226 : 0.262;
  const all = Array.from({ length: p.n }, (_, i) => {
    const x = (i - (p.n - 1) / 2) * gap;
    const o = put(secret, new Group(), x, 1.755, 0.36, (p.n > 5 ? 1.0 : 1.12) - i * 0.05);
    o.add(mesh(k, 'bell', k.paint.of(HUES[i], 0.03)), mesh(k, 'bell_top'));
    put(secret, mesh(k, `mark_${i}`, k.paint.of(HUES[i], 0.5)), x, 1.82, 0.418, 0.082);
    return { o, x, t: 9 };
  });
  return {
    grip: gap * 0.48,
    spots: all.map((q, i) => ({ id: String(i), at: new Vector3(q.x, 1.585, 0.48) })),
    view: { at: new Vector3(0, 1.62, 0.4), w: 1.56, h: 0.86, tilt: 0 },
    feet: [[-0.8, 0.08, 0.8, 0.64]],
    front: 1.1,
    mid: 0.36,
    show(_s, dt) {
      for (const q of all) {
        q.t += dt;
        q.o.rotation.x = 0.5 * Math.exp(-2.1 * q.t) * Math.sin(q.t * 11);
      }
    },
    touch(part) {
      const i = Number(part);
      if (!all[i]) return;
      all[i].t = 0;
      k.play('ding', { rate: pitch(i), gain: 0.75 });
    },
  };
}
const BEAT = 0.62;
function musicBox(k: Kit, p: PuzzleOf<'bells'>, root: Group, secret: Group): Made {
  root.add(mesh(k, 'music'));
  const pair = put(root, mesh(k, 'dancers'), 0, 0.965, 0.62);
  const crank = put(root, mesh(k, 'crank'), 0.375, 0.86, 0.64);
  const lamps = Array.from({ length: p.n }, (_, i) => {
    const o = put(secret, mesh(k, `mark_${i}`), (i - (p.n - 1) / 2) * 0.108, 0.815, 0.838, 0.072);
    return { o, on: k.paint.of(HUES[i], 3.2), off: k.paint.of(HUES[i], 0.06) };
  });
  let t = -1;
  let rung = -1;
  let spin = 0;
  return {
    grip: 0.13,
    spots: [{ id: 'play', at: new Vector3(0.43, 0.9, 0.68) }],
    view: { at: new Vector3(0.02, 0.98, 0.7), w: 1.06, h: 0.86, tilt: 0.22 },
    feet: [[-0.44, 0.18, 0.44, 1.06]],
    front: 1.5,
    mid: 0.62,
    show(_s, dt) {
      let on = -1;
      if (t >= 0) {
        t += dt;
        const i = Math.floor((t - 0.35) / BEAT);
        if (i >= p.tune.length) t = -1;
        else if (i >= 0) {
          if (i !== rung) {
            rung = i;
            k.play('ding', { rate: pitch(p.tune[i]) * 1.0, gain: 0.55 });
          }
          if (t - 0.35 - i * BEAT < BEAT * 0.78) on = p.tune[i];
        }
      }
      spin = ease(spin, t >= 0 ? 1 : 0, dt, 3);
      pair.rotation.y += dt * 2.4 * spin;
      crank.rotation.x += dt * 5 * spin;
      lamps.forEach((q, i) => {
        q.o.material = i === on ? q.on : q.off;
        q.o.scale.setScalar(i === on ? 0.092 : 0.072);
      });
    },
    touch() {
      t = 0;
      rung = -1;
    },
  };
}

/** Builds one half of a lock. */
export function station(k: Kit, half: Half, p: Puzzle): Station {
  const root = new Group();
  const secret = new Group();
  root.add(secret);
  const made = ((): Made => {
    switch (p.kind) {
      case 'maze':
        return (half.clue ? mazePlan : mazeTable)(k, p, root, secret);
      case 'valves':
        return (half.clue ? gauges : boiler)(k, p, root, secret);
      case 'safe':
        return (half.clue ? library : safe)(k, p, root, secret);
      case 'runes':
        return (half.clue ? lantern : tablet)(k, p, root, secret);
      case 'clock':
        return (half.clue ? clocks : clock)(k, p, root, secret);
      case 'stars':
        return (half.clue ? starChart : starDesk)(k, p, root, secret);
      case 'bells':
        return (half.clue ? musicBox : bells)(k, p, root, secret);
    }
  })();
  root.traverse((o) => {
    if (o instanceof Mesh && o.material === k.wear.solid) o.castShadow = true;
  });
  return { half, root, secret, ...made };
}
