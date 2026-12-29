import { type BufferGeometry, Color, Group, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three';
import type { Playing } from '../audio/sound';
import { clouds } from '../engine/air';
import { Bits } from '../engine/bits';
import { Gauges } from '../engine/gauges';
import { LAMPS, shared } from '../engine/gl';
import { join } from '../engine/join';
import { type ModelSet, models } from '../engine/models';
import type { Sky } from '../engine/sky';
import type { Session } from '../hud';
import { place, type Wardrobe } from '../island/scenery';
import { random } from '../island/map';
import { PAIR } from '../island/walk';
import type { Packet } from '../net/flow';
import { Motion } from '../net/motion';
import type { Person } from '../people/person';
import type { Room, World } from '../world';
import { keepTime } from './best';
import { advice, type Hit, isDone, type Kind, other, type Plan, plan, press, type Rank, rankOf, rest, type Side, type Slot, starsFor, type State } from './rules';
import { isSign, type Sign, signOf, wordsFor } from './signs';
import { HUES, type Kit, Paint, station, type Station } from './stations';
import { type Body, type Box, detour, walk } from './walk';

const PITCH = 0.74;
const FOV = 28;
const CLOSE = 40;
const DOOR = { half: 1.3, z: -2.7 };
const LEVER = { x: 1.68, y: 1.15, z: -2.58 };
/** Seconds the first lever stays down for one who plays alone. */
const LATCH = 6;
/** What a hint costs. */
export const PRICE = 20;
/** How much of the sky's light comes in while the door is shut. */
const DIM = 0.75;
/** Where they fall into each other's arms, outside. */
const OUT = -5.25;
const END = { cut: 2.7, card: 4.6 };
/** Where the stones sit on each half of the door: from the middle line, and from the middle of the heart. */
const SOCKETS = [
  [0.34, 0.4],
  [0.6, 0.3],
  [0.63, 0.05],
  [0.49, -0.18],
  [0.3, -0.38],
  [0.24, 0.08],
] as const;
const CHOICE: Record<number, number[]> = { 3: [0, 2, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] };
/** Where things stand, seen for the right-hand room; the left one is its mirror. */
const AT: Record<Slot, { x: number; z: number }> = {
  n1: { x: 2.55, z: -2.6 },
  n2: { x: 4.1, z: -2.6 },
  n3: { x: 5.65, z: -2.6 },
  w1: { x: 6.6, z: -1.2 },
  w2: { x: 6.6, z: 1.2 },
  t: { x: 3.4, z: 0.55 },
};
const DECOR: Record<Side, Record<string, string[]>> = {
  a: { n: ['d_bench', 'd_shelf'], w: ['d_chest', 'd_armchair'], t: ['d_globe'] },
  b: { n: ['d_shelf', 'd_telescope'], w: ['d_armchair', 'd_telescope'], t: ['d_globe'] },
};
const HALL: Box = { x0: -6.6, z0: -2.6, x1: 6.6, z1: 2.6 };
const WALL: Box[] = [
  { x0: -0.2, z0: -2.6, x1: 0.2, z1: 1.06 },
  { x0: -0.2, z0: 2.0, x1: 0.2, z1: 2.6 },
];
const v = new Vector3();
const w = new Vector3();
const pa = new Vector3();
const pb = new Vector3();
const la = new Vector3();
const lb = new Vector3();
const smooth = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
const ease = (from: number, to: number, dt: number, speed: number) => (dt ? from + (to - from) * (1 - Math.exp(-dt * speed)) : to);
const sideX = (s: Side) => (s === 'a' ? -1 : 1);

type Stand = { x: number; z: number; yaw: number; front: { x: number; z: number }; boxes: Box[] };
function stand(side: Side, slot: Slot, s: { front: number; mid: number; feet: readonly (readonly [number, number, number, number])[] }): Stand {
  const k = sideX(side);
  const yaw = slot[0] === 'w' ? (-k * Math.PI) / 2 : 0;
  const x = AT[slot].x * k;
  const z = AT[slot].z - (slot === 't' ? s.mid : 0);
  const [c, n] = [Math.round(Math.cos(yaw)), Math.round(Math.sin(yaw))];
  const out = (lx: number, lz: number) => ({ x: x + lx * c + lz * n, z: z - lx * n + lz * c });
  const boxes = s.feet.map(([x0, z0, x1, z1]) => {
    const [p, q] = [out(x0, z0), out(x1, z1)];
    return { x0: Math.min(p.x, q.x), z0: Math.min(p.z, q.z), x1: Math.max(p.x, q.x), z1: Math.max(p.z, q.z) };
  });
  return { x, z, yaw, front: out(0, s.front), boxes };
}

export type Word = { id: number; mine: boolean; sign: Sign };
export type Look = { kind: Kind; clue: boolean; parts: string[]; signs: (Sign | null)[]; say: Sign[]; n: number; pick: string | null; next: string | null; done: boolean };
export type EscapeHud = {
  rank: Rank;
  daily: boolean;
  duo: boolean;
  count: number;
  start: number | null;
  extra: number;
  locks: number;
  mask: number;
  /** What the button would do here. */
  near: { kind: Kind; clue: boolean } | 'lever' | null;
  look: Look | null;
  words: Word[];
  hint: { n: number; kind: Kind } | null;
  /** All stones are in the door. */
  ready: boolean;
  /** Alone: seconds left to reach the other lever. */
  rush: number | null;
  story: boolean;
  opened: boolean;
  done: { time: number; stars: number; hints: number; best: number; record: boolean } | null;
};
type Goal = { i: number | Side; t: number };
/** A place on the screen, in pixels, for what lies over the picture. */
export type Pin = { x: number; y: number; r: number };

/** The old tower: two rooms, one door, and no way out alone. */
export class EscapeRoom implements Room {
  readonly camera = new PerspectiveCamera(FOV, 1, 0.05, 900);
  readonly exposure = 1;
  /** Where the parts of the machine in front of me are on the screen, and my partner's head. */
  readonly pins = new Map<string, Pin>();
  readonly head: Pin = { x: 0, y: 0, r: 0 };
  private readonly plan: Plan;
  private readonly rank: Rank;
  private readonly daily: boolean;
  private duo: boolean;
  private readonly who: Side;
  private readonly states: State[];
  private mask = 0;
  private readonly bits = new Bits();
  private readonly gauges = new Gauges();
  private readonly paint: Paint;
  private readonly stations: Station[] = [];
  private readonly stands: Stand[] = [];
  /** Things in the middle of a room that would stand in the way of a close look. */
  private readonly middle: Record<Side, Group>;
  private readonly boxes: Box[] = [];
  private readonly me: Person;
  private readonly you: Person | null;
  private body: Body;
  private mate: Body | null = null;
  private motion = new Motion(3);
  private busy: Record<Side, number> = { a: 0, b: 0 };
  private mateDoes = 0;
  private pressed = 0;
  private sentAt = 0;
  private saidAt = 0;
  private eye: number | null = null;
  private lastEye = 0;
  private zoom = 0;
  private tilted = false;
  private pick: string | null = null;
  private solvedFor = 0;
  private goal: Goal | null = null;
  private near: number | Side | null = null;
  private hints = 0;
  private hint: { n: number; lock: number; until: number } | null = null;
  private words: (Word & { t: number })[] = [];
  private spoken = 0;
  private pull: Record<Side, number> = { a: 0, b: 0 };
  private latch: Record<Side, number> = { a: -99, b: -99 };
  private both = 0;
  private arms: Record<Side, { o: Mesh; k: number }>;
  private leaves: { o: Group; gems: Mesh[]; s: number }[] = [];
  private flying: { o: Mesh; from: Vector3; to: Vector3; t: number; lock: number; leaf: number }[] = [];
  private gate: Mesh | null = null;
  private gears: { o: Mesh; v: number }[] = [];
  private balcony: Group;
  private dark: Group;
  private beacon: Mesh[] = [];
  private openAt: number | null = null;
  private endT = 0;
  private cut = false;
  private done: EscapeHud['done'] = null;
  private count = 4;
  private aspect = 1;
  private cam = { x: 0, near: 1.1 };
  private said = '';
  private time = 0;
  private sun = 0;
  private loops: Playing[] = [];
  private readonly before: { moss: number; flash: [number, number, number] };
  private bot: { slow: number; t: number } | null = null;

  static async load(world: World, s: Session): Promise<EscapeRoom> {
    const scene = new Scene();
    // The sun stands behind the great door.
    const sky = world.engine.sky(scene, -Math.PI / 2 + 0.2);
    const [set] = await Promise.all([models('escape', world.engine.quality.detail), sky.set('golden', true)]);
    return new EscapeRoom(world, s, scene, sky, set, world.island!.land.wear);
  }

  private constructor(
    private readonly world: World,
    private readonly session: Session,
    readonly scene: Scene,
    readonly sky: Sky,
    private readonly set: ModelSet,
    private readonly wear: Wardrobe,
  ) {
    const { link, looks, sound } = world;
    this.duo = session.duo && !!looks.you;
    this.who = !this.duo || link.leads ? 'a' : 'b';
    this.rank = rankOf(session.opts.rank).id;
    this.daily = !!session.opts.daily;
    this.plan = plan(session.seed, this.rank, this.duo);
    this.states = this.plan.locks.map(rest);
    this.before = { moss: shared.uMoss.value, flash: [...world.engine.post.flash] };
    this.paint = new Paint(world.engine.surfaces);

    const kit: Kit = { set, wear, paint: this.paint, play: (n, o) => sound.play(n, o) };
    this.middle = { a: new Group(), b: new Group() };
    scene.add(this.middle.a, this.middle.b);
    for (const h of this.plan.halves) {
      const s = station(kit, h, this.plan.locks[h.lock]);
      const at = stand(h.side, h.slot, s);
      s.root.position.set(at.x, 0, at.z);
      s.root.rotation.y = at.yaw;
      (h.slot === 't' ? this.middle[h.side] : scene).add(s.root);
      // My partner's half stays a secret: they must tell me.
      s.secret.visible = !this.duo || h.side === this.who;
      this.stations.push(s);
      this.stands.push(at);
      this.boxes.push(...at.boxes);
    }
    const arm = (s: Side) => {
      const o = new Mesh(set.get('lever_arm').solid!, wear.solid);
      o.position.set(LEVER.x * sideX(s), LEVER.y, LEVER.z + 0.13);
      o.castShadow = true;
      scene.add(o);
      return { o, k: 0 };
    };
    this.arms = { a: arm('a'), b: arm('b') };
    this.build();
    this.balcony = place(scene, set.get('balcony'), wear);
    const rnd = random(5);
    const puffs = Array.from({ length: 26 }, (): [number, number, number, number] => {
      const a = -Math.PI / 2 + (rnd() - 0.5) * 2.4;
      const d = 26 + rnd() * 90;
      return [Math.cos(a) * d, -9 - rnd() * 12 - d * 0.05, Math.sin(a) * d, 7 + rnd() * 13];
    });
    this.balcony.add(clouds(puffs, rnd));
    this.balcony.visible = false;
    // Below and around the rooms it is dark until the door opens.
    const black = new MeshBasicMaterial({ color: new Color(0.011, 0.008, 0.013) });
    this.dark = new Group();
    const under = new Mesh(new PlaneGeometry(160, 160), black);
    under.rotation.x = -Math.PI / 2;
    under.position.y = -0.24;
    // Seen from inside only: the side where the wall is missing.
    const front = new Mesh(new PlaneGeometry(160, 60), black);
    front.rotation.y = Math.PI;
    front.position.set(0, 20, 2.86);
    this.dark.add(under, front);
    scene.add(this.dark, this.bits, this.gauges);
    scene.environmentIntensity = DIM;

    if (this.duo) this.boxes.push({ x0: -0.2, z0: 1.06, x1: 0.2, z1: 2.0 });
    this.boxes.push(...WALL);
    const start = (s: Side): Body => ({ x: 1.35 * sideX(s), z: 1.75, yaw: Math.PI + 0.5 * sideX(s), speed: 0 });
    this.body = start(this.who);
    if (this.duo) this.mate = start(other(this.who));
    this.me = world.person(looks.me, 0);
    this.you = this.duo ? world.person(looks.you!, 1) : null;
    const steps = (p: Person, k: number) => (_s: unknown, f: number) => sound.play(p.root.position.z < -2.8 || p.root.position.x > 0 ? 'stone' : 'wood', { gain: k * (0.08 + 0.12 * f) });
    for (const p of [this.me, this.you]) {
      if (!p) continue;
      p.onStep = steps(p, p === this.me ? 1 : 0.5);
      scene.add(p.root);
    }

    sound.prepare(
      [
        'tap',
        'tick',
        'slide',
        'lever',
        'lock',
        'solved',
        'clock',
        'bird2',
        'giggle',
        'steam',
        'stone',
        'wood',
        'star',
        'sparkle',
        'ding',
        'no',
        'drop',
        'pop',
        'go',
        'gong',
        'applause',
        'hug',
        'heart',
        'coin',
      ],
      ['wind'],
    );
    sound.score('tower');
    this.loops = [sound.loop('wind', { gain: 0.035 })];
    this.look(0);
  }

  // ─────────── building
  private build() {
    const { set, wear, scene, rank } = this;
    place(scene, set.get('room_a'), wear);
    place(scene, set.get('room_b'), wear);
    const parts: { g: BufferGeometry; m: Matrix4 }[] = [{ g: set.get('middle').solid!, m: new Matrix4() }];
    for (const s of ['a', 'b'] as const) {
      parts.push({ g: set.get('lever').solid!, m: new Matrix4().makeTranslation(LEVER.x * sideX(s), LEVER.y, LEVER.z) });
      // Empty places get something to look at.
      const taken = this.plan.halves.filter((h) => h.side === s).map((h) => h.slot);
      const used = new Set<string>();
      for (const slot of Object.keys(AT) as Slot[]) {
        if (taken.includes(slot)) continue;
        const name = DECOR[s][slot[0]].find((n) => !used.has(n));
        if (!name) continue;
        used.add(name);
        const g = set.get(name).solid!;
        const b = g.boundingBox!;
        const at = stand(s, slot, { front: 0, mid: (b.min.z + b.max.z) / 2, feet: [[b.min.x, b.min.z, b.max.x, b.max.z]] });
        this.boxes.push(...at.boxes);
        const m = new Matrix4().makeRotationY(at.yaw).setPosition(at.x, 0, at.z);
        if (slot !== 't') parts.push({ g, m });
        else {
          const o = new Mesh(g, wear.solid);
          o.applyMatrix4(m);
          o.castShadow = o.receiveShadow = true;
          this.middle[s].add(o);
        }
      }
    }
    const still = new Mesh(join(parts), wear.solid);
    still.castShadow = still.receiveShadow = true;
    scene.add(still);
    const one = (name: string, x: number, y: number, z: number, scale = 1) => {
      const o = new Mesh(set.get(name).solid!, wear.solid);
      o.position.set(x, y, z);
      o.scale.setScalar(scale);
      o.castShadow = o.receiveShadow = true;
      scene.add(o);
      return o;
    };
    if (this.duo) this.gate = one('gate', 0, 0, 0);

    // The great door, and its stones.
    const locks = rankOf(rank).locks;
    const idle = this.paint.of('#40282c');
    for (const s of [1, -1]) {
      const o = new Group();
      o.position.set(-DOOR.half * s, 0, DOOR.z);
      o.scale.x = s;
      const wood = new Mesh(set.get('leaf').solid!, wear.solid);
      wood.castShadow = wood.receiveShadow = true;
      o.add(wood);
      const gems = CHOICE[locks].map((c) => {
        const seat = new Mesh(set.get('socket').solid!, wear.solid);
        seat.position.set(DOOR.half - SOCKETS[c][0], 1.62 + SOCKETS[c][1], 0.074);
        seat.scale.setScalar(1.25);
        const gem = new Mesh(set.get('gem').solid!, idle);
        gem.position.copy(seat.position);
        gem.position.z += 0.006;
        gem.scale.setScalar(0.052);
        o.add(seat, gem);
        return gem;
      });
      this.leaves.push({ o, gems, s });
      scene.add(o);
    }
    for (const s of [-1, 1]) {
      const o = new Mesh(set.get('orb').solid!, this.paint.of('#7a1c1c', 0.6));
      o.position.set(LEVER.x * s, LEVER.y + 0.38, LEVER.z + 0.02);
      o.scale.setScalar(0.034);
      this.beacon.push(o);
      scene.add(o);
    }
    // Wheels that turn by themselves over the workshop, small planets over the observatory.
    this.gears = [
      { o: one('gear_l', -5.68, 3.18, -2.5), v: 0.17 },
      { o: one('gear_m', -4.9, 2.93, -2.5), v: (-0.17 * 26) / 17 },
      { o: one('gear_s', -4.68, 3.39, -2.5), v: (0.17 * 26) / 10 },
    ];
    const sky = new Group();
    sky.position.set(4.1, 3.06, -2.0);
    sky.rotation.set(-1.05, 0, 0.22);
    scene.add(sky);
    const orb = (r: number, m = this.paint.of('#ffc65a', 1.6)) => {
      const o = new Mesh(set.get('orb').solid!, m);
      o.scale.setScalar(r);
      return o;
    };
    sky.add(orb(0.07));
    (
      [
        [0.17, '#d9a27a', 0.022, 0.9],
        [0.28, '#5aa2e0', 0.032, 0.55],
        [0.4, '#e08a4a', 0.042, 0.33],
      ] as const
    ).forEach(([r, c, size, speed]) => {
      const ring = new Mesh(set.get('hoop').solid!, wear.solid);
      ring.scale.setScalar(r);
      const ball = orb(size / r, this.paint.of(c, 0.25));
      ball.position.x = 1;
      ring.add(ball);
      sky.add(ring);
      this.gears.push({ o: ring, v: speed });
    });
  }

  resize(aspect: number) {
    this.aspect = aspect;
  }

  // ─────────── the line to my partner
  hear(p: Packet) {
    const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
    if (p.k === 'ep') {
      if (![p.t, p.x, p.z, p.w].every(num)) return;
      this.motion.push({ t: p.t as number, x: p.x as number, y: 0, z: p.z as number, w: p.w as number });
      this.mateDoes = num(p.a) ? p.a : 0;
    } else if (p.k === 'ea') {
      const theirs = other(this.who);
      const m = p.m as unknown;
      if (Array.isArray(m) && m.length === this.states.length)
        m.forEach((s: unknown, i) => {
          if (this.plan.locks[i].machine === theirs && Array.isArray(s) && s.length <= 4 && s.every(num)) this.states[i] = s as State;
        });
      if (num(p.d)) for (let i = 0; i < this.states.length; i++) if (p.d & (1 << i)) this.solve(i, false);
      if (num(p.l)) this.pull[theirs] = p.l ? 1 : 0;
      if (Array.isArray(p.h) && num(p.h[0]) && num(p.h[1]) && p.h[0] > this.hints) this.shine(p.h[0], p.h[1]);
    } else if (p.k === 'et') {
      if (isSign(p.i)) this.say(p.i, false);
    } else if (p.k === 'eo' && num(p.t)) this.open(p.t);
  }
  here(on: boolean) {
    if (on || !this.mate) return;
    const { x, z } = this.mate;
    // Alone now: the gate goes up, and both halves are mine.
    this.duo = false;
    this.mate = null;
    this.motion.clear();
    if (this.you) this.you.root.visible = false;
    for (const s of this.stations) s.secret.visible = true;
    const i = this.boxes.findIndex((b) => b.x0 === -0.2 && b.z0 === 1.06);
    if (i >= 0) this.boxes.splice(i, 1);
    this.bits.burst({ kind: 'star', at: { x, y: 0.9, z }, n: 16, spread: 0.3 });
    this.world.sound.play('slide', { gain: 0.6 });
  }
  private share() {
    this.saidAt = 0;
    if (!this.mate) return;
    this.world.link.send({ k: 'ea', m: this.states, d: this.mask, l: this.pull[this.who], h: [this.hints, this.hint?.lock ?? 0] });
  }
  /** Seconds since we were locked in; before that, below zero. */
  private now() {
    const { startAt } = this.world.match;
    return startAt === null ? -99 : this.world.link.now() - startAt;
  }

  // ─────────── what one does
  /** Says something through the speaking tube. */
  tell(sign: string) {
    if (!isSign(sign)) return;
    this.say(sign, true);
    if (this.mate) this.world.link.send({ k: 'et', i: sign });
  }
  private say(sign: Sign, mine: boolean) {
    this.words.push({ id: ++this.spoken, mine, sign, t: this.time });
    if (this.words.length > 10) this.words.shift();
    this.world.sound.play(mine ? 'pop' : 'ding', { gain: mine ? 0.25 : 0.4, rate: mine ? 1.2 : 1.5 });
  }
  ask() {
    if (this.openAt !== null || this.now() < 0) return;
    const seen = this.eye === null ? null : this.stations[this.eye].half.lock;
    const lock = seen !== null && !(this.mask & (1 << seen)) ? seen : this.states.findIndex((_, i) => !(this.mask & (1 << i)));
    if (lock < 0) return;
    this.shine(this.hints + 1, lock);
    this.share();
  }
  private shine(n: number, lock: number) {
    if (!this.plan.locks[lock]) return;
    this.hints = n;
    this.hint = { n, lock, until: this.time + 22 };
    this.world.sound.play('sparkle', { gain: 0.5 });
  }
  /** Steps up to one of the things. */
  enter(i: number) {
    this.eye = this.lastEye = i;
    this.goal = null;
    this.solvedFor = 0;
    this.tilted = true;
    const { spots } = this.stations[i];
    this.pick = this.world.hud.getState().by === 'touch' || this.plan.locks[this.stations[i].half.lock].kind === 'maze' ? null : (spots[0]?.id ?? null);
    this.world.input.steers = false;
    this.world.input.clear();
    this.world.sound.play('tap', { gain: 0.4 });
  }
  leave() {
    if (this.eye === null) return;
    this.eye = null;
    this.pick = null;
    this.world.input.steers = true;
    this.world.input.clear();
  }
  touch(part: string) {
    if (this.eye === null || this.openAt !== null || this.now() < 0) return;
    const s = this.stations[this.eye];
    const { lock, clue, side } = s.half;
    if (!s.spots.some((x) => x.id === part)) return;
    this.pressed = this.time;
    this.busy[side] = this.time + 0.45;
    if (clue) return void s.touch?.(part, 'step');
    const p = this.plan.locks[lock];
    if (this.mask & (1 << lock)) return;
    const r = press(p, this.states[lock], part);
    this.states[lock] = r.s;
    s.touch?.(part, r.hit);
    this.noise(p.kind, part, r.hit, s);
    if (r.hit === 'done') this.solve(lock, true);
    this.share();
  }
  private noise(kind: Kind, part: string, hit: Hit, s: Station) {
    const { sound } = this.world;
    if (hit === 'done') return;
    if (hit === 'wrong') {
      sound.play(kind === 'maze' ? 'drop' : kind === 'clock' ? 'bird2' : kind === 'safe' ? 'lever' : 'stone', { gain: 0.5, delay: kind === 'clock' ? 0.25 : 0 });
      if (kind === 'clock') sound.play('giggle', { gain: 0.4, delay: 0.7, rate: 1.5 });
      else if (kind !== 'maze') this.bits.burst({ kind: 'dust', at: this.point(s, v).clone(), n: 8, size: 0.09, spread: 0.3, color: [0.6, 0.52, 0.44] });
      return;
    }
    if (kind === 'maze') sound.play('tap', { gain: 0.35, rate: 1.4 });
    else if (kind === 'valves') sound.play(part.endsWith('+') ? 'steam' : 'slide', { gain: 0.22, rate: 1.2 });
    else if (kind === 'safe') sound.play(hit === 'right' ? 'lock' : 'tick', { gain: hit === 'right' ? 0.6 : 0.45 });
    else if (kind === 'clock') sound.play('tick', { gain: 0.4, rate: part[0] === 'h' ? 0.8 : 1.2 });
    else if (kind === 'stars') sound.play('star', { gain: 0.3, rate: 1.1 });
    else if (kind === 'runes') sound.play('stone', { gain: 0.45, rate: 0.8 });
  }
  /** The middle of a thing, in the room. */
  private point(s: Station, out: Vector3) {
    s.root.updateMatrixWorld();
    return out.copy(s.view.at).applyMatrix4(s.root.matrixWorld);
  }
  private solve(lock: number, mine: boolean) {
    if (this.mask & (1 << lock)) return;
    this.mask |= 1 << lock;
    const { sound } = this.world;
    sound.play('solved', { gain: 0.75 });
    sound.play('lock', { gain: 0.4, delay: 0.15 });
    if (this.hint?.lock === lock) this.hint = null;
    const gem = this.paint.of(HUES[lock], 1.1);
    // Each half of the lock gives its stone to its own half of the door.
    this.stations.forEach((s) => {
      if (s.half.lock !== lock) return;
      const leaf = s.half.side === 'a' ? 0 : 1;
      const seat = CHOICE[this.states.length][lock];
      const o = new Mesh(this.set.get('gem').solid!, gem);
      const from = this.point(s, new Vector3());
      from.z += 0.25;
      o.position.copy(from);
      o.scale.setScalar(0.0001);
      this.scene.add(o);
      this.flying.push({ o, from, to: new Vector3(SOCKETS[seat][0] * (leaf ? 1 : -1), 1.62 + SOCKETS[seat][1], DOOR.z + 0.09), t: mine ? 0 : -0.1, lock, leaf });
      this.bits.burst({ kind: 'star', at: from, n: 14, spread: 0.25, size: 0.07 });
    });
    if (!mine) this.world.sound.play('coin', { gain: 0.4, delay: 0.3 });
  }
  private get ready() {
    return this.mask === (1 << this.states.length) - 1;
  }
  private open(at: number) {
    if (this.openAt !== null) return;
    this.openAt = at;
    this.endT = 0;
    this.leave();
    this.mask = (1 << this.states.length) - 1;
    const time = at + this.hints * PRICE;
    const stars = starsFor(this.rank, time);
    const id = this.daily ? `daily-${this.session.seed}` : this.rank;
    this.done = { time, stars, hints: this.hints, ...keepTime(id, time, stars, this.session.duo) };
    const { sound } = this.world;
    sound.play('lock', { gain: 0.9 });
    sound.play('gong', { gain: 0.6, delay: 0.25 });
    sound.play('slide', { gain: 0.8, delay: 0.35, rate: 0.7 });
    sound.play('applause', { gain: 0.5, delay: END.cut + 0.6 });
  }

  // ─────────── every picture
  update(dt: number, time: number) {
    this.time = time;
    const t = this.now();
    this.counting(t);
    const free = t >= 0 && this.openAt === null;
    if (this.bot && free) this.think(dt);
    this.steer(dt, free);
    this.partner(dt);
    this.tug(dt, t, free);
    this.things(dt, time);
    this.finale(dt);
    this.people(dt);
    this.bits.update(dt);
    this.lamps(time);
    this.look(dt);
    this.mark();
    this.report(t);
  }
  /** Three, two, one. */
  private counting(t: number) {
    const c = t >= 0 ? 0 : Math.ceil(-t);
    if (c === this.count) return;
    if (c < 4 && this.count > c && t > -90) this.world.sound.play(c ? 'tick' : 'go', { gain: 0.6 });
    this.count = c;
  }

  private steer(dt: number, free: boolean) {
    const { input } = this.world;
    const { body } = this;
    if (this.eye !== null) {
      const s = this.stations[this.eye];
      const at = this.stands[this.eye];
      body.x = ease(body.x, at.front.x, dt, 7);
      body.z = ease(body.z, at.front.z, dt, 7);
      body.yaw = at.yaw + Math.PI;
      body.speed = 0;
      if (this.mask & (1 << s.half.lock)) this.solvedFor += dt;
      if (input.hit('back') || !free || this.solvedFor > 2.6) return this.leave();
      const way = input.way;
      const l = Math.hypot(way.x, way.y);
      if (l < 0.3) this.tilted = false;
      else if (l > 0.6 && !this.tilted) {
        this.tilted = true;
        this.choose(way.x, way.y);
      }
      if (input.hit('use')) this.touch(this.pick ?? (s.spots.length === 1 ? s.spots[0].id : ''));
      if (input.tap) this.fingertip(input.tap);
      return;
    }
    let way = { x: input.way.x, z: -input.way.y };
    if (input.slow) way = { x: way.x * 0.5, z: way.z * 0.5 };
    if (Math.hypot(way.x, way.z) > 0.12) this.goal = null;
    else if (this.goal) way = this.toward(dt);
    if (!free) way = { x: 0, z: 0 };
    if (!this.cut) walk(body, way, dt, this.hall(), this.boxes);
    this.near = free ? this.nearest() : null;
    if (free && input.hit('use') && typeof this.near === 'number') this.enter(this.near);
    if (free && input.tap) this.towards(input.tap);
  }
  /** Where I can go. */
  private hall(): Box {
    return !this.duo ? HALL : this.who === 'a' ? { ...HALL, x1: 0 } : { ...HALL, x0: 0 };
  }
  private reach(s: Side) {
    return !this.duo || s === this.who;
  }
  private nearest(): number | Side | null {
    const { body } = this;
    if (this.ready) for (const s of ['a', 'b'] as const) if (this.reach(s) && Math.hypot(body.x - LEVER.x * sideX(s), body.z + 1.95) < 0.75) return s;
    let best: number | null = null;
    let least = 0.85;
    this.stands.forEach((q, i) => {
      if (!this.reach(this.stations[i].half.side)) return;
      const d = Math.hypot(body.x - q.front.x, body.z - q.front.z);
      if (d < least) [best, least] = [i, d];
    });
    return best;
  }
  /** Walks by itself to what was touched on the screen. */
  private toward(dt: number) {
    const g = this.goal!;
    g.t += dt;
    const { body } = this;
    const to = typeof g.i === 'number' ? this.stands[g.i].front : { x: LEVER.x * sideX(g.i), z: -2.0 };
    const far = Math.hypot(to.x - body.x, to.z - body.z);
    if (far < 0.16 || g.t > 7) {
      this.goal = null;
      if (typeof g.i === 'number' && far < 0.5) this.enter(g.i);
      return { x: 0, z: 0 };
    }
    const q = detour(body, to, this.hall(), this.boxes);
    const d = Math.max(1e-3, Math.hypot(q.x - body.x, q.z - body.z));
    const k = Math.min(1, 0.35 + far * 1.2) / d;
    return { x: (q.x - body.x) * k, z: (q.z - body.z) * k };
  }
  private towards(tap: { x: number; y: number }) {
    let best: Goal['i'] | null = null;
    let least = 0.3;
    const look = (p: Vector3, i: Goal['i']) => {
      p.project(this.camera);
      const d = Math.hypot((p.x - tap.x) * Math.min(1.6, this.aspect), p.y - tap.y);
      if (d < least) [best, least] = [i, d];
    };
    this.stations.forEach((s, i) => this.reach(s.half.side) && look(this.point(s, v), i));
    if (this.ready) for (const s of ['a', 'b'] as const) if (this.reach(s)) look(v.set(LEVER.x * sideX(s), LEVER.y, LEVER.z), s);
    if (best !== null) this.goal = { i: best, t: 0 };
  }
  /** The next part in a direction, for keys and controllers. */
  private choose(x: number, y: number) {
    const s = this.stations[this.eye!];
    if (s.spots.length < 2) return;
    if (this.plan.locks[s.half.lock].kind === 'maze') return this.touch(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'e' : 'w') : y > 0 ? 'n' : 's');
    const from = this.pick ? this.pins.get(this.pick) : null;
    if (!from) return void (this.pick = s.spots[0].id);
    let best: string | null = null;
    let least = Infinity;
    for (const { id } of s.spots) {
      const p = this.pins.get(id);
      if (!p || id === this.pick) continue;
      const [dx, dy] = [p.x - from.x, from.y - p.y];
      const along = dx * x + dy * y;
      const off = Math.abs(dx * y - dy * x);
      if (along < 4 || off > along * 1.7) continue;
      if (along + off * 2 < least) [best, least] = [id, along + off * 2];
    }
    if (best) {
      this.pick = best;
      this.world.sound.play('tick', { gain: 0.2, rate: 1.5 });
    }
  }
  /** A touch on the machine itself rather than on a button over it. */
  private fingertip(tap: { x: number; y: number }) {
    const { clientWidth: cw, clientHeight: ch } = this.world.setup.canvas;
    const [x, y] = [((tap.x + 1) / 2) * cw, ((1 - tap.y) / 2) * ch];
    let best: string | null = null;
    let least = 1.25;
    for (const [id, p] of this.pins) {
      const d = Math.hypot(p.x - x, p.y - y) / p.r;
      if (d < least) [best, least] = [id, d];
    }
    if (best) this.touch(best);
  }

  private partner(dt: number) {
    const { link } = this.world;
    const { body, mate } = this;
    if (mate && link.here && !this.motion.empty && !this.cut) {
      const m = this.motion.at(link.now() - (link.direct ? 0.1 : 0.36), dt);
      Object.assign(mate, { x: m.x, z: m.z, yaw: m.w, speed: this.motion.speed });
    }
    this.sentAt += dt;
    this.saidAt += dt;
    if (!mate || !link.here) return;
    if (this.saidAt > 1.5) this.share();
    if (this.sentAt > (link.direct ? 0.05 : 0.15) && !this.cut) {
      this.sentAt = 0;
      const f = (n: number) => Math.round(n * 1000) / 1000;
      link.fast({ k: 'ep', t: f(link.now()), x: f(body.x), z: f(body.z), w: f(body.yaw), a: this.eye === null ? 0 : this.time - this.pressed < 0.4 ? 2 : 1 });
    }
  }

  /** The two levers: together, or one after the other for one who is alone. */
  private tug(dt: number, t: number, free: boolean) {
    const { input, link, sound } = this.world;
    const mine = free && this.ready && typeof this.near === 'string' && (input.held('use') || !!this.bot) ? this.near : null;
    if (this.duo) {
      const on = mine === this.who ? 1 : 0;
      if (on !== this.pull[this.who]) {
        this.pull[this.who] = on;
        if (on) sound.play('lever', { gain: 0.7 });
        this.share();
      }
      this.both = this.pull.a && this.pull.b ? this.both + dt : 0;
      if (this.both > 1.2 && link.leads && this.openAt === null) {
        link.send({ k: 'eo', t });
        this.open(t);
      }
    } else {
      if (mine && this.latch[mine] < t) {
        this.latch[mine] = t + LATCH;
        sound.play('lever', { gain: 0.7 });
      }
      for (const s of ['a', 'b'] as const) {
        const down = this.latch[s] > t;
        if (!down && this.pull[s] && this.openAt === null) sound.play('lever', { gain: 0.5, rate: 0.8 });
        this.pull[s] = down ? 1 : 0;
      }
      if (free && this.pull.a && this.pull.b) this.open(t);
      const left = Math.max(this.latch.a, this.latch.b) - t;
      if (free && left > 0 && Math.floor(left * 2) !== Math.floor((left + dt) * 2)) sound.play('tick', { gain: 0.4, rate: 1 + (LATCH - left) * 0.08 });
    }
    for (const s of ['a', 'b'] as const) {
      const a = this.arms[s];
      a.k = ease(a.k, this.pull[s] || this.openAt !== null ? 1 : 0, dt, this.pull[s] ? 11 : 6);
      a.o.rotation.x = 0.3 + 1.95 * a.k;
    }
  }

  private things(dt: number, time: number) {
    const { gauges, bits } = this;
    this.stations.forEach((s) => {
      const { lock } = s.half;
      if (s.secret.visible || this.mask & (1 << lock)) s.show(this.states[lock], dt, time, !!(this.mask & (1 << lock)));
    });
    for (const g of this.gears) g.o.rotation.z += g.v * dt;
    const lamp = this.ready ? this.paint.of('#3dff70', 2.2 + (Math.sin(time * 6) > 0 ? 1.4 : 0)) : this.paint.of('#7a1c1c', 0.6);
    for (const o of this.beacon) o.material = lamp;
    if (this.gate && !this.duo) this.gate.position.y = ease(this.gate.position.y, -1.4, dt, 1.4);

    // Stones on their way to the door.
    for (const f of this.flying) {
      f.t += dt / 1.5;
      const k = smooth(f.t);
      v.lerpVectors(f.from, f.to, k);
      f.o.position.set(v.x, v.y + Math.sin(k * Math.PI) * 0.85, v.z + Math.sin(k * Math.PI) * 0.9);
      f.o.scale.setScalar(0.052 + 0.1 * Math.sin(Math.min(1, Math.max(0.001, f.t * 1.05)) * Math.PI));
      f.o.rotation.set(0, f.t * 9 * (1 - k), f.t * 5 * (1 - k));
      if (f.t > 0 && f.t < 1 && Math.random() < dt * 40) bits.burst({ kind: 'spark', at: f.o.position, n: 1, speed: 0.4, up: 0.1, size: 0.02 });
      if (f.t < 1) continue;
      const { gems } = this.leaves[f.leaf];
      gems[f.lock].material = f.o.material;
      f.o.removeFromParent();
      bits.burst({ kind: 'star', at: f.to, n: 8, spread: 0.05, size: 0.05 });
      bits.burst({ kind: 'ring', at: { x: f.to.x, y: f.to.y, z: f.to.z + 0.05 }, n: 1, size: 0.4 });
      this.world.sound.play('ding', { gain: 0.5, rate: 0.9 + this.gemsIn() * 0.11 });
    }
    if (this.flying.length) this.flying = this.flying.filter((f) => f.t < 1);

    gauges.begin();
    if (this.openAt === null && this.eye === null) {
      const h = this.hint && this.hint.until > time ? this.hint : null;
      this.stations.forEach((s, i) => {
        const at = this.stands[i];
        const on = this.reach(s.half.side);
        const top = Math.min(2.5, s.view.at.y + s.view.h * 0.5 * Math.cos(s.view.tilt) + 0.3);
        const [x, z] = [at.x + Math.sin(at.yaw) * (s.mid + 0.2), at.z + Math.cos(at.yaw) * (s.mid + 0.2)];
        if (h?.lock === s.half.lock && on) gauges.sign('point', x, top + 0.1, z, 1, 0.62);
        else if (this.near === i) gauges.sign('point', x, top, z, 1, 0.34);
        else if (this.mask & (1 << s.half.lock)) gauges.sign('ready', x, top, z, 1, 0.3, 0.85);
      });
      if (this.ready) for (const s of ['a', 'b'] as const) if (this.reach(s) && !this.pull[s]) gauges.sign('point', LEVER.x * sideX(s), LEVER.y + 0.8, LEVER.z + 0.2, 1, 0.55);
    }
    gauges.end();
  }
  private gemsIn() {
    const m = this.paint.of('#40282c');
    return this.leaves[0].gems.filter((g) => g.material !== m).length;
  }

  /** The door opens on the evening sky. */
  private finale(dt: number) {
    if (this.openAt === null) return;
    const T = (this.endT += dt);
    const { post } = this.world.engine;
    const k = smooth((T - 0.45) / 2.4);
    for (const l of this.leaves) l.o.rotation.y = l.s * 2.05 * k;
    if (T > 0.3) {
      this.balcony.visible = true;
      this.sun = smooth((T - 0.5) / 2);
      this.scene.environmentIntensity = DIM + (1.5 - DIM) * this.sun;
    }
    if (!this.cut) {
      post.flash = [1.0, 0.82, 0.55];
      post.fade = smooth((T - END.cut + 0.7) / 0.6);
      if (T > END.cut) {
        // From one picture to the next while all is light.
        this.cut = true;
        this.dark.visible = false;
        this.me.root.visible = true;
        this.scene.environmentIntensity = 2.0;
        this.world.sound.play('hug', { gain: 0.6, delay: 0.4 });
      }
    } else {
      post.fade = 1 - smooth((T - END.cut) / 0.9);
      if (post.fade === 0) post.flash = this.before.flash;
      if (Math.random() < dt * 1.4) this.bits.burst({ kind: 'heart', at: { x: (Math.random() - 0.5) * 0.5, y: 1.5, z: OUT }, n: 1, spread: 0.3 });
      if (T - dt < END.cut + 0.7 && T >= END.cut + 0.7) for (const x of [-1.6, 0, 1.6]) this.bits.burst({ kind: 'confetti', at: { x, y: 2.4, z: OUT + 0.2 }, n: 30, spread: 0.6 });
    }
  }

  private people(dt: number) {
    const { me, you, mate, body } = this;
    if (this.cut) {
      // Out at last: in each other's arms.
      const T = this.endT - END.cut;
      const pair = mate && you;
      const move = pair ? (T < 5.5 ? 'hug' : 'slow') : T < 3.5 ? 'cheer' : 'wave';
      const gap = pair ? PAIR[T < 5.5 ? 'hug' : 'slow'].gap / 2 : 0;
      const a = pair ? 0.15 + Math.max(0, T - 5.5) * 0.16 : 0;
      const { leads } = this.world.link;
      const put = (p: Person, s: number, over: boolean) => {
        p.root.position.set(Math.cos(a) * gap * s, 0, OUT + Math.sin(a) * gap * s);
        p.root.rotation.y = pair ? Math.atan2(-Math.cos(a) * s, -Math.sin(a) * s) : 0.35;
        p.act(move, { over, beat: 0.62 });
        p.update(dt, { speed: 0, look: null, hold: null });
      };
      put(me, leads ? -1 : 1, leads);
      if (pair) put(you, leads ? 1 : -1, !leads);
      return;
    }
    const pose = (p: Person, s: Side, b: Body, does: number, l: Vector3 | null) => {
      p.root.position.set(b.x, 0, b.z);
      p.root.rotation.y = b.yaw;
      const tugs = this.pull[s] && Math.hypot(b.x - LEVER.x * sideX(s), b.z + 1.95) < 0.95;
      if (tugs) p.root.rotation.y = Math.PI;
      p.act(this.openAt !== null ? 'cheer' : does === 2 ? 'press' : does === 1 ? 'think' : null);
      if (tugs) this.arms[s].o.localToWorld(w.set(0, 0.42, 0));
      p.update(dt, { speed: b.speed, look: l, hold: tugs ? { side: 'R', at: w } : null });
    };
    pose(me, this.duo ? this.who : body.x < 0 ? 'a' : 'b', body, this.eye === null ? 0 : this.time - this.pressed < 0.4 ? 2 : 1, null);
    if (you && mate) pose(you, other(this.who), mate, this.mateDoes, null);
  }

  /** Warm lamps in the workshop, blue evening in the observatory; my partner's room lies in the half-dark. */
  private lamps(time: number) {
    const flick = 0.93 + 0.05 * Math.sin(time * 9.1) + 0.04 * Math.sin(time * 15.7);
    const set = (i: number, x: number, y: number, z: number, reach: number, c: readonly [number, number, number], p: number) => {
      shared.uLampPos.value[i].set(x, y, z, reach);
      shared.uLampColor.value[i].set(c[0] * p, c[1] * p, c[2] * p);
    };
    const warm = [1, 0.62, 0.3] as const;
    const moon = [0.62, 0.74, 1] as const;
    const off = 1 - this.sun * 0.7;
    const k = (s: Side) => (this.reach(s) ? 1 : 0.42) * off;
    set(0, -4.1, 2.35, -1.9, 4.2, warm, 4.2 * flick * k('a'));
    set(1, -3.4, 2.9, 0.9, 6.2, [1, 0.74, 0.48], 12 * k('a'));
    set(2, 4.1, 2.35, -1.9, 4.2, [1, 0.74, 0.46], 3.9 * flick * k('b'));
    set(3, 3.4, 2.9, 0.9, 6.2, moon, 17 * k('b'));
    set(4, 0, 2.7, -1.75, 3.2, warm, (2.2 + (this.ready ? 1.8 : 0)) * off);
    // Whoever I am, I can be seen.
    set(5, this.body.x, 2.5, this.body.z + 0.9, 2.9, this.body.x < 0 ? [1, 0.8, 0.58] : [0.86, 0.9, 1], 3.4 * off * (1 - 0.85 * smooth(this.zoom)));
    // A light of its own for what I look at.
    const z = smooth(this.zoom);
    if (z > 0.01) {
      const s = this.stations[this.lastEye];
      const yaw = this.stands[this.lastEye].yaw;
      this.point(s, v);
      const t = s.view.tilt;
      const d = 1.15;
      set(6, v.x + Math.sin(yaw) * Math.cos(t) * d, v.y + Math.sin(t) * d + 0.45, v.z + Math.cos(yaw) * Math.cos(t) * d, 2.6, [1, 0.88, 0.72], 1.4 * z * off);
    } else set(6, 0, -999, 0, 1, warm, 0);
    set(7, 0, -999, 0, 1, warm, 0);
    for (let i = 8; i < LAMPS; i++) set(i, 0, -999, 0, 1, warm, 0);
    shared.uWet.value = shared.uSnow.value = shared.uMoss.value = 0;
    const feet = shared.uFeet.value;
    feet[0].set(0, -999, 0, 0.5);
    feet[1].set(0, -999, 0, 0.5);
  }

  private look(dt: number) {
    const { camera, cam, aspect, body } = this;
    const { still } = this.world.setup;
    const tall = aspect < 1.05;
    if (this.cut) {
      // From the doorway out onto the balcony, towards the low sun; the walls stay behind the picture.
      const T = this.endT - END.cut;
      const far = tall ? 4.3 : 2.62;
      const a = still ? 0.24 : tall ? 0.22 - 0.16 * smooth(T / 7) : 0.3 - 0.16 * smooth(T / 7);
      // On a wide screen the result lies on the right.
      const aside = tall ? 0 : Math.min(1.05, 0.5 * aspect);
      camera.fov = tall ? 38 : 46;
      camera.position.set(Math.sin(a) * far + aside * 0.3, 1.45, OUT + Math.cos(a) * far);
      camera.lookAt(aside, tall ? 0.72 : 1.0, OUT);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return;
    }
    // All of it from above, like a doll's house.
    const tan = Math.tan(((FOV / 2) * Math.PI) / 180);
    const wide = tall ? 4.5 : this.duo ? 10.6 : 13.2;
    const high = tall ? 7.6 : 6.5;
    const span = Math.max(high / 2 / tan, wide / 2 / (tan * aspect));
    const side = sideX(this.who);
    const room = Math.max(0, 6.9 - span * tan * aspect);
    const goal = tall ? Math.max(-room, Math.min(room, body.x * 1.02)) : this.duo ? side * 1.55 + body.x * 0.12 : body.x * 0.1;
    cam.x = ease(cam.x, goal, dt, 3);
    cam.near = ease(cam.near, this.count > 0 && !still ? 1.12 : 1, dt, 1.6);
    const far = span * cam.near;
    la.set(cam.x, tall ? 1.05 : 1.22, tall ? -0.5 : -0.75);
    pa.set(la.x, la.y + Math.sin(PITCH) * far, la.z + Math.cos(PITCH) * far);
    let fov = FOV;

    // Close to one thing.
    this.zoom = dt ? Math.max(0, Math.min(1, this.zoom + (this.eye === null ? -dt : dt) / (still ? 0.01 : 0.7))) : 0;
    const k = smooth(this.zoom);
    if (k > 0) {
      const s = this.stations[this.lastEye];
      const { yaw } = this.stands[this.lastEye];
      const { w: vw, h: vh, tilt } = s.view;
      const tc = Math.tan(((CLOSE / 2) * Math.PI) / 180);
      const d = Math.max((vh * (tall ? 1.1 : 1.36)) / 2 / tc, (vw * (tall ? 1.05 : 1.3)) / 2 / (tc * aspect));
      this.point(s, lb);
      pb.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt))
        .multiplyScalar(d)
        .add(lb);
      pa.lerp(pb, k);
      la.lerp(lb, k);
      fov += (CLOSE - FOV) * k;
    } else if (this.openAt !== null && !still) {
      // Towards the light.
      const q = smooth(this.endT / END.cut);
      pa.lerp(pb.set(0, 1.7, 2.6), q);
      la.lerp(lb.set(0, 1.6, -4), q);
      fov += 16 * q;
    }
    camera.position.copy(pa);
    camera.fov = fov;
    camera.lookAt(la);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // Whatever would stand between me and it.
    const slot = this.stations[this.lastEye]?.half.slot;
    for (const s of ['a', 'b'] as const) this.middle[s].visible = k < 0.3 || slot === 't' || this.stations[this.lastEye].half.side !== s;
    this.me.root.visible = k < 0.5;
  }

  /** Where buttons must lie over the picture. */
  private mark() {
    const { camera, pins } = this;
    const { clientWidth: cw, clientHeight: ch } = this.world.setup.canvas;
    pins.clear();
    if (this.eye !== null && this.zoom > 0.75) {
      const s = this.stations[this.eye];
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      for (const q of s.spots) {
        v.copy(q.at).applyMatrix4(s.root.matrixWorld);
        const d = v.distanceTo(camera.position);
        v.project(camera);
        pins.set(q.id, { x: ((v.x + 1) / 2) * cw, y: ((1 - v.y) / 2) * ch, r: (s.grip / (d * tan)) * (ch / 2) });
      }
    }
    const { mate, head } = this;
    head.r = 0;
    if (mate && !this.cut && this.zoom < 0.4) {
      v.set(mate.x, 2.0, mate.z).project(camera);
      Object.assign(head, { x: ((v.x + 1) / 2) * cw, y: ((1 - v.y) / 2) * ch, r: 1 });
    }
  }

  /** Buttons and texts change only when something did. */
  private report(t: number) {
    const { hud, match } = this.world;
    const about = (i: number) => ({ kind: this.plan.locks[this.stations[i].half.lock].kind, clue: this.stations[i].half.clue });
    const { eye, near } = this;
    this.words = this.words.filter((x) => this.time - x.t < 14);
    const h = this.hint && this.hint.until > this.time ? this.hint : null;
    let look: Look | null = null;
    if (eye !== null) {
      const { lock, clue } = this.stations[eye].half;
      const p = this.plan.locks[lock];
      const done = !!(this.mask & (1 << lock));
      const parts = this.stations[eye].spots.map((x) => x.id);
      const next = h?.lock === lock && !clue && !done ? advice(p, this.states[lock]) : null;
      look = { ...about(eye), parts, signs: parts.map((x) => signOf(p, x)), say: this.duo ? wordsFor(p, clue) : [], n: p.kind === 'stars' ? p.n : 0, pick: this.pick, next, done };
    }
    const left = this.duo || this.openAt !== null ? 0 : Math.max(this.latch.a, this.latch.b) - t;
    const now: EscapeHud = {
      rank: this.rank,
      daily: this.daily,
      duo: this.duo,
      count: Math.min(this.count, 4),
      start: this.openAt === null ? match.startAt : null,
      extra: this.hints * PRICE,
      locks: this.states.length,
      mask: this.mask,
      near: near === null || eye !== null ? null : typeof near === 'string' ? 'lever' : about(near),
      look,
      words: this.words.map(({ id, mine, sign }) => ({ id, mine, sign })),
      hint: h ? { n: h.n, kind: this.plan.locks[h.lock].kind } : null,
      ready: this.ready && this.openAt === null,
      rush: left > 0 ? Math.ceil(left) : null,
      story: t > -50 && t < 9 && eye === null,
      opened: this.openAt !== null,
      done: this.endT > END.card ? this.done : null,
    };
    const key = JSON.stringify(now);
    if (key === this.said) return;
    this.said = key;
    hud.setState({ game: now });
  }

  /** Lets a simulated player take my part: only for trying things out. */
  drive(slow = 0.5) {
    this.bot = { slow, t: 0 };
  }
  private think(dt: number) {
    const b = this.bot!;
    b.t += dt;
    if (this.eye !== null) {
      const { lock } = this.stations[this.eye].half;
      if (this.mask & (1 << lock)) return b.t > b.slow * 3 ? this.leave() : undefined;
      if (b.t < b.slow || this.zoom < 1) return;
      b.t = 0;
      this.touch(advice(this.plan.locks[lock], this.states[lock]) ?? '');
      return;
    }
    if (this.goal) return;
    const i = this.stations.findIndex((s) => !s.half.clue && this.reach(s.half.side) && !(this.mask & (1 << s.half.lock)));
    if (i >= 0) this.goal = { i, t: 0 };
    else if (this.ready) {
      const s = this.duo ? this.who : this.pull.a ? 'b' : this.pull.b ? 'a' : this.body.x < 0 ? 'a' : 'b';
      if (this.near !== s) this.goal = { i: s, t: 0 };
    }
    b.t = 0;
  }
  /** For tests: what is open, and what each lock looks like. */
  get peek() {
    return {
      mask: this.mask,
      states: this.states,
      open: this.openAt,
      done: this.plan.locks.map((p, i) => isDone(p, this.states[i])),
      who: this.who,
      body: this.body,
      mate: this.mate,
      eye: this.eye,
      near: this.near,
      halves: this.plan.halves,
    };
  }

  dispose() {
    const { post } = this.world.engine;
    for (const x of this.loops) x.stop();
    shared.uMoss.value = this.before.moss;
    shared.uWet.value = 0;
    post.flash = this.before.flash;
    this.world.input.steers = true;
    this.me.dispose();
    this.you?.dispose();
    this.bits.dispose();
    this.gauges.dispose();
    this.sky.dispose();
    this.paint.dispose();
    this.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      const mat = m.material as unknown as { type?: string; dispose?: () => void } | undefined;
      // Shared materials belong to the island; only what was made here goes.
      if (mat?.type === 'MeshBasicMaterial' || mat?.type === 'ShaderMaterial') mat.dispose?.();
    });
  }
}

/** Opens the tower and says when both are ready. */
export async function openEscape(world: World, s: Session) {
  const room = await EscapeRoom.load(world, s);
  world.enter(room, 'escape');
  await world.engine.warm(room);
  world.match.ready(3);
}
