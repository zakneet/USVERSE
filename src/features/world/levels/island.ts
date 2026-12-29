import { Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { Ambience } from '../audio/ambience';
import { Bits } from '../engine/bits';
import type { Level } from '../engine/engine';
import { shared } from '../engine/gl';
import type { MoodName, Sky } from '../engine/sky';
import { type Air, type Around, NOWHERE, type Session } from '../hud';
import {
  ahead,
  angleDelta,
  clamp,
  cover,
  dist,
  DOCK,
  floorHeight,
  groundHeight,
  HOUSE,
  LOVE_TREE,
  MEMORIES,
  obstacles,
  PET_HOME,
  PIER,
  PIZZERIA,
  PLAZA,
  type Point,
  type Seat,
  seatsFor,
  type Spot,
  spotsFor,
  STAGE,
  SUNSET,
  SWING,
  TOWER,
} from '../island/map';
import { Scenery, type Season } from '../island/scenery';
import { type Act, type Body, body, readWire, toWire, Walker, type Want, type Wire } from '../island/walk';
import type { Packet } from '../net/flow';
import { Motion } from '../net/motion';
import type { MoveName } from '../people/moves';
import type { Person } from '../people/person';
import { Easel } from '../draw/easel';
import { Keepsakes } from '../memories/keepsakes';
import { Companion } from '../pet/companion';
import type { Pet, PetLook } from '../people/pet';
import type { World } from '../world';
import { Follow, type Tall } from './follow';

const v = new Vector3();
const v2 = new Vector3();
const look = new Matrix4();
const turn = new Quaternion();
const hands = new Vector3();
const focus = new Vector3();
const ROPE = 4.15;

/** Something played on the island itself: it may take over the walk, the camera and the buttons. */
export interface Mode {
  update(dt: number, time: number): void;
  /** Where to look from; without it the camera follows as usual. */
  camera?(dt: number): boolean;
  hear?(p: Packet): void;
  here?(v: boolean): void;
  /** Whether one may walk around meanwhile. */
  walks: boolean;
  dispose(): void;
}

/** The season outside the window. */
export const seasonNow = (d = new Date()): Season => (['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'] as const)[d.getMonth()];
export function moodFor(air: Air, d = new Date()): MoodName {
  const h = d.getHours() + d.getMinutes() / 60;
  const real: MoodName = h < 5.5 || h >= 20.5 ? 'night' : h < 8 ? 'golden' : h < 16.5 ? 'day' : h < 19 ? 'golden' : 'dusk';
  const m = air.sky === 'real' ? real : air.sky;
  // Clouds take the sun away, but not the night.
  return air.weather !== 'clear' && m !== 'night' && m !== 'dusk' ? 'grey' : m;
}

const TALL: Tall[] = [
  ...[-1.6, 0.4, 2.0].flatMap((d) => [-2.4, 0, 2.4].map((s) => ({ ...ahead(HOUSE, d, s), r: 1.7, top: groundHeight(HOUSE.x, HOUSE.z) + 5.4 }))),
  ...[-2.2, -0.4, 1.4].flatMap((d) => [-2.9, 0, 2.9].map((s) => ({ ...ahead(PIZZERIA, d, s), r: 1.7, top: groundHeight(PIZZERIA.x, PIZZERIA.z) + 5.6 }))),
  { x: TOWER.x, z: TOWER.z, r: 2.6, top: groundHeight(TOWER.x, TOWER.z) + 11 },
  { ...LOVE_TREE, r: 0.7, top: groundHeight(LOVE_TREE.x, LOVE_TREE.z) + 3.2 },
];

export class Island implements Level {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 700);
  readonly bits = new Bits();
  readonly easel: Easel;
  me!: Person;
  you: Person | null = null;
  walker!: Walker;
  follow!: Follow;
  mode: Mode | null = null;
  /** The animal we raise together, once there is one. */
  pet: Companion | null = null;
  /** One that is being looked at before it moves in. */
  private guest: Pet | null = null;
  spots: Spot[] = [];
  /** Our places, each with its photo in a frame. */
  keep: Keepsakes | null = null;
  /** The photo we are looking at, and how close we already are. */
  private gaze: number | null = null;
  private gazed = 0;
  private near = 0;
  /** Where the partner's name floats, in the world; null when it should not be drawn. */
  readonly tag = { on: false, at: new Vector3() };
  private seats: Seat[] = [];
  private motion = new Motion();
  private last: Wire | null = null;
  private sentAt = 0;
  private sent = '';
  private air: Air;
  private ambience: Ambience;
  private around: Around = NOWHERE;
  private clock = 0;
  private swingK = 0;
  private hearts = 0;
  private quiet = 0;
  private moved = false;
  private nudge: { at: number; do: () => void }[] = [];
  private time = 0;

  static async load(world: World, step: (v: number) => void) {
    const scene = new Scene();
    const sky = world.engine.sky(scene, SUNSET);
    const air = world.hud.getState().air;
    const [land] = await Promise.all([Scenery.load(world.engine, scene, world.setup.has, step), sky.set(moodFor(air), true)]);
    const island = new Island(world, scene, sky, land);
    island.keep = await Keepsakes.load(island, world.setup.places);
    return island;
  }

  private constructor(
    readonly world: World,
    scene: Scene,
    readonly sky: Sky,
    readonly land: Scenery,
  ) {
    this.scene = scene;
    this.air = world.hud.getState().air;
    this.ambience = new Ambience(world.sound, world.setup.has.has('pond'));
    scene.add(this.bits);
    this.easel = new Easel(scene);
    this.setAir(this.air, true);
  }

  /** Puts the two of us in, once our models are there. */
  settle() {
    const { world } = this;
    const { has, places } = world.setup;
    this.seats = seatsFor(has);
    this.spots = spotsFor(has, places.length);
    this.walker = new Walker({ blocks: obstacles(has, places.length), seats: this.seats, floor: floorHeight });
    this.walker.tell = (n) => this.news(n);
    const kept = MEMORIES.slice(0, places.length).map((p) => ({ x: p.x, z: p.z, r: 0.8, top: floorHeight(p.x, p.z) + 2.5 }));
    this.follow = new Follow(this.camera, floorHeight, [...TALL, ...kept]);
    this.me = world.person(world.looks.me, 0);
    this.scene.add(this.me.root);
    this.me.onStep = (_s, f) => this.step(this.walker.me, f);
    if (world.looks.you) {
      this.you = world.person(world.looks.you, 1);
      this.you.root.visible = false;
      this.scene.add(this.you.root);
      this.you.onStep = (_s, f) => this.walker.you && this.step(this.walker.you, f);
    }
    this.arrive();
    world.sound.prepare(['grass', 'stone', 'wood', 'sand', 'land', 'jump', 'swish', 'kiss', 'hug', 'heart', 'tap', 'ok', 'invite', 'pop', 'clap', 'bird1', 'bird2', 'bird3', 'bird4', 'owl']);
    world.sound.score(this.tune());
  }
  /** Each of us arrives on our own side of the square. */
  arrive() {
    const s = this.world.link.leads ? -0.7 : 0.7;
    this.walker.arrive({ x: PLAZA.x + s, z: PLAZA.z + 2.4, yaw: Math.PI });
    this.follow.yaw = Math.PI + 0.12;
    this.follow.pitch = 0.17;
    this.follow.jump();
  }

  // ─────────── sky and weather
  setAir(air: Air, atOnce: boolean) {
    const ok = ['golden', 'real', 'day', 'dusk', 'night'].includes(air.sky) && ['auto', 'spring', 'summer', 'autumn', 'winter'].includes(air.season) && ['clear', 'rain', 'snow'].includes(air.weather);
    if (!ok) return;
    this.air = { sky: air.sky, season: air.season, weather: air.weather };
    this.world.hud.setState({ air: this.air });
    this.land.setSeason(air.season === 'auto' ? seasonNow() : air.season);
    this.land.setWeather(air.weather, atOnce);
    if (!atOnce) this.turnSky();
    this.world.hud.setState({ night: moodFor(this.air) === 'night' });
  }
  private turnSky() {
    const m = moodFor(this.air);
    if (m !== this.sky.name) void this.sky.set(m).catch(() => undefined);
    this.world.sound.score(this.tune());
  }
  /** The music of the moment; a game brings its own. */
  private tune() {
    if (this.mode) return undefined as never;
    const dancing = [this.walker?.me, this.walker?.you].some((b) => b?.act === 'dance');
    const tender = this.walker?.pair === 'slow';
    return tender ? ('night' as const) : dancing ? ('dance' as const) : this.sky.name === 'night' || moodFor(this.air) === 'night' ? ('night' as const) : ('island' as const);
  }

  // ─────────── the two of us
  partner(here: boolean) {
    this.mode?.here?.(here);
    this.pet?.partner(here);
    if (here) return;
    this.walker.you = null;
    this.motion.clear();
    this.last = null;
    this.sent = '';
    if (this.you) this.you.root.visible = false;
  }
  hear(p: Packet) {
    if (p.k === 'at') {
      const w = readWire(p);
      if (!w) return;
      this.last = w;
      this.motion.push({ t: w.t, x: w.x, y: w.y, z: w.z, w: w.w });
      return;
    }
    if (p.k === 'boop') {
      this.love(this.walker.me, 5);
      return;
    }
    if (p.k === 'pet' || p.k === 'petdo' || p.k === 'petn') return this.pet?.hear(p);
    this.mode?.hear?.(p);
  }

  /** Steps up to a photo, or back again. */
  gazeAt(index: number | null) {
    if (index !== null && !this.keep?.frames[index]) return;
    if (index !== null) {
      this.near = index;
      this.walker.act(null);
      this.world.sound.play('sparkle', { gain: 0.3 });
    }
    this.gaze = index;
    this.world.hud.setState({ gaze: index });
  }

  /** Our animal as it is now; nothing until we have chosen one. */
  setPet(look: PetLook | null, age = 1) {
    const now = this.pet?.pet.look;
    if (look && now && now.kind === look.kind && now.coat === look.coat && now.collar.join() === look.collar.join()) {
      if (this.pet!.age !== age) this.pet!.pet.grow((this.pet!.age = age));
      return;
    }
    const old = this.pet;
    this.pet = look ? new Companion(this, look, age) : null;
    if (old && this.pet) this.pet.brain.put(old.at, old.pet.root.rotation.y);
    old?.dispose();
  }
  /** Shows one in front of the little house while we choose; null when done. */
  tryPet(look: PetLook | null) {
    if (this.guest) {
      this.scene.remove(this.guest.root);
      this.guest.dispose();
      this.guest = null;
    }
    if (!look) {
      this.me.root.visible = true;
      this.follow.jump();
      return;
    }
    const g = (this.guest = this.world.pet(look, 3));
    g.grow(0.12);
    const p = ahead(PET_HOME, 1.75);
    g.root.position.set(p.x, floorHeight(p.x, p.z), p.z);
    g.root.rotation.y = PET_HOME.yaw;
    this.scene.add(g.root);
  }
  private news(n: Parameters<Walker['tell']>[0]) {
    const { sound } = this.world;
    const { me, you } = this.walker;
    const mid = you ? { x: (me.x + you.x) / 2, y: me.y + 1.25, z: (me.z + you.z) / 2 } : { x: me.x, y: me.y + 1.25, z: me.z };
    if (n === 'jump') sound.play('jump', { gain: 0.35 });
    else if (n === 'land') {
      sound.play('land', { gain: 0.5 });
      this.bits.burst({ kind: 'dust', at: { x: me.x, y: me.y + 0.06, z: me.z }, n: 6, spread: 0.18 });
    } else if (n === 'hug') {
      sound.play('hug', { gain: 0.7, delay: 0.35 });
      sound.play('heart', { gain: 0.5, delay: 1.2 });
      this.later(0.6, () => this.bits.burst({ kind: 'heart', at: mid, n: 14, spread: 0.3 }));
      navigator.vibrate?.([30, 60, 30]);
    } else if (n === 'kiss') {
      sound.play('kiss', { gain: 0.8, delay: 0.95 });
      this.later(1, () => this.bits.burst({ kind: 'heart', at: mid, n: 12, spread: 0.18 }));
      navigator.vibrate?.(40);
    } else if (n === 'blow') this.blown(me);
    else if (n === 'hands') sound.play('ok', { gain: 0.35 });
    if (n === 'slow' || n === 'apart') this.world.sound.score(this.tune());
  }
  /** A kiss flies from the hand. */
  private blown(b: Body) {
    this.later(0.95, () => {
      this.world.sound.play('kiss', { gain: 0.6, at: { x: b.x, y: b.y + 1.2, z: b.z } });
      const at = { x: b.x + Math.sin(b.yaw) * 0.45, y: b.y + 1.22, z: b.z + Math.cos(b.yaw) * 0.45 };
      this.bits.burst({ kind: 'heart', at, n: 6, spread: 0.06, speed: 0.35, up: 0.5 });
    });
  }
  love(b: Body, n = 6) {
    this.bits.burst({ kind: 'heart', at: { x: b.x, y: b.y + 1.55, z: b.z }, n, spread: 0.16 });
  }
  later(seconds: number, f: () => void) {
    this.nudge.push({ at: this.time + seconds, do: f });
  }

  private step(b: Body, force: number) {
    const { sound } = this.world;
    const c = cover(b.x, b.z);
    const wood = floorHeight(b.x, b.z) > groundHeight(b.x, b.z) + 0.03 || dist(b, STAGE) < 3.6;
    const name = wood ? 'wood' : shared.uSnow.value > 0.6 && c.path < 0.8 ? 'snowstep' : c.cobble > 0.5 || c.rock > 0.6 ? 'stone' : c.path > 0.45 || c.sand > 0.5 ? 'sand' : 'grass';
    sound.play(name, { at: { x: b.x, y: b.y, z: b.z }, gain: 0.1 + 0.26 * force, reach: 5 });
    if (b.speed > 3.4 && (name === 'sand' || name === 'snowstep'))
      this.bits.burst({ kind: 'dust', at: { x: b.x, y: b.y + 0.04, z: b.z }, n: 1, size: 0.12, color: name === 'sand' ? [0.62, 0.5, 0.38] : [0.9, 0.93, 1] });
  }

  // ─────────── what the buttons do
  act(a: Act) {
    this.walker.act(a);
    this.world.sound.score(this.tune());
  }
  ask(w: Want) {
    const { you, me } = this.walker;
    // A kiss for someone far away flies.
    if (w === 'kiss' && (!you || dist(me, you) > 2.6)) return this.act('blow');
    this.walker.ask(w);
  }
  hand() {
    this.walker.me.hand = !this.walker.me.hand;
  }
  sit(id: string) {
    const s = this.seats.find((x) => x.id === id);
    if (s) this.walker.sit(s);
  }
  /** Fast travel: a step through the clouds. */
  go(p: Point & { yaw?: number }) {
    const { post } = this.world.engine;
    post.fade = 1;
    this.walker.arrive({ ...p, yaw: p.yaw ?? 0 });
    this.follow.yaw = p.yaw ?? this.follow.yaw;
    this.follow.jump();
    this.later(0.05, () => this.unveil());
  }
  private unveil() {
    const { post } = this.world.engine;
    const go = () => {
      post.fade = Math.max(0, post.fade - 0.06);
      if (post.fade > 0) this.later(0.016, go);
    };
    go();
  }

  /** Starts or ends a game on the island. */
  async play(s: Session | null) {
    this.mode?.dispose();
    this.mode = null;
    this.walker.frozen = false;
    this.world.input.steers = true;
    if (!s) {
      this.world.sound.score(this.tune());
      return;
    }
    const { startMode } = await import('./modes');
    this.mode = await startMode(this, s);
  }

  // ─────────── every picture
  update(dt: number, time: number) {
    const { world, walker, follow, me, you } = this;
    const { input, link } = world;
    this.time = time;
    if (this.nudge.length) {
      const due = this.nudge.filter((n) => n.at <= time);
      if (due.length) {
        this.nudge = this.nudge.filter((n) => n.at > time);
        for (const n of due) n.do();
      }
    }
    const walks = !this.mode || this.mode.walks;
    walker.way = walks ? input.way : { x: 0, y: 0 };
    walker.slow = input.slow;
    walker.view = follow.yaw;
    if (walks) {
      if (input.hit('jump')) walker.jump();
      if (input.tap) this.tapped(input.tap);
    }

    // My partner, a moment ago.
    if (link.here && this.last && you) {
      const at = this.motion.at(link.now() - (link.direct ? 0.12 : 0.38), dt);
      const w = this.last;
      const b = (walker.you ??= body(at.x, at.z, at.w, at.y));
      const floor = floorHeight(at.x, at.z);
      Object.assign(b, { x: at.x, z: at.z, yaw: at.w, y: floor, up: w.u ? Math.max(0, at.y - floor) : 0, speed: this.motion.speed, hand: !!w.h, seat: w.s, want: w.q });
      if (b.act !== w.a) {
        b.act = w.a;
        b.since = 0;
        if (w.a === 'blow') this.blown(b);
        if (w.a === 'wave') world.sound.play('pop', { gain: 0.4 });
        world.sound.score(this.tune());
      }
      b.since += dt;
      if (!you.root.visible) {
        you.root.visible = true;
        this.bits.burst({ kind: 'star', at: { x: b.x, y: b.y + 0.9, z: b.z }, n: 22, spread: 0.4 });
      }
    }
    walker.update(dt);
    if (walks) this.place(dt, time);
    this.mode?.update(dt, time);
    this.keep?.light(this.world.engine.post.exposure);
    this.pet?.update(dt, time, walks);

    // What the other phone needs to know.
    this.sentAt += dt;
    if (link.here && this.sentAt > (link.direct ? 0.05 : 0.15)) {
      const w = toWire(walker.me, link.now());
      const { t, ...rest } = w;
      void t;
      const key = JSON.stringify(rest);
      if (key !== this.sent || this.sentAt > 1) {
        // After a pause, one more mark at the old place: otherwise the playback would start too early.
        if (this.sentAt > 0.5 && key !== this.sent && this.sent) link.fast({ k: 'at', ...(JSON.parse(this.sent) as object), t: link.now() - 0.05 } as Packet);
        link.fast({ k: 'at', ...w });
        this.sent = key;
        this.sentAt = 0;
      }
    }

    this.look(dt, time);
    this.bits.update(dt);
    this.land.update(dt, time, this.camera.position, follow.at, this.sky.mood.night);
    this.ambience.update(dt, { night: this.sky.mood.night, rain: this.air.weather === 'rain', snow: this.air.weather === 'snow', cold: this.land.season === 'winter', ear: this.camera.position });
    this.clock -= dt;
    if (this.clock < 0) {
      this.clock = 0.1;
      this.notice();
      if (this.air.sky === 'real' && time % 30 < 0.1) this.turnSky();
    }
    void me;
  }

  /** Bodies into their places and poses. */
  private place(dt: number, time: number) {
    const { walker, me, you, world } = this;
    const { leads } = world.link;
    this.swingBy(dt);
    const put = (p: Person, b: Body, mine: boolean) => {
      p.root.position.set(b.x, b.y + b.up, b.z);
      p.root.rotation.y = b.yaw;
      const seat = b.seat ? this.seats.find((s) => s.id === b.seat) : null;
      if (seat) {
        p.root.position.set(seat.x, groundHeight(seat.x, seat.z), seat.z);
        p.root.rotation.y = seat.yaw;
        if (b.seat!.startsWith('swing') && this.land.swing) this.ride(p.root.position, b.seat!.endsWith('a') ? -1 : 1);
      }
      const { pair } = walker;
      const beat = world.sound.rhythm()?.beat;
      const over = mine === leads;
      let move: MoveName | null = b.act;
      const ctx: Parameters<Person['act']>[1] = { over, beat, seat: seat?.h };
      if (pair && (mine || you)) move = pair;
      else if (seat)
        move = b.act === 'warm' || b.act === 'guitar' ? b.act : b.act === 'wave' || b.act === 'clap' || b.act === 'laugh' || b.act === 'blow' ? b.act : seat.id.startsWith('log') ? 'warm' : 'sit';
      else if (b.want === 'hug') move = 'open';
      else if (b.want === 'kiss') move = 'shy';
      else if (b.want === 'slow') {
        move = 'point';
        ctx.at = [-0.06, 1.0, 0.5];
      }
      p.act(move, ctx);
    };
    put(me, walker.me, true);
    if (you && walker.you) {
      put(you, walker.you, false);
      // In each other's arms, no gap from the line between two phones.
      if (walker.pair) {
        const k = clamp((walker.pairFor - 0.15) / 0.5, 0, 1);
        const gap = Math.max(0.1, dist(walker.me, walker.you));
        const want = { hug: 0.5, kiss: 0.6, slow: 0.56 }[walker.pair];
        const g = gap + (want - gap) * k;
        const a = Math.atan2(walker.you.x - walker.me.x, walker.you.z - walker.me.z);
        you.root.position.set(walker.me.x + Math.sin(a) * g, walker.you.y, walker.me.z + Math.cos(a) * g);
        you.root.rotation.y = a + Math.PI;
        me.root.rotation.y += angleDelta(me.root.rotation.y, a) * k;
        if (walker.pair === 'slow') {
          // Turning slowly on the spot.
          const turn = walker.pairFor * 0.35;
          const mx = (me.root.position.x + you.root.position.x) / 2;
          const mz = (me.root.position.z + you.root.position.z) / 2;
          for (const p of [me, you]) {
            const dx = p.root.position.x - mx;
            const dz = p.root.position.z - mz;
            p.root.position.x = mx + dx * Math.cos(turn) + dz * Math.sin(turn);
            p.root.position.z = mz - dx * Math.sin(turn) + dz * Math.cos(turn);
            p.root.rotation.y += turn;
          }
        }
      }
    }
    // Hands meet between us, a little lower than the elbows.
    let mine: 'L' | 'R' | null = null;
    let theirs: 'L' | 'R' | null = null;
    if (walker.holding && you && walker.you) {
      const [a, b] = [me.root.position, you.root.position];
      hands.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.7, (a.z + b.z) / 2);
      const right = (p: Person, o: Vector3) => -(o.x - p.root.position.x) * Math.cos(p.root.rotation.y) + (o.z - p.root.position.z) * Math.sin(p.root.rotation.y) > 0;
      if (a.distanceTo(b) < 1.5) {
        mine = right(me, b) ? 'R' : 'L';
        theirs = right(you, a) ? 'R' : 'L';
      }
    }
    const near = you && walker.you ? dist(walker.me, walker.you) : Infinity;
    const face = (p: Person) => v2.set(p.root.position.x, p.root.position.y + 1.38, p.root.position.z);
    const steady = (b: Body, p: Person) => !walker.pair && !b.act && near < 5 && b.speed < 1.8 && p.root.visible;
    const floor = (x: number, z: number) => floorHeight(x, z);
    me.update(dt, {
      speed: walker.me.speed,
      up: walker.me.up > 0.02,
      ground: walker.me.seat ? undefined : floor,
      look: you && steady(walker.me, you) ? face(you) : null,
      hold: mine ? { side: mine, at: hands } : null,
    });
    if (you && walker.you)
      you.update(dt, {
        speed: walker.you.speed,
        up: walker.you.up > 0.02,
        ground: walker.you.seat ? undefined : floor,
        look: steady(walker.you, me) ? face(me) : null,
        hold: theirs ? { side: theirs, at: hands } : null,
      });
    const feet = shared.uFeet.value;
    feet[0].set(walker.me.x, walker.me.y + walker.me.up, walker.me.z, 0.5);
    if (walker.you) feet[1].set(walker.you.x, walker.you.y + walker.you.up, walker.you.z, 0.5);
    else feet[1].set(0, -999, 0, 0.5);

    // Hearts now and then while we hold each other.
    if (walker.pair === 'slow' || walker.pair === 'hug') {
      this.hearts -= dt;
      if (this.hearts < 0) {
        this.hearts = 0.9 + Math.random();
        this.bits.burst({ kind: 'heart', at: { x: walker.me.x, y: walker.me.y + 1.5, z: walker.me.z }, n: 1, spread: 0.35 });
      }
    }
    void time;
  }

  /** The swing goes by itself as long as someone sits on it; the same on both phones. */
  private swingBy(dt: number) {
    const s = this.land.swing;
    if (!s) return;
    const on = [this.walker.me.seat, this.walker.you?.seat].some((x) => x?.startsWith('swing'));
    this.swingK += ((on ? 0.36 : 0.02) - this.swingK) * (1 - Math.exp(-dt * (on ? 0.6 : 0.8)));
    const a = this.swingK * Math.sin((this.world.link.now() % 4000) * ((Math.PI * 2) / 3.4));
    const y0 = groundHeight(SWING.x, SWING.z) + 0.5;
    const out = Math.sin(a) * ROPE;
    s.position.set(SWING.x + Math.sin(SWING.yaw) * out, y0 + ROPE * (1 - Math.cos(a)), SWING.z + Math.cos(SWING.yaw) * out);
    s.rotation.set(-a, SWING.yaw, 0, 'YXZ');
    s.updateMatrixWorld();
  }
  private ride(at: Vector3, side: number) {
    const s = this.land.swing!;
    // Feet hang half a metre below the seat.
    v.set(0.34 * side, -0.5, 0).applyMatrix4(s.matrixWorld);
    at.copy(v);
  }

  private look(dt: number, time: number) {
    const { walker, follow, world, me } = this;
    const { input } = world;
    shared.uSee.value.w = 0;
    if (this.mode?.camera?.(dt)) return;
    if (this.guest) return this.show(this.guest, dt, time);
    const b = me.root.position;
    focus.set(b.x, b.y + (walker.me.seat ? 1.0 : 1.22), b.z);
    let scene: { yaw: number; pitch: number; dist: number; fov: number } | null = null;
    if (walker.you) {
      const y = this.you!.root.position;
      const d = b.distanceTo(y);
      // Close together, both belong in the picture.
      const k = 0.5 * clamp(1 - (d - 1.2) / 5, 0, 1);
      focus.lerp(v.set(y.x, y.y + 1.22, y.z), k);
      if (walker.pair && !world.setup.still) {
        const axis = Math.atan2(y.x - b.x, y.z - b.z);
        const side = angleDelta(follow.yaw, axis + Math.PI / 2);
        const flip = Math.abs(side) > Math.PI / 2 ? Math.PI : 0;
        scene = { yaw: axis + Math.PI / 2 + flip + Math.sin(time * 0.22) * 0.35, pitch: 0.07, dist: walker.pair === 'kiss' ? 1.75 : 2.5, fov: 36 };
      }
    }
    if (this.gaze !== null && (Math.hypot(input.way.x, input.way.y) > 0.3 || walker.me.speed > 0.8 || this.mode)) this.gazeAt(null);
    follow.update(dt, { focus, drag: input.drag, zoom: input.zoom, turn: input.way.x * Math.min(1, walker.me.speed / 3), scene });
    shared.uSee.value.set(focus.x, focus.y, focus.z, 1);
    this.gazed = clamp(this.gazed + (this.gaze === null ? -dt / 0.7 : dt / 1.1), 0, 1);
    const f = this.keep?.frames[this.near];
    me.root.visible = this.gazed < 0.5 || !f;
    if (this.gazed <= 0 || !f) return;
    const { camera } = this;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    // Room for the card underneath, which is taller for the picture of a lying phone.
    const low = camera.aspect > 1 ? 0.34 : 0.24;
    const d = Math.max((f.size * 0.5) / half / 0.56, (f.size * 0.5) / (half * camera.aspect) / 0.86);
    v.copy(f.at).addScaledVector(f.out, d);
    v.y += Math.sin(time * 0.6) * 0.012;
    v2.copy(f.at);
    v2.y -= d * half * low;
    v.y -= d * half * low;
    look.lookAt(v, v2, camera.up);
    turn.setFromRotationMatrix(look);
    const k = this.gazed * this.gazed * (3 - 2 * this.gazed);
    camera.position.lerp(v, k);
    camera.quaternion.slerp(turn, k);
    camera.updateMatrixWorld();
    shared.uSee.value.set(f.at.x, f.at.y, f.at.z, k);
  }

  /** The one we are choosing, close up; the panel covers the lower half, or the side. */
  private show(g: Pet, dt: number, time: number) {
    const { camera } = this;
    // Nobody stands in the way.
    this.me.root.visible = false;
    const upright = camera.aspect < 0.85;
    const cat = g.look.kind === 'cat';
    g.act(time % 11 < 5 ? 'sit' : time % 11 < 7.5 ? 'shake' : null);
    v.copy(camera.position);
    g.update(dt, { speed: 0, ground: floorHeight, look: v });
    const { x, y, z } = g.root.position;
    const a = PET_HOME.yaw + Math.sin(time * 0.35) * 0.45;
    const d = (cat ? 1.35 : 1.75) * (upright ? 1.5 : 1);
    camera.position.set(x + Math.sin(a) * d, y + 0.46, z + Math.cos(a) * d);
    camera.fov = upright ? 48 : 36;
    const side = upright ? 0 : 0.36 * d * camera.aspect * 0.42;
    camera.lookAt(x + Math.cos(a) * side, y + (upright ? -0.17 * d : 0.2), z - Math.sin(a) * side);
    camera.updateProjectionMatrix();
  }

  /** A touch on the ground is a place to go to; on my partner, a wink. */
  private tapped(t: { x: number; y: number }) {
    const { camera, walker, you } = this;
    v.set(t.x, t.y, 0.5).unproject(camera).sub(camera.position).normalize();
    const o = camera.position;
    if (you && walker.you) {
      const c = v2.set(you.root.position.x, you.root.position.y + 0.8, you.root.position.z).sub(o);
      const along = c.dot(v);
      if (along > 0 && Math.sqrt(Math.max(0, c.lengthSq() - along * along)) < 0.55) {
        this.love(walker.you, 5);
        this.world.sound.play('pop', { gain: 0.5 });
        this.world.link.send({ k: 'boop' });
        return;
      }
    }
    let was = 0;
    for (let s = 1; s < 70; s += 0.2 + s * 0.01) {
      const [x, y, z] = [o.x + v.x * s, o.y + v.y * s, o.z + v.z * s];
      if (y > floorHeight(x, z)) {
        was = s;
        continue;
      }
      const m = (was + s) / 2;
      const p = { x: o.x + v.x * m, z: o.z + v.z * m };
      if (Math.hypot(p.x, p.z) > 40 && dist(p, DOCK) > PIER.to) return;
      walker.goTo(p);
      const goal = walker.target ?? p;
      this.bits.burst({ kind: 'ring', at: { x: goal.x, y: floorHeight(goal.x, goal.z) + 0.12, z: goal.z }, size: 0.32 });
      return;
    }
  }

  /** Tells the buttons what is around, a few times a second. */
  private notice() {
    const { walker, world } = this;
    const { me, you } = walker;
    let spot: Spot | null = null;
    let near = 1;
    if (!me.seat && !walker.pair && !this.mode)
      for (const s of this.spots) {
        const d = dist(s, me) / s.r;
        // Buildings come before benches.
        const k = s.kind === 'seat' ? d + 0.25 : d;
        if (d < 1 && k < near) {
          near = k;
          spot = s;
        }
      }
    const far = you ? Math.min(99, Math.round(dist(me, you))) : 99;
    const next: Around = {
      spot,
      pet: !!this.pet && !this.mode && dist(this.pet.at, me) < 4,
      seat: me.seat,
      act: me.act,
      hand: me.hand,
      holding: walker.holding,
      want: me.want,
      pair: walker.pair,
      theyWant: you && !walker.pair && you.want !== me.want ? you.want : null,
      theyReach: !!you?.hand && !me.hand && far < 5,
      far,
    };
    const l = this.around;
    if (spot?.kind === 'memory' && l.spot?.id !== spot.id) {
      const f = this.keep?.frames[spot.index ?? -1];
      if (f) this.bits.burst({ kind: 'heart', at: f.at, n: 5, spread: 0.3, size: 0.07 });
      world.sound.play('heart', { gain: 0.2 });
    }
    if ((Object.keys(next) as (keyof Around)[]).some((k) => next[k] !== l[k])) {
      this.around = next;
      world.hud.setState({ around: next });
    }
    if (!this.moved && me.speed > 1) {
      this.moved = true;
      world.hud.setState({ moved: true });
    }
    // The name shows from a distance, or when one has just arrived.
    this.tag.on = !!you && !walker.pair && far > 3;
    if (you) this.tag.at.set(you.x, you.y + you.up + 1.78, you.z);
    void this.quiet;
  }

  dispose() {
    this.mode?.dispose();
    this.pet?.dispose();
    if (this.guest) this.tryPet(null);
    this.ambience.dispose();
    this.me?.dispose();
    this.you?.dispose();
    this.bits.dispose();
    this.easel.dispose();
    this.keep?.dispose();
    this.sky.dispose();
    this.scene.traverse((o) => {
      const m = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void } };
      m.geometry?.dispose();
      m.material?.dispose?.();
    });
  }
}
