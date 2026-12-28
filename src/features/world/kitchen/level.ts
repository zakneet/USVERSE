import { type BufferGeometry, Group, InstancedMesh, type Material, Matrix4, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { Playing } from '../audio/sound';
import type { SoundName } from '../audio/synth';
import { Flame, Plume } from '../engine/air';
import { Bits } from '../engine/bits';
import { Gauges } from '../engine/gauges';
import { LAMPS, shared } from '../engine/gl';
import { join } from '../engine/join';
import { type ModelSet, models } from '../engine/models';
import type { Sky } from '../engine/sky';
import type { Session } from '../hud';
import { place, type Wardrobe } from '../island/scenery';
import { angleDelta, random } from '../island/map';
import type { Packet } from '../net/flow';
import { Motion } from '../net/motion';
import type { Person } from '../people/person';
import { MOCHI, type Pet } from '../people/pet';
import type { Room, World } from '../world';
import { keepBest } from './best';
import { Bot } from './bot';
import { catAt } from './cat';
import {
  BAKE,
  BELT,
  CELL,
  type ChaosKind,
  COAL,
  COLS,
  type Cooked,
  cookedAt,
  CUDDLE,
  type Item,
  job,
  type Kitchen,
  type News,
  type Order,
  ready,
  RECIPES,
  ROWS,
  type Spot,
  useOf,
  type Use,
  type Who,
  workAt,
} from './rules';
import { type Shift, shiftOf, starsFor } from './shifts';
import { aim, type Cook, DASH, near, reach, solidOf, startFor, step } from './steps';
import { Table } from './table';

const TOP = 0.86;
const W = (COLS * CELL) / 2;
const D = (ROWS * CELL) / 2;
const PITCH = 0.9;
const FOV = 27;
const v = new Vector3();
const l = new Vector3();
const r = new Vector3();
const cv = new Vector3();

export type Job = 'chop' | 'roll' | 'douse' | 'throw' | 'dash' | null;
/** What the buttons and tickets over the picture need. */
export type KitchenHud = {
  shift: string;
  /** Whole seconds left; null in an evening without end. */
  left: number | null;
  /** Shared time at which the evening began, for the tickets. */
  start: number | null;
  count: number;
  score: number;
  streak: number;
  served: number;
  late: number;
  orders: Order[];
  use: Use;
  job: Job;
  chaos: ChaosKind | null;
  flash: { id: number; points: number } | null;
  done: { stars: number; score: number; served: number; late: number; best: number; record: boolean } | null;
  /** What to do next, said only in the first evening. */
  hint: Hint | null;
};
export type Hint = 'dough' | 'put' | 'roll' | 'fill' | 'bake' | 'wait' | 'out' | 'serve';

const MODEL: Record<string, string> = { ball: 'dough', sauce: 'sauce', cheese: 'cheese', mushroom: 'mushroom', pepper: 'pepper', basil: 'basil', olive: 'olive', shrimp: 'shrimp' };
const YAW = { south: 0, east: Math.PI / 2, west: -Math.PI / 2, north: Math.PI };

/** Something to eat (or to put out fires with), drawn as it is right now. */
class Food extends Group {
  private look = '';
  private pop = 1;
  constructor(
    private readonly set: ModelSet,
    private readonly skin: Material,
  ) {
    super();
  }
  show(it: Item | null, cooked: Cooked = it?.cooked ?? 'raw', board = true) {
    const look = it ? `${it.kind}${it.cut ? '_cut' : ''} ${it.kind === 'pizza' ? `${cooked} ${it.on!.join()} ${board}` : ''}` : '';
    if (look === this.look) return;
    const had = this.look;
    this.look = look;
    this.clear();
    if (!it) return;
    const names: string[] = [];
    if (it.kind === 'pizza') {
      if (board) names.push('i_board');
      names.push(cooked === 'done' ? 'p_done' : cooked === 'burnt' ? 'p_burnt' : 'p_raw');
      if (cooked !== 'burnt') for (const x of it.on!) names.push(x === 'cheese' && cooked === 'done' ? 'on_melt' : `on_${x}`);
    } else names.push(`i_${it.kind}${it.cut && it.kind !== 'sauce' ? '_cut' : ''}`);
    for (const n of names) {
      const m = new Mesh(this.set.get(n).solid!, this.skin);
      m.castShadow = m.receiveShadow = true;
      this.add(m);
    }
    this.pop = had ? 0.35 : 0;
  }
  get empty() {
    return !this.look;
  }
  /** A little jump whenever it changes. */
  move(dt: number) {
    if (this.pop >= 1) return;
    this.pop = Math.min(1, this.pop + dt * 5);
    const k = this.pop;
    const s = 1 + Math.sin(k * Math.PI) * 0.22 - (1 - k) * 0.15;
    this.scale.set(1 + (s - 1) * 0.6, s, 1 + (s - 1) * 0.6);
    if (k === 1) this.scale.setScalar(1);
  }
}

type Hearth = { flames: Flame[]; smoke: Plume; on: number };

/** The pizza kitchen: a room with food, fire, and hardly ever enough hands. */
export class KitchenRoom implements Room {
  readonly camera = new PerspectiveCamera(FOV, 1, 2, 300);
  exposure = 1;
  readonly table: Table;
  private readonly bits = new Bits();
  private readonly gauges = new Gauges();
  private readonly who: Who;
  private readonly them: Who;
  private readonly me: Person;
  private readonly you: Person | null;
  private readonly solid: boolean[];
  private body: Cook;
  private other: Cook | null = null;
  private motion = new Motion(3);
  private sentAt = 0;
  private foods: Food[] = [];
  private held: Record<Who, Food>;
  private loose = new Map<number, Food>();
  private boxes: { root: Group; lid: Object3D; t: number }[] = [];
  private pots: Plume[] = [];
  private hearths: Hearth[] = [];
  private foam: Record<Who, Plume>;
  private flour: Plume;
  private slats: { mesh: InstancedMesh; at: Spot[] } | null = null;
  private tools: Record<Who, { pin: Mesh; blade: Mesh }>;
  private loops: Playing[] = [];
  private target: Spot | null = null;
  private pick: number | null = null;
  private count = 4;
  private beat: Record<Who, number> = { a: 0, b: 0 };
  private hold: Record<Who, { t: number; at: Vector3 }> = { a: { t: 0, at: new Vector3() }, b: { t: 0, at: new Vector3() } };
  private tossed: Record<Who, number> = { a: 0, b: 0 };
  private dark = 0;
  private wet = 0;
  private white = 0;
  private shake = 0;
  private aspect = 1;
  private cam = { x: 0, z: 0, far: 1.12 };
  private flash: KitchenHud['flash'] = null;
  private done: KitchenHud['done'] = null;
  private doneAt = 0;
  private flashes = 0;
  private said = '';
  private hint: Hint | null = null;
  private moss = shared.uMoss.value;
  private bot: Bot | null = null;
  private cat: { pet: Pet; food: Food; purr: number; was: string } | null = null;
  private time = 0;

  static async load(world: World, s: Session): Promise<KitchenRoom> {
    const shift = shiftOf(s.opts.shift, s.seed);
    const scene = new Scene();
    const sky = world.engine.sky(scene, 2.0);
    const [set] = await Promise.all([models('kitchen', world.engine.quality.detail), sky.set(shift.mood, true)]);
    return new KitchenRoom(world, s, shift, scene, sky, set, world.island!.land.wear);
  }

  private constructor(
    private readonly world: World,
    private readonly session: Session,
    private readonly shift: Shift,
    readonly scene: Scene,
    readonly sky: Sky,
    private readonly set: ModelSet,
    private readonly wear: Wardrobe,
  ) {
    const { link, looks } = world;
    const duo = session.duo && !!looks.you;
    this.who = !duo || link.leads ? 'a' : 'b';
    this.them = this.who === 'a' ? 'b' : 'a';
    this.table = new Table(shift, session.seed, {
      duo,
      leads: link.leads,
      who: this.who,
      send: (p) => link.send(p),
      close: (w, x, z) => {
        const c = w === this.who ? this.body : this.other;
        return !!c && Math.hypot(c.x - x, c.z - z) < 1.15;
      },
    });
    this.table.onNews = (n, mine) => this.news(n, mine);
    this.solid = solidOf(this.table.k);
    this.body = startFor(this.solid, this.who);
    if (duo) this.other = startFor(this.solid, this.them);

    this.build();
    const food = () => {
      const f = new Food(set, wear.solid);
      scene.add(f);
      return f;
    };
    this.foods = this.table.k.spots.map(food);
    this.held = { a: food(), b: food() };
    const tool = (n: string) => {
      const m = new Mesh(set.get(n).solid!, wear.solid);
      m.castShadow = true;
      m.visible = false;
      scene.add(m);
      return m;
    };
    this.tools = { a: { pin: tool('pin'), blade: tool('blade') }, b: { pin: tool('pin'), blade: tool('blade') } };

    const rnd = random(9);
    const foam = () =>
      new Plume(
        { n: 60, from: new Vector3(), spread: [0.03, 0.03, 0.03], rise: [0, 0, 1], size: [0.06, 0.42, 0.9, 0.25], rate: 2.2, a: [1.5, 1.55, 1.6, 0.85], b: [1.4, 1.45, 1.5, 0], lit: false },
        rnd,
      );
    this.foam = { a: foam(), b: foam() };
    this.flour = new Plume(
      {
        n: 46,
        from: new Vector3(0, 0.9, 0),
        spread: [W * 1.7, 0.9, D * 1.6],
        rise: [0.5, 0.55, 0],
        size: [0.7, 1.9, 1.2, 0.5],
        rate: 0.16,
        a: [0.95, 0.9, 0.84, 0.0],
        b: [0.95, 0.92, 0.88, 0.55],
        lit: true,
      },
      rnd,
    );
    this.flour.amount = this.foam.a.amount = this.foam.b.amount = 0;
    scene.add(this.foam.a, this.foam.b, this.flour, this.bits, this.gauges);

    this.me = world.person(looks.me, 0);
    this.you = duo ? world.person(looks.you!, 1) : null;
    for (const p of [this.me, this.you]) {
      if (!p) continue;
      this.dress(p);
      scene.add(p.root);
    }
    this.me.onStep = (_s, f) => world.sound.play('stone', { gain: 0.07 + 0.1 * f });
    if (this.you) this.you.onStep = (_s, f) => world.sound.play('stone', { gain: 0.05 + 0.07 * f });

    if (shift.chaos.includes('cat')) {
      const pet = world.pet(MOCHI, 2);
      pet.root.visible = false;
      // Seen from up here a real cat would get lost.
      pet.root.scale.setScalar(1.5);
      const snack = new Food(set, wear.solid);
      snack.scale.setScalar(0.5);
      pet.mouth.add(snack);
      pet.onStep = (f) => world.sound.play('stone', { gain: 0.05 * f, rate: 1.7, at: pet.root.position, reach: 9 });
      scene.add(pet.root);
      this.cat = { pet, food: snack, purr: 0, was: '' };
    }

    const { sound } = world;
    sound.prepare(
      ['grab', 'plate', 'drop', 'splat', 'chop', 'dough', 'slide', 'ding', 'coin', 'steam', 'flame', 'swish', 'pop', 'tick', 'go', 'no', 'gong', 'applause', 'sparkle', 'meow', 'heart'],
      ['fire', 'sizzle', 'crowd', 'rain', 'purr'],
    );
    sound.score('kitchen');
    const oven = this.table.k.spots.find((s) => s.kind === 'oven')!;
    this.loops = [
      sound.loop('fire', { gain: 0.16, at: { x: oven.x, y: 1, z: oven.z }, reach: 12 }),
      sound.loop('crowd', { gain: 0.05 }),
      sound.loop('sizzle', { gain: 0.04 }),
      sound.loop('rain', { gain: 0 }),
      sound.loop('purr', { gain: 0 }),
    ];
    this.look(0);
  }

  /** A cook's hat. */
  private dress(p: Person) {
    const hat = new Mesh(this.set.get('hat').solid!, this.wear.solid);
    hat.castShadow = true;
    p.doll.bones.head.add(hat);
  }

  // ─────────── the room
  private facing(s: Spot): number {
    const free = (c: number, q: number) => c >= 0 && q >= 0 && c < COLS && q < ROWS && !this.solid[q * COLS + c];
    if (s.kind === 'pass') return YAW.west;
    if (free(s.col, s.row + 1)) return YAW.south;
    if (free(s.col + 1, s.row)) return YAW.east;
    if (free(s.col - 1, s.row)) return YAW.west;
    return free(s.col, s.row - 1) ? YAW.north : s.row === 0 ? YAW.south : s.col === 0 ? YAW.east : YAW.west;
  }
  private build() {
    const { set, wear, scene } = this;
    const { spots } = this.table.k;
    const parts: { g: BufferGeometry; m: Matrix4 }[] = [];
    const add = (n: string, x = 0, z = 0, yaw = 0) => parts.push({ g: set.get(n).solid!, m: new Matrix4().makeRotationY(yaw).setPosition(x, 0, z) });
    add('room');
    const rnd = random(4);
    let two = 0;
    for (const s of spots) {
      const yaw = this.facing(s);
      if (s.kind === 'oven' || s.kind === 'pass') {
        // Two places, one piece of furniture.
        if (two++ % 2 === 1) continue;
        const o = spots.find((x) => x.kind === s.kind && x !== s)!;
        add(s.kind === 'oven' ? 'oven' : 'pass_', (s.x + o.x) / 2, (s.z + o.z) / 2, yaw);
        two = s.kind === 'oven' ? 1 : 1;
        continue;
      }
      add(s.kind === 'source' ? MODEL[s.gives!] : s.kind === 'stand' ? 'stand' : s.kind === 'bin' ? 'bin' : s.kind, s.x, s.z, yaw);
      if (s.gives === 'sauce') {
        const steam = new Plume(
          { n: 16, from: new Vector3(s.x, 1.16, s.z), spread: [0.2, 0, 0.2], rise: [0.05, 0.75, 0], size: [0.07, 0.3, 1.4, 0.3], rate: 0.45, a: [1, 0.97, 0.94, 0.2], b: [1, 1, 1, 0] },
          rnd,
        );
        this.pots.push(steam);
        scene.add(steam);
      }
    }
    const solid = new Mesh(join(parts), wear.solid);
    solid.castShadow = solid.receiveShadow = true;
    scene.add(solid);
    const leaves = set.get('room').cards;
    if (leaves) {
      const o = new Mesh(leaves, wear.leaf);
      o.castShadow = o.receiveShadow = true;
      o.customDepthMaterial = wear.leafShade;
      scene.add(o);
    }
    place(scene, set.get('outside'), wear);

    // The fire at the back of the oven.
    const [a, b] = spots.filter((s) => s.kind === 'oven');
    const x = (a.x + b.x) / 2;
    for (const [dx, wd, h] of [
      [-0.34, 0.5, 0.42],
      [0.05, 0.62, 0.5],
      [0.38, 0.45, 0.38],
    ])
      scene.add(new Flame(new Vector3(x + dx, 0.93, a.z - 0.2), wd, h, dx * 9));
    for (let i = 0; i < 4; i++) {
      const smoke = new Plume(
        { n: 22, from: new Vector3(), spread: [0.25, 0.05, 0.2], rise: [0.15, 1.9, 0], size: [0.22, 1.05, 1.2, 0.2], rate: 0.5, a: [0.05, 0.045, 0.05, 0.92], b: [0.16, 0.15, 0.16, 0.1], lit: false },
        rnd,
      );
      const flames = [0, 1, 2].map((k) => new Flame(new Vector3(), 0.55 - k * 0.1, 0.95 - k * 0.2, i * 5 + k));
      smoke.amount = 0;
      flames.forEach((f) => (f.amount = 0));
      scene.add(smoke, ...flames);
      this.hearths.push({ flames, smoke, on: -1 });
    }
    const belts = spots.filter((s) => s.kind === 'belt');
    if (belts.length) {
      const mesh = new InstancedMesh(set.get('slat').solid!, wear.solid, belts.length * 6);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.slats = { mesh, at: belts };
    }
  }
  resize(aspect: number) {
    this.aspect = aspect;
  }

  // ─────────── the line to my partner
  hear(p: Packet) {
    if (p.k === 'kp') {
      if ([p.t, p.x, p.z, p.w].every((n) => typeof n === 'number' && Number.isFinite(n))) this.motion.push({ t: p.t as number, x: p.x as number, y: 0, z: p.z as number, w: p.w as number });
    } else this.table.hear(p, this.now());
  }
  here(on: boolean) {
    if (on || !this.other) return;
    const { x, z } = this.other;
    this.table.alone(this.now());
    this.other = null;
    this.motion.clear();
    if (this.you) this.you.root.visible = false;
    this.bits.burst({ kind: 'star', at: { x, y: 0.9, z }, n: 16, spread: 0.3 });
  }
  /** Seconds since the evening began; before that, below zero. */
  private now() {
    const { startAt } = this.world.match;
    return startAt === null ? -99 : this.world.link.now() - startAt;
  }

  // ─────────── what happened
  private spotAt(i: number, y = TOP + 0.12) {
    const s = this.table.k.spots[i];
    return s ? { x: s.x, y, z: s.z } : { x: this.body.x, y, z: this.body.z };
  }
  private news(n: News, mine: boolean) {
    const { sound } = this.world;
    const { bits } = this;
    const say = (name: SoundName, gain = 0.5, rate = 1, at?: { x: number; y: number; z: number }) => sound.play(name, { gain: mine ? gain : gain * 0.7, rate, at, reach: 14 });
    if ('who' in n && n.who && 'spot' in n && n.spot >= 0) this.grab(n.who, this.spotAt(n.spot));
    switch (n.n) {
      case 'take':
        return say('grab', 0.5);
      case 'put':
        return say(n.kind === 'pizza' ? 'plate' : 'drop', 0.45);
      case 'join':
        say(n.kind === 'sauce' ? 'splat' : 'drop', 0.5, 1.15);
        bits.burst({ kind: 'spark', at: this.spotAt(n.spot, TOP + 0.1), n: 5, spread: 0.12, speed: 0.6 });
        return;
      case 'bin':
        return say('drop', 0.5, 0.7);
      case 'bake':
        say('slide', 0.5);
        return say('flame', 0.3);
      case 'out':
        return say('slide', 0.5, 1.15);
      case 'cut':
        say('pop', 0.5, 1.2);
        bits.burst({ kind: 'star', at: this.spotAt(n.spot), n: 6, spread: 0.12, speed: 1 });
        return;
      case 'rolled':
        say('pop', 0.5, 0.9);
        bits.burst({ kind: 'dust', at: this.spotAt(n.spot), n: 9, spread: 0.2, color: [1, 0.96, 0.9] });
        return;
      case 'doused':
        say('steam', 0.6);
        bits.burst({ kind: 'dust', at: this.spotAt(n.spot), n: 16, spread: 0.3, size: 0.3, color: [1.2, 1.2, 1.25] });
        return;
      case 'throw':
        this.tossed[n.who] = 0.55;
        return say('swish', 0.6);
      case 'caught':
        this.grab(n.who, { x: 0, y: 0, z: 0 }, 0);
        say('grab', 0.6, 1.1);
        bits.burst({ kind: 'star', at: { ...this.standing(n.who), y: 1.25 }, n: 8, spread: 0.15 });
        return;
      case 'fell':
        say('splat', 0.5);
        bits.burst({ kind: 'dust', at: { x: n.x, y: 0.06, z: n.z }, n: 6, spread: 0.12 });
        return;
      case 'order':
        return say('ding', 0.4, 1.1);
      case 'late':
        return say('no', 0.55);
      case 'served': {
        this.flash = { id: ++this.flashes, points: n.points };
        this.pack(n.spot);
        say('coin', 0.7);
        sound.play('sparkle', { gain: 0.4, delay: 0.12, rate: Math.min(1.6, 1 + n.streak * 0.06) });
        const at = this.spotAt(n.spot, 1.3);
        bits.burst({ kind: 'confetti', at, n: 26, spread: 0.2 });
        bits.burst({ kind: 'heart', at: { ...this.standing(n.who), y: 1.6 }, n: 4 });
        return;
      }
      case 'fire':
        say('flame', 0.8);
        this.shake = 0.4;
        navigator.vibrate?.([40, 40, 40]);
        return;
      case 'steal':
        say('grab', 0.6, 1.3);
        return sound.play('meow', { gain: 0.5, rate: 1.12, delay: 0.1 });
      case 'cuddle':
        sound.play('meow', { gain: 0.55, rate: 1.25 });
        sound.play('heart', { gain: 0.5, delay: 0.15 });
        this.flash = { id: ++this.flashes, points: CUDDLE.points };
        bits.burst({ kind: 'heart', at: { x: n.x, y: (this.cat?.pet.root.position.y ?? 0) + 0.55, z: n.z }, n: 9, spread: 0.2 });
        return;
      case 'chaos':
        if (n.kind === 'cat') return sound.play('meow', { gain: 0.6 });
        sound.play(n.kind === 'rush' ? 'ding' : 'gong', { gain: 0.6 });
        if (n.kind === 'rush') for (const d of [0.16, 0.32]) sound.play('ding', { gain: 0.5, delay: d, rate: 1.1 });
        return;
      case 'end':
        this.finish();
    }
  }
  private standing(w: Who) {
    const c = w === this.who ? this.body : (this.other ?? this.body);
    return { x: c.x, z: c.z };
  }
  private grab(w: Who, at: { x: number; y: number; z: number }, t = 0.2) {
    this.hold[w].t = t;
    this.hold[w].at.set(at.x, at.y, at.z);
  }
  /** The pizza goes into its box, and out through the hatch. */
  private pack(i: number) {
    const s = this.table.k.spots[i];
    const root = new Group();
    const piece = (n: string) => {
      const m = new Mesh(this.set.get(n).solid!, this.wear.solid);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    const lid = new Group();
    const top = piece('lid');
    lid.position.set(0, 0.052, -0.23);
    lid.add(top);
    const pizza = piece('p_done');
    pizza.position.y = 0.012;
    root.add(piece('box'), pizza, lid);
    root.position.set(s.x, TOP + 0.045, s.z);
    root.rotation.y = YAW.west;
    this.scene.add(root);
    this.boxes.push({ root, lid, t: 0 });
  }
  private finish() {
    const { k } = this.table;
    const { sound } = this.world;
    const duo = this.session.duo;
    const stars = starsFor(this.shift, k.score, duo);
    const best = keepBest(this.shift.id, stars, k.score, duo);
    this.done = { stars, score: k.score, served: k.served, late: k.late, ...best };
    this.doneAt = this.time;
    sound.play('gong', { gain: 0.6 });
    sound.drive(0);
    if (stars) sound.play('applause', { gain: 0.35 + stars * 0.15, delay: 0.5 });
    for (let i = 0; i < stars; i++) sound.play('star', { gain: 0.7, delay: 1.1 + i * 0.45, rate: 1 + i * 0.12 });
    if (stars) for (let i = 0; i < 3 + stars; i++) this.bits.burst({ kind: 'confetti', at: { x: (Math.random() - 0.5) * 5, y: 2.6, z: Math.random() * 2 - 1 }, n: 24, spread: 0.6 });
  }

  // ─────────── every picture
  update(dt: number, time: number) {
    this.time = time;
    const { table, body, world, who } = this;
    const { input, link } = world;
    const t = this.now();
    const { k } = table;
    const playing = t >= 0 && !k.over;
    this.counting(t);

    // Where I go.
    let way = { x: input.way.x, z: -input.way.y };
    let use = playing && input.hit('use');
    let work = playing && (input.hit('work') || input.hit('throw'));
    if (this.bot && playing) {
      const b = this.bot.think(k, t, dt, body, this.solid);
      way = b;
      use = !!b.use;
      work = !!b.work;
    }
    const slip = k.chaos?.kind === 'slip';
    if (k.over) way = { x: 0, z: 0 };
    step(body, way.x, way.z, dt, this.solid, slip, this.other);
    const hand = k.hands[who];
    this.target = reach(k, body, who, t);
    this.pick = hand ? null : near(k, body);
    const s = this.target;
    const can = s ? useOf(k, s, hand, t) : null;
    const j = s ? job(s, hand) : 0;
    if (k.busy[who] !== null && (s?.i !== k.busy[who] || Math.hypot(way.x, way.z) > 0.35)) table.wish({ do: 'stop', who }, t);
    if (use) {
      // Something on the floor, unless there is a better thing on the table.
      if (this.pick !== null && (!can || !s?.item)) table.wish({ do: 'pick', who, id: this.pick }, t);
      else if (s && can) table.wish({ do: 'use', who, spot: s.i }, t);
      else if (playing) world.sound.play('tap', { gain: 0.25 });
    }
    if (work && k.busy[who] === null) {
      if (s && j && !s.by) table.wish({ do: 'work', who, spot: s.i }, t);
      else if (hand && hand.kind !== 'pizza' && hand.kind !== 'spray') {
        const a = aim(k, body, who, hand, this.other, this.solid);
        table.wish({ do: 'throw', who, x0: body.x, z0: body.z, ...a }, t);
      } else this.dash();
    }
    if (playing && input.hit('jump')) this.dash();
    if (playing) table.update(t);

    // My partner, a moment ago.
    if (this.other && link.here && !this.motion.empty) {
      const m = this.motion.at(link.now() - (link.direct ? 0.1 : 0.36), dt);
      Object.assign(this.other, { x: m.x, z: m.z, yaw: m.w, speed: this.motion.speed });
    }
    this.sentAt += dt;
    if (this.other && link.here && this.sentAt > (link.direct ? 0.05 : 0.15)) {
      this.sentAt = 0;
      const f = (n: number) => Math.round(n * 1000) / 1000;
      link.fast({ k: 'kp', t: f(link.now()), x: f(body.x), z: f(body.z), w: f(body.yaw) });
    }

    this.draw(dt, time, t);
    this.look(dt);
    this.tell(t, can, j);
  }
  private dash() {
    const { body } = this;
    if (body.dash > -DASH.rest) return;
    body.dash = DASH.for;
    this.world.sound.play('swish', { gain: 0.35, rate: 1.3 });
    this.bits.burst({ kind: 'dust', at: { x: body.x, y: 0.06, z: body.z }, n: 6, spread: 0.12, size: 0.14, color: [0.95, 0.9, 0.84] });
  }
  /** Three, two, one. */
  private counting(t: number) {
    const c = t >= 0 ? 0 : Math.ceil(-t);
    if (c === this.count) return;
    if (c < 4 && this.count > c && t > -90) this.world.sound.play(c ? 'tick' : 'go', { gain: 0.6 });
    this.count = c;
  }

  private draw(dt: number, time: number, t: number) {
    const { table, gauges, bits } = this;
    const { k } = table;
    const chaos = k.chaos?.kind;
    const ease = (from: number, to: number, speed: number) => from + (to - from) * (1 - Math.exp(-dt * speed));
    this.dark = ease(this.dark, chaos === 'dark' ? 1 : 0, 5);
    this.wet = ease(this.wet, chaos === 'slip' ? 1 : 0, 1.6);
    this.white = ease(this.white, chaos === 'flour' ? 1 : 0, 1.4);
    this.flour.amount = this.white;
    this.loops[3]?.set({ gain: this.wet * 0.2 });
    shared.uWet.value = this.wet * 0.9;
    shared.uSnow.value = 0;
    shared.uMoss.value = 0;
    if (chaos === 'slip' && Math.random() < dt * 26)
      bits.burst({ kind: 'drop', at: { x: (Math.random() - 0.5) * W * 1.9, y: 2.6, z: (Math.random() - 0.5) * D * 1.9 }, n: 1, up: -3, speed: 0.1, life: 0.6 });

    gauges.begin();
    let fires = 0;
    let smoking = false;
    for (const s of k.spots) {
      const f = this.foods[s.i];
      const cooked = cookedAt(s, t);
      f.show(s.item, cooked, s.kind !== 'oven');
      const y = s.kind === 'board' ? TOP + 0.036 : s.kind === 'stand' ? 0.2 : s.kind === 'oven' ? 0.893 : s.kind === 'belt' ? TOP + 0.035 : TOP;
      f.position.set(s.x, y + (s.item?.kind === 'pizza' && s.kind !== 'oven' ? 0.02 : 0), s.z + (s.kind === 'oven' ? 0.17 : 0));
      f.rotation.y = s.kind === 'stand' ? this.facing(s) : ((s.i * 7) % 5) * 0.3;
      if (s.from !== null && t - s.moved < BELT * 0.85) {
        const q = 1 - (t - s.moved) / (BELT * 0.85);
        const o = k.spots[s.from];
        f.position.x += (o.x - s.x) * q;
      }
      if (s.by) {
        // The work slides towards the one who does it.
        const c = this.standing(s.by);
        const d = Math.max(0.1, Math.hypot(c.x - s.x, c.z - s.z));
        f.position.x += ((c.x - s.x) / d) * 0.15;
        f.position.z += ((c.z - s.z) / d) * 0.15;
      }
      f.move(dt);
      const high = s.kind === 'oven' ? 1.62 : 1.42;
      const part = workAt(s, t, s.by ? k.hands[s.by] : null);
      if (s.fire) {
        if (fires < this.hearths.length) this.burn(this.hearths[fires++], s, y);
        gauges.sign(part > 0 ? 'work' : 'warn', s.x, high + 0.25, s.z, part, 0.5);
      } else if (part > 0) gauges.sign('work', s.x, high, s.z, part);
      else if (s.kind === 'oven' && s.item) {
        const d = t - s.since;
        if (s.item.cooked === 'raw') {
          if (d < BAKE) gauges.sign('bake', s.x, high, s.z + 0.35, d / BAKE);
          else if (d < COAL - 4) gauges.sign('ready', s.x, high, s.z + 0.35, 1, 0.5);
          else gauges.sign('warn', s.x, high, s.z + 0.35, 1, 0.52);
          if (d > COAL - 3) smoking = true;
        }
        if (smoking && fires < this.hearths.length) {
          this.burn(this.hearths[fires++], s, y, Math.min(0.8, (d - COAL + 3) / 5));
          smoking = false;
        }
      }
    }
    for (let i = fires; i < this.hearths.length; i++) {
      this.hearths[i].smoke.amount = 0;
      for (const f of this.hearths[i].flames) f.amount = 0;
    }
    const s = this.target;
    if (s && t >= 0 && !k.over && (useOf(k, s, k.hands[this.who], t) || job(s, k.hands[this.who])) && !s.fire && k.busy[this.who] === null)
      gauges.sign('point', s.x, (s.kind === 'oven' ? 1.95 : s.item || s.gives ? 1.62 : 1.3) + 0, s.z + (s.kind === 'oven' ? 0.35 : 0), 1, 0.3);
    // In the first evening an arrow stands over every place the hint speaks of.
    if (this.hint && !k.over) for (const q of k.spots) if (this.meant(this.hint, q, t)) gauges.sign('point', q.x, q.kind === 'oven' ? 2.05 : 1.75, q.z + (q.kind === 'oven' ? 0.35 : 0), 1, 0.5);
    const m = k.cat && k.cat.mode !== 'cuddle' && !k.over ? catAt(k, t) : null;
    if (m) gauges.sign('point', m.x, m.up * TOP + 1.05, m.z, 1, 0.42);
    if (this.pick !== null) {
      const it = k.loose.find((x) => x.item.id === this.pick);
      if (it) gauges.sign('point', it.x, 0.6, it.z, 1, 0.28);
    }
    gauges.end();

    // In the air and on the floor.
    const seen = new Set<number>();
    for (const f of k.flying) {
      const o = this.free(f.item, seen);
      const q = Math.min(1, Math.max(0, (t - f.t0) / (f.t1 - f.t0)));
      o.position.set(f.x0 + (f.x1 - f.x0) * q, 1.15 + (0.95 - 1.15) * q + Math.sin(q * Math.PI) * 0.75, f.z0 + (f.z1 - f.z0) * q);
      o.rotation.set(q * 7, q * 3, 0);
    }
    for (const f of k.loose) {
      const o = this.free(f.item, seen);
      o.position.set(f.x, 0.01, f.z);
      o.rotation.set(0, f.item.id, 0);
    }
    for (const [id, o] of this.loose)
      if (!seen.has(id)) {
        o.removeFromParent();
        this.loose.delete(id);
      }

    for (const b of this.boxes) {
      b.t += dt;
      const shut = Math.min(1, b.t / 0.35);
      b.lid.rotation.x = -2.0 * (1 - shut * shut);
      const go = Math.max(0, b.t - 0.75);
      b.root.position.x += go > 0 ? dt * Math.min(3, go * 7) : 0;
      b.root.position.y = TOP + 0.045 - (go > 0.45 ? (go - 0.45) * 1.6 : 0);
      if (b.t > 1.7) b.root.removeFromParent();
    }
    if (this.boxes.length) this.boxes = this.boxes.filter((b) => b.t <= 1.7);

    if (this.slats) {
      const m = new Matrix4();
      let i = 0;
      for (const b of this.slats.at)
        for (let q = 0; q < 6; q++) {
          const u = ((q / 6 + ((time / BELT) % 1)) % 1) - 0.5;
          this.slats.mesh.setMatrixAt(i++, m.makeTranslation(b.x + u * CELL * (b.dir ?? 1), TOP - 0.005, b.z));
        }
      this.slats.mesh.instanceMatrix.needsUpdate = true;
    }

    this.pose(this.me, this.who, this.body, dt, t);
    if (this.you && this.other) this.pose(this.you, this.them, this.other, dt, t);
    this.prowl(dt, t);
    bits.update(dt);
    this.lamps(time);
    const heat = this.shift.seconds ? t / this.shift.seconds : t / 200;
    this.world.sound.drive(k.over ? 0 : Math.min(1, Math.max(0, heat * 0.75 + (k.chaos ? 0.25 : 0) + (fires ? 0.2 : 0))));
  }
  /** Mochi, wherever the numbers say she is. */
  private prowl(dt: number, t: number) {
    if (!this.cat) return;
    const { pet, food } = this.cat;
    const { k } = this.table;
    const at = catAt(k, t);
    pet.root.visible = !!at;
    this.cat.purr += ((k.cat?.mode === 'cuddle' ? 0.5 : 0) - this.cat.purr) * (1 - Math.exp(-dt * 5));
    this.loops[4]?.set({ gain: this.cat.purr });
    if (!at || !k.cat) return;
    const { mode, mouth, spot } = k.cat;
    // Whoever is closest is looked at.
    const [a, b] = [this.body, this.other];
    const c = b && Math.hypot(b.x - at.x, b.z - at.z) < Math.hypot(a.x - at.x, a.z - at.z) ? b : a;
    pet.root.position.set(at.x, at.up * (TOP + 0.02), at.z);
    const turn = at.speed > 0 ? at.yaw : mode === 'cuddle' ? Math.atan2(c.x - at.x, c.z - at.z) : pet.root.rotation.y;
    pet.root.rotation.y += angleDelta(pet.root.rotation.y, turn) * (1 - Math.exp(-dt * 14));
    food.show(mouth);
    pet.context.mouth = !!mouth;
    pet.act(at.speed > 0 ? null : mode === 'cuddle' ? 'happy' : spot !== null ? 'eat' : 'sit');
    cv.set(c.x, 1.3, c.z);
    pet.update(dt, { speed: at.speed, up: at.hop, look: mode === 'out' || spot !== null ? null : cv });
  }

  private free(it: Item, seen: Set<number>) {
    seen.add(it.id);
    let o = this.loose.get(it.id);
    if (!o) {
      o = new Food(this.set, this.wear.solid);
      this.loose.set(it.id, o);
      this.scene.add(o);
    }
    o.show(it);
    return o;
  }
  private burn(h: Hearth, s: Spot, y: number, smokeOnly = 0) {
    const z = s.z + (s.kind === 'oven' ? 0.3 : 0);
    h.smoke.from.set(s.x, y + (smokeOnly ? 0.5 : 0.6), z);
    h.smoke.amount = smokeOnly || 1;
    h.flames.forEach((f, i) => {
      (f.material.uniforms.uFrom.value as Vector3).set(s.x + (i - 1) * 0.2, y, z + 0.04 * i);
      f.amount = smokeOnly ? 0 : 1;
    });
  }

  private pose(p: Person, w: Who, c: Cook, dt: number, t: number) {
    const { k } = this.table;
    const hand = k.hands[w];
    const at = k.busy[w];
    const spot = at === null ? null : k.spots[at];
    p.root.position.set(c.x, 0, c.z);
    let yaw = c.yaw;
    const tools = this.tools[w];
    tools.pin.visible = tools.blade.visible = false;
    this.tossed[w] = Math.max(0, this.tossed[w] - dt);
    this.hold[w].t = Math.max(0, this.hold[w].t - dt);
    const foam = this.foam[w];
    foam.amount = 0;
    if (k.over) p.act(this.done?.stars ? (w === 'a' ? 'cheer' : 'clap') : 'oops');
    else if (spot) {
      yaw = Math.atan2(spot.x - c.x, spot.z - c.z);
      if (w === this.who) c.yaw = yaw;
      const rolls = spot.item?.kind === 'ball';
      p.act(spot.fire ? null : rolls ? 'knead' : 'chop');
      this.beat[w] += dt;
      const every = spot.fire ? 0.3 : rolls ? 0.45 : 0.419;
      if (this.beat[w] > every) {
        this.beat[w] %= every;
        this.world.sound.play(spot.fire ? 'steam' : rolls ? 'dough' : 'chop', { gain: spot.fire ? 0.2 : 0.4, at: { x: spot.x, y: 1, z: spot.z }, reach: 12 });
        if (!spot.fire) this.bits.burst({ kind: 'dust', at: { x: spot.x, y: TOP + 0.08, z: spot.z }, n: 2, size: 0.07, spread: 0.12, color: rolls ? [1, 0.95, 0.86] : [0.9, 0.85, 0.7] });
      }
    } else if (this.tossed[w] > 0) p.act('toss');
    else p.act(null);
    p.root.rotation.y = yaw;
    p.carrying = hand && !k.over ? 'carry' : null;
    const h = this.hold[w];
    p.update(dt, { speed: spot || k.over ? 0 : c.speed, look: null, hold: h.t > 0 && !hand ? { side: 'R', at: h.at } : null });

    // What the hands hold.
    const f = this.held[w];
    f.show(k.over ? null : hand);
    p.hand('L', l);
    p.hand('R', r);
    const [s, q] = [Math.sin(yaw), Math.cos(yaw)];
    if (hand) {
      v.addVectors(l, r).multiplyScalar(0.5);
      const fwd = hand.kind === 'pizza' ? 0.1 : hand.kind === 'spray' ? 0 : 0.02;
      f.position.set(v.x + s * fwd, v.y + (hand.kind === 'spray' ? -0.2 : 0.02), v.z + q * fwd);
      f.rotation.y = yaw;
      f.move(dt);
    }
    if (spot && !spot.fire && !k.over) {
      const m = spot.item?.kind === 'ball' ? tools.pin : tools.blade;
      m.visible = true;
      if (m === tools.pin) {
        m.position.set((l.x + r.x) / 2 + s * 0.03, (l.y + r.y) / 2 - 0.03, (l.z + r.z) / 2 + q * 0.03);
        m.rotation.y = yaw;
      } else {
        m.position.set(r.x + s * 0.04, r.y - 0.02, r.z + q * 0.04);
        m.rotation.set(0.25, yaw, 0, 'YXZ');
      }
    }
    if (spot?.fire && hand?.kind === 'spray') {
      foam.amount = 1;
      foam.from.set(f.position.x + s * 0.12 - q * 0.1, f.position.y + 0.2, f.position.z + q * 0.12 + s * 0.1);
      (foam.material.uniforms.uRise.value as Vector3).set((spot.x - foam.from.x) * 1.15, 0.12, (spot.z - foam.from.z) * 1.15);
    }
    void t;
  }

  /** The room has its own lamps; in a blackout only the fire and our candles are left. */
  private lamps(time: number) {
    const { dark } = this;
    const { spots } = this.table.k;
    const night = shared.uGlow.value;
    const on = (1 - dark) * (0.35 + 0.95 * night);
    const flick = 0.85 + 0.09 * Math.sin(time * 11) + 0.07 * Math.sin(time * 17.3) + 0.05 * Math.sin(time * 29);
    const [a, b] = spots.filter((s) => s.kind === 'oven');
    const pass = spots.filter((s) => s.kind === 'pass');
    const fire = spots.find((s) => s.fire);
    const set = (i: number, x: number, y: number, z: number, reach_: number, c: readonly [number, number, number], p: number) => {
      shared.uLampPos.value[i].set(x, y, z, reach_);
      shared.uLampColor.value[i].set(c[0] * p, c[1] * p, c[2] * p);
    };
    const warm = [1, 0.66, 0.34] as const;
    set(0, (a.x + b.x) / 2, 1.05, a.z + 0.35, 3.6, [1, 0.42, 0.13], (1.5 + dark * 1.4) * flick);
    set(1, -2.72, 2.1, -D + 0.45, 4.6, warm, 2.5 * on);
    set(2, 2.36, 2.1, -D + 0.45, 4.2, warm, 2.0 * on);
    set(3, -1.2, 2.5, 0.4, 5.2, warm, 2.4 * on);
    set(4, 1.4, 2.5, 0.8, 5.2, warm, 2.4 * on);
    const pz = (pass[0].z + pass[1].z) / 2;
    const me = this.body;
    const you = this.other;
    if (dark > 0.02) set(5, me.x, 1.5, me.z + 0.15, 2.7, [1, 0.72, 0.4], 3.2 * dark * flick);
    else set(5, pass[0].x - 0.2, 1.9, pz, 3, warm, 1.7 * on);
    if (dark > 0.02 && you) set(6, you.x, 1.5, you.z + 0.15, 2.7, [1, 0.72, 0.4], 3.2 * dark * flick);
    else set(6, 0, -999, 0, 1, warm, 0);
    // The place in front of me is lit a little.
    const s = this.target;
    if (fire) set(7, fire.x, 1.5, fire.z + 0.3, 4, [1, 0.36, 0.08], 2.1 * flick);
    else if (s) set(7, s.x, 1.62, s.z + 0.2, 1.25, [1, 0.8, 0.5], 1.8 + night);
    else set(7, 0, -999, 0, 1, warm, 0);
    for (let i = 8; i < LAMPS; i++) set(i, 0, -999, 0, 1, warm, 0);
    // By night the lamps rule in here, not the moon.
    this.world.engine.post.exposure = (1 - 0.52 * this.sky.mood.night) * (1 - 0.72 * dark);
    const feet = shared.uFeet.value;
    feet[0].set(0, -999, 0, 0.5);
    feet[1].set(0, -999, 0, 0.5);
  }

  private look(dt: number) {
    const { camera, cam, aspect, body } = this;
    const still = this.world.setup.still;
    const tan = Math.tan(((FOV / 2) * Math.PI) / 180);
    const tall = aspect < 1.05;
    // Upright phones follow me through the room; wide screens show all of it.
    const wide = tall ? 5.5 : 8.9;
    const high = tall ? 7.4 : 6.5;
    const span = Math.max(high / 2 / tan, wide / 2 / (tan * aspect));
    const room = Math.max(0, W + 0.55 - span * tan * aspect);
    const mid = this.other ? body.x * 0.72 + this.other.x * 0.28 : body.x;
    const goal = tall ? Math.max(-room, Math.min(room, mid * 1.05)) : 0;
    const k = dt ? 1 - Math.exp(-dt * 3.2) : 1;
    cam.x += (goal - cam.x) * k;
    cam.far += ((this.count > 0 && !still ? 1.12 : 1) - cam.far) * (dt ? 1 - Math.exp(-dt * 1.6) : 0);
    this.shake = Math.max(0, this.shake - dt);
    const j = still ? 0 : this.shake * 0.12;
    const far = span * cam.far;
    const x = cam.x + Math.sin(this.time * 61) * j;
    const y = 0.55 + Math.cos(this.time * 53) * j;
    const z = tall ? 0.15 : -0.05;
    camera.position.set(x, y + Math.sin(PITCH) * far, z + Math.cos(PITCH) * far);
    camera.lookAt(x, y, z);
    camera.updateMatrixWorld();
  }

  /** Buttons and tickets change only when something did. */
  private tell(t: number, can: Use, j: number) {
    const { k } = this.table;
    const { hud, match } = this.world;
    const hand = k.hands[this.who];
    const s = this.target;
    const what: Job = k.over || t < 0 ? null : j && s ? (s.fire ? 'douse' : s.item!.kind === 'ball' ? 'roll' : 'chop') : hand && hand.kind !== 'pizza' && hand.kind !== 'spray' ? 'throw' : 'dash';
    this.hint = this.shift.id === '1' && t >= 0 && !k.over && k.served < 2 ? this.teach(k, hand, t) : null;
    const next: KitchenHud = {
      shift: this.shift.id,
      left: this.shift.seconds ? Math.max(0, Math.ceil(this.shift.seconds - Math.max(0, t))) : null,
      start: match.startAt,
      count: Math.min(this.count, 4),
      score: k.score,
      streak: k.streak,
      served: k.served,
      late: k.late,
      orders: k.orders,
      use: k.over || t < 0 ? null : (can ?? (this.pick !== null ? 'take' : null)),
      job: what,
      chaos: k.chaos?.kind ?? null,
      flash: this.flash,
      done: this.done && this.time - this.doneAt > 1.4 ? this.done : null,
      hint: this.hint,
    };
    const key = JSON.stringify([next, next.orders.length]);
    if (key === this.said) return;
    this.said = key;
    hud.setState({ game: { ...next, orders: [...k.orders] } });
  }

  /** Is this one of the places the hint speaks of? */
  private meant(h: Hint, s: Spot, t: number): boolean {
    const { k } = this.table;
    const hand = k.hands[this.who];
    if (h === 'dough') return s.gives === 'ball';
    if (h === 'put') return s.kind === 'counter' && !s.item && s.col > 1 && s.col < 6;
    if (h === 'roll') return s.item?.kind === 'ball' && !s.by;
    if (h === 'bake') return hand?.kind === 'pizza' ? s.kind === 'oven' && !s.item : s.item?.kind === 'pizza' && s.kind !== 'oven' && s.item.on!.length >= 3;
    if (h === 'out') return cookedAt(s, t) === 'done';
    if (h === 'serve') return s.kind === 'pass';
    if (h !== 'fill') return false;
    // What still has to go on, one after the other.
    const pizza = k.spots.find((x) => x.item?.kind === 'pizza' && x.kind !== 'oven' && x.item.cooked === 'raw');
    if (!pizza) return false;
    if (hand && ready(hand)) return s === pizza;
    if (hand) return s.kind === 'board' && !s.item;
    const next = RECIPES.margherita.find((x) => !pizza.item!.on!.includes(x));
    const waiting = k.spots.find((x) => x.item?.kind === next);
    return waiting ? s === waiting && !s.by : s.gives === next;
  }
  private teach(k: Kitchen, hand: Item | null, t: number): Hint {
    const pizzas = [hand, ...k.spots.filter((s) => s.kind !== 'oven').map((s) => s.item)].filter((x) => x?.kind === 'pizza');
    const oven = k.spots.filter((s) => s.kind === 'oven' && s.item);
    if (hand?.kind === 'pizza' && hand.cooked === 'done') return 'serve';
    if (oven.some((s) => cookedAt(s, t) === 'done')) return 'out';
    if (pizzas.some((x) => x!.cooked === 'raw' && x!.on!.length >= 3)) return 'bake';
    if (pizzas.some((x) => x!.cooked === 'raw')) return 'fill';
    if (hand?.kind === 'ball') return 'put';
    if (k.spots.some((s) => s.item?.kind === 'ball')) return 'roll';
    return oven.length ? 'wait' : 'dough';
  }

  /** Lets a simulated cook play my part: only for trying things out. */
  drive(slow = 0.3) {
    this.bot = new Bot(this.who, slow);
  }

  dispose() {
    for (const x of this.loops) x.stop();
    shared.uMoss.value = this.moss;
    shared.uWet.value = 0;
    this.world.engine.post.exposure = 1;
    this.me.dispose();
    this.you?.dispose();
    this.cat?.pet.dispose();
    this.bits.dispose();
    this.gauges.dispose();
    this.sky.dispose();
    // Materials belong to the island; only what was made here goes.
    this.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      if (o instanceof Plume || o instanceof Flame) o.material.dispose();
      if (o instanceof InstancedMesh) o.dispose();
    });
  }
}

/** Opens the kitchen and says when both are ready. */
export async function openKitchen(world: World, s: Session) {
  const room = await KitchenRoom.load(world, s);
  world.enter(room, 'kitchen');
  await world.engine.warm(room);
  world.match.ready(3);
}
type Object3D = Group['children'][number];
export type { Kitchen };
