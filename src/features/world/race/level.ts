import { Group, InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, Object3D, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Playing } from '../audio/sound';
import type { SoundName } from '../audio/synth';
import { Bits } from '../engine/bits';
import { scrap } from '../engine/engine';
import { type ModelSet, models } from '../engine/models';
import { surfaceMaterial } from '../engine/surfaces';
import type { Session } from '../hud';
import { clamp, edgeAt, random } from '../island/map';
import { type Lamp, many, place } from '../island/scenery';
import type { Island, Mode } from '../levels/island';
import type { Packet } from '../net/flow';
import type { Person } from '../people/person';
import { MOCHI, type Pet } from '../people/pet';
import type { World } from '../world';
import { keepTime, times } from './best';
import { CHARGE, FULL, type Item, type News, type Racer, ROLL } from './fly';
import { Pilot } from './pilot';
import { Puffs } from './puffs';
import { LAPS, Race, type Who } from './race';
import { keyOf, ofToday, type Pick, pickOf, starsFor } from './setup';
import { blur, Bubble, Rush, Trail, Wind } from './sky';
import { courseOf, spot } from './track';

export type RaceHud = {
  count: number;
  start: number | null;
  /** Nobody else is in the race: 0. */
  place: 0 | 1 | 2;
  lap: number;
  hearts: number;
  item: Item | null;
  shield: boolean;
  wake: boolean;
  /** A kiss is on its way to me. */
  chased: boolean;
  /** Parts of the whole race flown. */
  mine: number;
  theirs: number | null;
  rival: 'you' | 'mochi' | null;
  /** My plane is the rose one. */
  rose: boolean;
  /** My time, once I am home. */
  time: number | null;
  flash: { id: number; kind: 'launch' | 'saved' | 'rings' | 'last' | 'kissed' | 'home'; n?: number } | null;
  hint: 'steer' | 'turbo' | 'item' | 'roll' | null;
  pick: Pick;
  done: { time: number; theirs: number | null; place: 0 | 1 | 2; stars: number; best: number; record: boolean } | null;
};

const v = new Vector3();
const v2 = new Vector3();
const q = new Quaternion();
const q2 = new Quaternion();
const mx = new Matrix4();
const f = spot();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const FAR = new Matrix4().makeScale(0, 0, 0);

type Plane = {
  root: Group;
  body: Group;
  prop: Object3D;
  blades: Mesh;
  disc: ReturnType<typeof blur>;
  trails: [Trail, Trail];
  tips: [Vector3, Vector3];
  bubble: Bubble;
  person: Person | null;
  cat: Pet | null;
  loop: Playing | null;
  spin: number;
  /** How far the plane leans, smoothed. */
  bank: number;
  nose: number;
  turn: number;
  tumble: number;
  mood: { name: 'blow' | 'clap' | 'laugh' | 'wave'; until: number } | null;
  at: Vector3;
};

/** A race around the island: two little planes, a course in the sky, and whatever one throws at the other. */
export class RaceMode implements Mode {
  readonly walks = false;
  readonly race: Race;
  private readonly root = new Group();
  private readonly pick: Pick;
  private readonly rose: boolean;
  private readonly paint: MeshStandardMaterial;
  private planes: Record<Who, Plane | null> = { me: null, you: null };
  private bits = new Bits(420);
  private puffs = new Puffs(260);
  private rush: Rush;
  private wind: Wind;
  private hearts: InstancedMesh;
  private gifts: InstancedMesh;
  private rings: InstancedMesh;
  private flying: Mesh[] = [];
  private turning: Object3D[] = [];
  private lamps: Lamp[] = [];
  private ringAt = new Map<number, number>();
  private cam = { u: 0, v: 0, fov: 60, roll: 0, shake: 0, round: 0, near: 0 };
  private bot: Pilot | null = null;
  private swipe = 0;
  private count = 4;
  private flash: RaceHud['flash'] = null;
  private flashes = 0;
  private flashAt = 0;
  private hint: RaceHud['hint'] = 'steer';
  private known = { steer: 0, turbo: false, item: false, roll: false };
  private kept: { best: number; record: boolean } | null = null;
  private said = '';
  private time = 0;
  private wet = 0;

  static async load(island: Island, s: Session) {
    const { world } = island;
    const { detail } = world.engine.quality;
    const pick = pickOf(s.opts);
    const day = pick.course === 'daily' ? ofToday() : null;
    const course = courseOf(day?.course ?? pick.course);
    const [set, cliffs] = await Promise.all([models('race', detail), models('cliffs', detail), island.sky.set(course.sky)]);
    const mode = new RaceMode(island, s, set, cliffs, pick, day);
    await world.engine.warm(island);
    return mode;
  }

  private constructor(
    private readonly island: Island,
    s: Session,
    private readonly set: ModelSet,
    cliffs: ModelSet,
    pick: Pick,
    day: ReturnType<typeof ofToday> | null,
  ) {
    const { world } = island;
    const { link, looks, engine, sound } = world;
    this.pick = pick;
    const duo = s.duo && !!looks.you;
    const id = day?.course ?? courseOf(pick.course).id;
    // The better one flies, the more the cat is awake.
    const stars = starsFor(courseOf(id), times()[keyOf(pick)] ?? null);
    this.race = new Race(
      { course: id, back: day?.back ?? pick.back, seed: day?.seed ?? s.seed, rival: duo ? 'you' : 'mochi', leads: link.leads, skill: 0.3 + stars * 0.18, pace: 0.93 + stars * 0.018 },
      { fast: (p) => link.fast(p), send: (p) => link.send(p), direct: () => link.direct },
    );
    this.race.onNews = (n, who, more) => this.news(n, who, more?.kiss);
    this.paint = surfaceMaterial(engine.surfaces, {});
    island.scene.add(this.root);
    this.root.add(this.bits, this.puffs);
    const rnd = random(17);
    this.rush = new Rush(engine.quality.tier >= 2 ? 90 : 50, rnd);
    this.root.add(this.rush);

    const { things, track } = this.race;
    this.wind = new Wind(track);
    this.root.add(this.wind);
    const swarm = (name: string, n: number, shadow = true) => {
      const m = new InstancedMesh(set.get(name).solid!, this.paint, Math.max(1, n));
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.count = n;
      this.root.add(m);
      return m;
    };
    const of = (k: string) => things.filter((t) => t.kind === k);
    this.hearts = swarm('heart', of('heart').length, engine.quality.tier >= 2);
    this.gifts = swarm('gift', of('gift').length);
    this.rings = swarm('ring', of('ring').length);
    many(
      this.root,
      cliffs.get('rockC'),
      island.land.wear,
      of('rock').map((t) => {
        const p = track.point(t.s, t.u, t.v, v);
        const scale = t.r / 0.92;
        return { x: p.x, y: p.y + scale * 0.45, z: p.z, yaw: t.i * 1.7, scale };
      }),
    );
    for (const t of of('ring')) {
      const p = track.point(t.s, t.u, t.v, new Vector3());
      const lamp: Lamp = { at: p, color: [1, 0.72, 0.34], reach: 9, power: 1.1 };
      this.lamps.push(lamp);
    }
    island.land.extra.push(...this.lamps);
    this.dress(cliffs);

    this.rose = !duo || link.leads;
    this.planes.me = this.plane('me', this.rose ? 'planeA' : 'planeB');
    this.planes.you = duo ? this.plane('you', link.leads ? 'planeB' : 'planeA') : this.plane('you', 'planeC');
    for (let i = 0; i < 3; i++) {
      const m = new Mesh(set.get('heart').solid!, this.paint);
      m.visible = false;
      m.scale.setScalar(1.5);
      this.root.add(m);
      this.flying.push(m);
    }
    sound.prepare(['ring', 'heart', 'boost', 'crash', 'pop', 'kiss', 'swish', 'tick', 'go', 'sparkle', 'gong', 'applause', 'solved', 'flame', 'drumroll'], ['engine', 'wind']);
    sound.score('race');
    this.pose(0, -9);
    if (s.duo && !link.here) this.race.alone();
  }

  /** Mochi, or a careful hand, flies in my place: for trying things out. */
  drive(skill = 0.8) {
    this.bot = new Pilot(skill, random(3));
  }

  // ─────────── what stands along the way
  private dress(cliffs: ModelSet) {
    const { island, race, root, set } = this;
    const { track } = race;
    const { wear } = island.land;
    const rnd = random(track.course.id.length * 71 + (track.back ? 5 : 0));
    const way: { x: number; y: number; z: number; r: number }[] = [];
    for (let s = 0; s < track.length; s += 4) {
      track.at(s, f);
      way.push({ x: f.x, y: f.y, z: f.z, r: f.r });
    }
    const free = (x: number, z: number, r: number, low: number, high: number) => way.every((w) => w.y < low - w.r || w.y > high + w.r || Math.hypot(w.x - x, w.z - z) > w.r + r);
    island.land.makeWay((p, r) => free(p.x, p.z, r, p.y - r * 1.6, p.y + r));

    // The start hangs across the way.
    track.at(0, f);
    place(root, set.get('gate'), { ...wear, solid: this.paint }, { x: f.x, y: f.y, z: f.z, yaw: Math.atan2(f.tx, f.tz) });
    for (const a of track.course.arches) {
      track.at((track.back ? 1 - a : a) * track.length, f);
      const o = place(root, set.get('arch'), wear, { x: f.x, y: f.y, z: f.z });
      o.quaternion.setFromRotationMatrix(mx.makeBasis(v.set(-f.rx, 0, -f.rz), v2.set(f.ux, f.uy, f.uz), new Vector3(f.tx, f.ty, f.tz)));
      o.rotateZ(rnd() * 0.5 - 0.25);
    }

    // Islands left and right of it, never in it.
    const KINDS = [
      { n: 'needle', set, r: 4.2, low: 17, high: 6 },
      { n: 'rockB', set: cliffs, r: 4, low: 5.5, high: 5 },
      { n: 'garden', set, r: 5, low: 8, high: 5 },
      { n: 'rockA', set: cliffs, r: 2, low: 3, high: 1.5 },
      { n: 'mill', set, r: 6.4, low: 11, high: 12 },
      { n: 'needle', set, r: 4.2, low: 17, high: 6 },
      { n: 'rockA', set: cliffs, r: 2, low: 3, high: 1.5 },
    ];
    const spots = new Map<string, { x: number; y: number; z: number; yaw: number; scale: number }[]>();
    const taken: { x: number; y: number; z: number; r: number }[] = [];
    let mills = 0;
    for (let s = 12, i = 0; s < track.length; s += 11, i++) {
      const k = KINDS[(i + Math.floor(rnd() * 3)) % KINDS.length];
      if (k.n === 'mill' && mills > 2) continue;
      const scale = 0.85 + rnd() * 0.6;
      const side = i % 2 ? 1 : -1;
      track.at(s, f);
      const p = track.point(s, side * (f.r + k.r * scale + 1.5 + rnd() * 9), 0, v, f);
      const y = p.y + (k.n === 'mill' ? -5 : -4 + rnd() * 7);
      const r = k.r * scale;
      const inland = Math.hypot(p.x, p.z) < edgeAt(Math.atan2(p.x, p.z)) + r + 5 && y > -30;
      if (inland || !free(p.x, p.z, r + 0.8, y - k.low * scale, y + k.high * scale)) continue;
      if (taken.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + r + 1 && Math.abs(o.y - y) < 22)) continue;
      taken.push({ x: p.x, y, z: p.z, r });
      const at = { x: p.x, y, z: p.z, yaw: rnd() * 6.28, scale };
      if (k.n === 'mill') {
        mills++;
        // Its face looks at whoever comes.
        const o = track.point(s - 34, 0, 0, v2);
        at.yaw = Math.atan2(o.x - p.x, o.z - p.z);
        place(root, set.get('mill'), wear, at);
        const w = place(root, set.get('sails'), wear, at);
        w.position.add(v.set(0, 5.46, 2.02).applyAxisAngle(Y, at.yaw).multiplyScalar(scale));
        this.turning.push(w);
      } else spots.set(k.n, [...(spots.get(k.n) ?? []), at]);
    }
    for (const [n, at] of spots) many(root, (n.startsWith('rock') ? cliffs : set).get(n), wear, at, false);
  }

  private plane(who: Who, model: string): Plane {
    const { set, island, root } = this;
    const { world } = island;
    const cat = model === 'planeC';
    const size = cat ? 0.66 : 1;
    const g = new Group();
    const body = new Group();
    g.add(body);
    const solid = new Mesh(set.get(model).solid!, this.paint);
    solid.castShadow = solid.receiveShadow = true;
    body.add(solid);
    const prop = new Group();
    prop.position.set(0, 0.37, 1.235);
    const blades = new Mesh(set.get('prop').solid!, this.paint);
    blades.castShadow = true;
    const disc = blur(0.8);
    disc.position.z = 0.05;
    disc.renderOrder = 19;
    prop.add(blades, disc);
    body.add(prop);
    body.scale.setScalar(size);
    let person: Person | null = null;
    let pet: Pet | null = null;
    if (cat) {
      pet = world.pet(MOCHI, 5);
      pet.root.position.set(0, 0.22, -0.1);
      pet.act('pilot');
      g.add(pet.root);
    } else {
      person = who === 'me' ? island.me : island.you!;
      person.root.position.set(0, 0.02, -0.14);
      person.root.rotation.set(0, 0, 0);
      person.root.visible = true;
      person.act('pilot', { seat: 0.3, at: [0, 0, 0] });
      g.add(person.root);
    }
    const bubble = new Bubble(cat ? 1.7 : 2.5);
    bubble.position.y = 0.35;
    g.add(bubble);
    root.add(g);
    const thread = (): Trail => {
      const t = new Trail(34, 0.07, who === 'me' ? [1, 0.96, 0.92] : [0.92, 0.97, 1]);
      root.add(t);
      return t;
    };
    return {
      root: g,
      body,
      prop,
      blades,
      disc,
      trails: [thread(), thread()],
      tips: [new Vector3(2.0 * size, 0.32 * size, 0.3 * size), new Vector3(-2.0 * size, 0.32 * size, 0.3 * size)],
      bubble,
      person,
      cat: pet,
      loop: world.sound.loop('engine', { gain: 0, rate: 0.7 }),
      spin: 0,
      bank: 0,
      nose: 0,
      turn: 0,
      tumble: 0,
      mood: null,
      at: new Vector3(),
    };
  }

  // ─────────── the line
  hear(p: Packet) {
    this.race.hear(p, this.now());
  }
  here(on: boolean) {
    const p = this.planes.you;
    if (on || this.race.o.rival !== 'you' || !p?.root.visible) return;
    this.race.alone();
    p.root.visible = false;
    p.trails.forEach((t) => (t.visible = false));
    p.loop?.set({ gain: 0 });
    this.bits.burst({ kind: 'star', at: p.at, n: 26, spread: 0.6 });
  }
  /** Seconds since the signal; negative before it. */
  private now() {
    const { startAt } = this.island.world.match;
    return startAt === null ? -99 : this.island.world.link.now() - startAt;
  }

  // ─────────── what happened
  private say(kind: NonNullable<RaceHud['flash']>['kind'], n?: number) {
    this.flash = { id: ++this.flashes, kind, n };
    this.flashAt = this.time;
  }
  private news(n: News, who: Who, kiss?: { s: number; u: number; v: number }) {
    const { sound, setup } = this.island.world;
    const { bits, race } = this;
    const p = this.planes[who];
    if (!p) return;
    const mine = who === 'me';
    const { at } = p;
    const play = (name: SoundName, gain: number, rate = 1) => sound.play(name, mine ? { gain, rate } : { gain: gain * 0.7, rate, at, reach: 40 });
    const buzz = (x: number | number[]) => mine && navigator.vibrate?.(x);
    const r = mine ? race.me : race.you!;
    switch (n.n) {
      case 'heart': {
        if (!mine) return;
        play('heart', 0.3, 0.9 + ((r.hearts - 1) % CHARGE) * 0.11);
        const t = race.things[n.i];
        bits.burst({ kind: 'heart', at: race.track.point(t.s, t.u, t.v, v), n: 4, spread: 0.3, size: 0.2, life: 0.7, speed: 3 });
        break;
      }
      case 'charged':
        if (mine) play('sparkle', 0.35, 1.2);
        break;
      case 'ring':
        play('ring', 0.5, 1 + Math.min(4, (n.row ?? 1) - 1) * 0.12);
        if (mine) play('boost', 0.35);
        this.ringAt.set(n.i, this.time);
        bits.burst({ kind: 'star', at, n: 22, spread: 2, size: 0.3, speed: 6, life: 0.9 });
        if (mine && (n.row ?? 0) > 2) this.say('rings', n.row);
        break;
      case 'gift':
        play('pop', 0.55);
        if (mine) play('sparkle', 0.3, 1.1);
        bits.burst({ kind: 'confetti', at, n: 20, spread: 0.6, size: 0.12, speed: 5 });
        break;
      case 'launch':
        play('boost', 0.7);
        if (mine) this.say('launch');
        bits.burst({ kind: 'spark', at, n: 24, spread: 0.4, size: 0.1, speed: 5 });
        break;
      case 'turbo':
        play('boost', 0.65);
        bits.burst({ kind: 'spark', at, n: 24, spread: 0.4, size: 0.1, speed: 5 });
        buzz(30);
        if (mine) this.known.turbo = true;
        break;
      case 'roll':
        play('swish', 0.5, 0.8);
        if (mine) this.known.roll = true;
        break;
      case 'bubble':
        play('pop', 0.5, 0.7);
        break;
      case 'puff':
        play('swish', 0.4, 0.6);
        bits.burst({ kind: 'dust', at, n: 12, spread: 0.8, size: 0.7, color: [0.95, 0.95, 1] });
        break;
      case 'kiss':
        play('kiss', 0.7);
        p.mood = { name: 'blow', until: this.time + 1.1 };
        break;
      case 'saved':
        play('pop', 0.7, 1.2);
        bits.burst({ kind: 'drop', at, n: 26, spread: 1.6, size: 0.09, speed: 4 });
        if (mine) this.say('saved');
        break;
      case 'hit':
        play(n.by === 'kiss' ? 'kiss' : n.by === 'puff' ? 'flame' : 'crash', n.by === 'puff' ? 0.4 : 0.75);
        if (n.by === 'kiss') bits.burst({ kind: 'heart', at, n: 26, spread: 0.7, size: 0.28, speed: 3 });
        else if (n.by === 'storm') bits.burst({ kind: 'spark', at, n: 30, spread: 0.9, size: 0.12, speed: 8, color: [2.4, 2.6, 6] });
        else bits.burst({ kind: 'dust', at, n: 16, spread: 0.7, size: 0.5 });
        if (n.by === 'kiss' && p.person) p.mood = { name: 'laugh', until: this.time + 1.4 };
        if (mine) {
          buzz([60, 40, 60]);
          this.cam.shake = setup.still ? 0 : n.by === 'puff' ? 0.3 : 0.8;
        } else if (n.by === 'kiss') this.say('kissed');
        break;
      case 'lap':
        if (!mine) return;
        play('gong', 0.35, 1.4);
        if (n.lap === LAPS - 1) this.say('last');
        break;
      case 'done':
        play('applause', 0.5);
        bits.burst({ kind: 'confetti', at, n: 90, spread: 2.4, size: 0.16, speed: 8, life: 4 });
        p.mood = { name: 'wave', until: this.time + 4 };
        if (mine) {
          play('solved', 0.6);
          this.kept = keepTime(keyOf(this.pick), n.at);
          buzz([40, 40, 40, 40, 120]);
        } else if (race.me.done === null) this.say('home');
        break;
    }
    void kiss;
  }

  // ─────────── every picture
  update(dt: number, time: number) {
    const { race, island } = this;
    const { input, sound, setup } = island.world;
    this.time = time;
    const t = this.now();
    const n = t < -90 ? 4 : clamp(Math.ceil(-t), 0, 4);
    if (n !== this.count) {
      if (n > 0 && n < 4) sound.play('tick', { gain: 0.6 });
      if (n === 0) sound.play('go', { gain: 0.8 });
      this.count = n;
    }

    // Wishes: the stick, the buttons, and a swipe for a roll.
    const { way } = input;
    this.swipe = this.swipe * Math.exp(-dt * 7) + (input.by === 'touch' ? input.drag.x : 0);
    let roll: -1 | 0 | 1 = 0;
    if (Math.abs(this.swipe) > 46) {
      roll = this.swipe > 0 ? 1 : -1;
      this.swipe = 0;
    } else if (input.hit('work')) roll = way.x < -0.2 ? -1 : 1;
    const { track, things } = race;
    const chased = race.kisses.some((k) => !k.mine);
    let wish = { x: way.x, y: way.y, turbo: input.hit('jump'), use: input.hit('use'), roll };
    if (this.bot) wish = { ...{ turbo: false, use: false, roll: 0 as const }, ...this.bot.think(race.me, t, dt, { track, things, puffs: race.puffs, gap: race.gap, chased }) };
    if (Math.hypot(way.x, way.y) > 0.4) this.known.steer += dt;
    if (wish.use && race.me.item) this.known.item = true;
    if (t > -90) race.update(dt, t, wish);

    this.pose(dt, t);
    this.move(dt);
    this.bits.update(dt);

    // Speed one can feel, unless the device asks for calm.
    const { me } = race;
    const quick = clamp((me.speed - 25) / 14, 0, 1);
    this.wind.follow(me.s);
    this.rush.go(setup.still || t < 0 ? 0 : quick * (me.boost > 0 ? 1 : 0.55) + me.wake * 0.35, dt);
    sound.drive(clamp((me.speed - 22) / 16, 0, 1));

    // Through the waterfall.
    const { camera } = island;
    this.wet = Math.max(0, this.wet - dt);
    const [wx, wz] = [camera.position.x - 27.2, camera.position.z - 29.4];
    if (t > 0 && wx * wx + wz * wz < 9 && camera.position.y < 0 && this.wet <= 0 && setup.has.has('pond')) {
      this.wet = 3;
      sound.play('splat', { gain: 0.5, rate: 0.7 });
      this.bits.burst({ kind: 'drop', at: v.copy(camera.position).addScaledVector(camera.getWorldDirection(v2), 2.2), n: 60, spread: 1.3, size: 0.05, speed: 3 });
    }

    if (time - this.flashAt > 1.9) this.flash = null;
    this.hint =
      me.done !== null || t < 0
        ? t < 0 && this.known.steer < 1
          ? 'steer'
          : null
        : this.known.steer < 1.2 && t < 9
          ? 'steer'
          : me.item && !this.known.item
            ? 'item'
            : me.hearts >= CHARGE && !this.known.turbo
              ? 'turbo'
              : chased && !this.known.roll
                ? 'roll'
                : null;
    this.show(t, chased);
  }

  /** Planes to their places, leaning into what they do. */
  private pose(dt: number, t: number) {
    const { race, planes, island } = this;
    const { track } = race;
    const start = -15;
    for (const who of ['me', 'you'] as const) {
      const p = planes[who];
      const r = race[who];
      if (!p || !r || !p.root.visible) continue;
      track.at(r.s, f);
      const wait = clamp(1 - (r.s - start) / 12, 0, 1);
      const bob = Math.sin(this.time * 1.7 + (who === 'me' ? 0 : 2)) * (0.12 + 0.14 * wait);
      track.point(r.s, r.u, r.v + bob, p.at, f);
      p.root.position.copy(p.at);
      const e = 1 - Math.exp(-dt * 8);
      const cat = who === 'you' && race.o.rival === 'mochi';
      p.bank += (clamp(r.du / 12.5, -1.2, 1.2) * 0.72 + clamp(f.k * r.speed * r.speed * 0.02, -0.7, 0.7) - p.bank) * e;
      p.nose += (clamp(r.dv / 26, -0.5, 0.5) - p.nose) * e;
      p.turn += (clamp(r.du / 36, -0.4, 0.4) - p.turn) * e;
      p.tumble = r.stun > 0 ? p.tumble + dt : 0;
      // Left, up, ahead of the way; then the plane's own turns.
      q.setFromRotationMatrix(mx.makeBasis(v.set(-f.rx, 0, -f.rz), v2.set(f.ux, f.uy, f.uz), new Vector3(f.tx, f.ty, f.tz)));
      const k = r.roll > 0 ? 1 - r.roll / ROLL : 0;
      const spin = r.roll > 0 ? r.side * Math.PI * 2 * k * k * (3 - 2 * k) : 0;
      const dizzy = r.stun > 0 ? Math.sin(p.tumble * 21) * 0.32 * Math.min(1, r.stun * 2.5) : 0;
      q.multiply(q2.setFromAxisAngle(Y, -p.turn + (r.stun > 0 ? p.tumble * 5.2 * Math.min(1, r.stun * 3) : 0)))
        .multiply(q2.setFromAxisAngle(X, -p.nose + dizzy * 0.5))
        .multiply(q2.setFromAxisAngle(Z, p.bank + spin + dizzy));
      p.root.quaternion.copy(q);
      p.root.updateMatrixWorld();

      // The propeller: blades while it warms up, a shimmer at speed.
      const revs = t < -3.4 && t > -90 ? 9 : 34 + r.speed * 0.6;
      p.spin += dt * revs;
      const veil = clamp((revs - 12) / 18, 0, 1);
      p.blades.rotation.z = p.spin;
      p.blades.visible = true;
      p.disc.material.uniforms.uSpin.value = p.spin * 0.23;
      p.disc.material.uniforms.uOn.value = veil * 0.9;

      const wind = clamp((r.speed - 14) / 20, 0, 1) * (0.25 + Math.min(1, Math.abs(r.du) / 9) * 0.45 + (r.boost > 0 ? 0.6 : 0));
      p.tips.forEach((tip, i) => p.trails[i].draw(v.copy(tip).applyMatrix4(p.root.matrixWorld), wind, dt));
      p.bubble.show(r.shield > 0, dt);
      if (r.boost > 0 && dt > 0 && Math.random() < dt * 40) {
        const back = v.set(Math.random() * 0.3 - 0.15, 0.3, -2).applyMatrix4(p.root.matrixWorld);
        this.bits.burst({ kind: 'spark', at: back, n: 1, size: 0.12, spread: 0.1, speed: 0.6, life: 0.5, gravity: 0 });
      }

      const other = planes[who === 'me' ? 'you' : 'me'];
      const close = other?.root.visible && other.at.distanceTo(p.at) < 26 ? p.root.worldToLocal(v2.copy(other.at).add(v.set(0, 0.8, 0))) : null;
      if (p.person) {
        const mood = p.mood && p.mood.until > this.time ? p.mood.name : null;
        // The island may still have moved them while the race was loading.
        p.person.root.position.set(0, 0.02, -0.14);
        p.person.root.rotation.set(0, 0, 0);
        p.person.act(mood ?? 'pilot', { seat: 0.3, at: [clamp(p.bank, -1, 1), clamp(p.nose * 2, -1, 1), 0] });
        p.person.update(dt, { speed: 0, up: false, look: close && close.z > -1 ? close : null, hold: null });
      }
      if (p.cat) {
        p.cat.context = { lean: clamp(p.bank, -1, 1) };
        p.cat.update(dt, { speed: 0, look: close && close.z > -1 ? close : null });
      }
      const loud = who === 'me' ? 0.1 : cat ? 0.12 : 0.16;
      p.loop?.set({ gain: t < -90 ? 0 : loud, rate: (cat ? 1.25 : 0.72) + r.speed * 0.012 + (r.boost > 0 ? 0.12 : 0), at: who === 'me' ? undefined : p.at });
    }
  }

  /** Everything on the way: hearts that beat, gifts that turn, rings, clouds and kisses. */
  private move(dt: number) {
    const { race, time, puffs } = this;
    const { track, things, me } = race;
    let [h, g, o] = [0, 0, 0];
    puffs.begin();
    const flown = this.now();
    for (const t of things) {
      const taken = me.got.get(t.i);
      const gone = taken !== undefined && flown - taken < 5 && flown >= taken;
      const ahead = track.wrap(t.s - me.s);
      const seen = ahead < 210 || ahead > track.length - 25;
      if (t.kind === 'heart' || t.kind === 'gift') {
        const m = t.kind === 'heart' ? this.hearts : this.gifts;
        const i = t.kind === 'heart' ? h++ : g++;
        if (gone || !seen) {
          m.setMatrixAt(i, FAR);
          continue;
        }
        const p = track.point(t.s, t.u, t.v + Math.sin(time * 2.2 + t.s * 0.4) * 0.16, v);
        const grow = clamp((210 - ahead) / 25, 0, 1);
        const back = taken === undefined ? 1 : clamp((flown - taken - 5) * 2, 0, 1);
        const beat = t.kind === 'heart' ? 1.2 * (1 + 0.1 * Math.max(0, Math.sin(time * 5.2 - t.s * 0.12)) ** 6) : 1.25;
        const s = beat * grow * back;
        m.setMatrixAt(i, mx.compose(p, q.setFromAxisAngle(Y, time * 1.5 + t.s * 0.16), v2.set(s, s, s)));
      } else if (t.kind === 'ring') {
        track.at(t.s, f);
        track.point(t.s, t.u, t.v, v, f);
        q.setFromRotationMatrix(mx.makeBasis(v2.set(-f.rx, 0, -f.rz), new Vector3(f.ux, f.uy, f.uz), new Vector3(f.tx, f.ty, f.tz)));
        const hit = time - (this.ringAt.get(t.i) ?? -99);
        const s = (1 + 0.02 * Math.sin(time * 3 + t.i)) * (hit < 0.6 ? 1 + 0.35 * Math.sin((hit / 0.6) * Math.PI) : 1);
        this.rings.setMatrixAt(o++, mx.compose(v, q.multiply(q2.setFromAxisAngle(Z, time * 0.5 + t.i)), v2.set(s, s, s)));
      } else if (t.kind === 'storm' && seen) {
        const p = track.point(t.s, t.u, t.v, v);
        puffs.puff(p.x, p.y, p.z, t.r * 1.15, 1, gone ? 0.35 : 1, t.i * 1.37 + 0.31, 13);
      }
    }
    for (const m of [this.hearts, this.gifts, this.rings]) m.instanceMatrix.needsUpdate = true;
    race.puffs.forEach((p) => {
      const at = track.point(p.s, p.u, p.v, v);
      const on = clamp((p.until - flown) / 1.5, 0, 1) * clamp((flown - (p.until - 14)) * 3, 0, 1);
      puffs.puff(at.x, at.y, at.z, 2.5, 0.12, on, (p.s % 97) + 0.5, 9);
    });
    puffs.end();
    this.turning.forEach((w, i) => w.rotateZ(dt * (0.55 + (i % 3) * 0.12)));

    this.flying.forEach((m, i) => {
      const k = race.kisses[i];
      m.visible = !!k;
      if (!k) return;
      track.point(k.s, k.u, k.v + 0.4, m.position);
      m.rotation.y = time * 7;
      m.scale.setScalar(1.45 + 0.25 * Math.sin(time * 16));
      if (dt > 0 && Math.random() < dt * 38) this.bits.burst({ kind: 'heart', at: m.position, n: 1, spread: 0.25, size: 0.24, speed: 0.6, life: 0.9 });
    });
  }

  /** The camera flies too: close behind, a little calmer than the plane. */
  camera(dt: number): boolean {
    const { island, race, cam, planes } = this;
    const { me, track } = race;
    const camera = island.camera as PerspectiveCamera;
    const p = planes.me!;
    const { still } = island.world.setup;
    const tall = camera.aspect < 0.85;
    const t = this.now();
    const ease = (k: number) => 1 - Math.exp(-dt * k);
    cam.u += (me.u - cam.u) * ease(7);
    cam.v += (me.v - cam.v) * ease(6);
    const rush = still ? 0 : (me.boost > 0 ? 1 : 0) * 13 + clamp((me.speed - 25) / 12, 0, 1) * 5;
    cam.fov += ((tall ? 74 : 60) + rush - cam.fov) * ease(4);
    cam.near += ((me.boost > 0 ? 1.3 : 0) - cam.near) * ease(3);
    cam.shake = Math.max(0, cam.shake - dt * 1.5);
    const back = (tall ? 8.6 : 6.9) + cam.near;
    track.point(me.s - back, cam.u * 0.88, cam.v * 0.88 + 2.1, camera.position);
    track.point(me.s + 11, cam.u * 0.95, cam.v * 0.95 + (tall ? 0.2 : 0.6), v2);

    // Before the start a look at both planes, after the finish one all around mine.
    const intro = t < -90 ? 1 : clamp((-t - 0.7) / 2.2, 0, 1);
    if (intro > 0 && !still) {
      const k = intro * intro * (3 - 2 * intro);
      const mid = planes.you?.root.visible ? v.copy(p.at).add(planes.you.at).multiplyScalar(0.5) : v.copy(p.at);
      track.at(me.s, f);
      const a = Math.atan2(f.tx, f.tz) + Math.PI + k * 2.35 + (t < -90 ? this.time * 0.12 : 0);
      const d = 10.5 - k * 2.4;
      const eye = new Vector3(mid.x + Math.sin(a) * d, mid.y + 2.1 - k * 0.9, mid.z + Math.cos(a) * d);
      camera.position.lerp(eye, Math.min(1, k * 1.6));
      v2.lerp(mid.setY(mid.y + 0.5), Math.min(1, k * 1.6));
    }
    if (me.done !== null) {
      cam.round = Math.min(1, cam.round + dt / 2.4);
      const k = cam.round * cam.round * (3 - 2 * cam.round);
      const a = this.time * (still ? 0.05 : 0.32);
      const eye = v.set(p.at.x + Math.sin(a) * (tall ? 11 : 8.5), p.at.y + 1.9, p.at.z + Math.cos(a) * (tall ? 11 : 8.5));
      camera.position.lerp(eye, k);
      // Beside the card with the results: above it on an upright phone, left of it on a wide one.
      const aside = tall ? 0 : 2.1;
      v2.lerp(eye.set(p.at.x + Math.cos(a) * aside, p.at.y + (tall ? -2.9 : 0.3), p.at.z - Math.sin(a) * aside), k);
    }
    if (cam.shake > 0) {
      const s = cam.shake * cam.shake * 0.35;
      camera.position.x += Math.sin(this.time * 61) * s;
      camera.position.y += Math.sin(this.time * 73 + 1) * s;
    }
    track.at(me.s, f);
    const lean = still || me.done !== null || intro > 0 ? 0 : clamp(f.k * me.speed * 0.16, -0.16, 0.16) + me.du * 0.005;
    cam.roll += (lean - cam.roll) * ease(4);
    // Leaning right means that up tips to the right.
    camera.up.set(f.rx * Math.sin(cam.roll), Math.cos(cam.roll), f.rz * Math.sin(cam.roll));
    camera.lookAt(v2);
    camera.up.set(0, 1, 0);
    if (Math.abs(camera.fov - cam.fov) > 0.02) {
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
    }
    island.follow.at.copy(p.at);
    const o = planes.you;
    island.tag.on = !!o?.root.visible && t > 0;
    if (o) island.tag.at.copy(o.at).setY(o.at.y + (o.cat ? 1.5 : 2));
    return true;
  }

  private show(t: number, chased: boolean) {
    const { race, count, flash, hint, pick, kept } = this;
    const { me, you, track } = race;
    const { hud, match } = this.island.world;
    const part = (r: Racer) => Math.round(clamp(r.s / (track.length * LAPS), 0, 1) * 250) / 250;
    const alone = race.gap === null;
    const next: RaceHud = {
      count,
      start: match.startAt,
      place: alone || t < 0 ? 0 : race.place,
      lap: clamp(Math.floor(me.s / track.length) + 1, 1, LAPS),
      hearts: Math.min(FULL, me.hearts),
      item: me.item,
      shield: me.shield > 0,
      wake: me.wake > 0.5,
      chased,
      mine: part(me),
      theirs: alone || !you ? null : part(you),
      rival: alone && race.o.rival === 'you' ? null : race.o.rival,
      rose: this.rose,
      time: me.done,
      flash,
      hint,
      pick,
      done:
        me.done !== null && kept && t > me.done + 2.2
          ? { time: me.done, theirs: you?.done ?? null, place: alone && you?.done == null ? 0 : race.place, stars: starsFor(track.course, me.done), best: kept.best, record: kept.record }
          : null,
    };
    const key = JSON.stringify(next);
    if (key === this.said) return;
    this.said = key;
    hud.setState({ game: next });
  }

  dispose() {
    const { island, planes, root } = this;
    const { world } = island;
    for (const p of [planes.me, planes.you]) {
      if (!p) continue;
      p.loop?.stop();
      if (p.person) {
        p.root.remove(p.person.root);
        island.scene.add(p.person.root);
        p.person.act(null);
      }
      if (p.cat) {
        p.root.remove(p.cat.root);
        p.cat.dispose();
      }
    }
    island.land.makeWay(null);
    const { extra } = island.land;
    for (const l of this.lamps) extra.splice(extra.indexOf(l), 1);
    island.tag.on = false;
    island.scene.remove(root);
    // Models are shared and stay; only what was made for this race goes.
    root.traverse((o) => {
      if (o instanceof InstancedMesh) o.dispose();
      if (o instanceof Trail || o instanceof Rush || o instanceof Wind || o instanceof Bubble || o instanceof Puffs) o.dispose();
    });
    for (const p of [planes.me, planes.you]) if (p) scrap(p.disc);
    this.bits.dispose();
    this.paint.dispose();
    world.sound.drive(0);
    island.setAir(world.hud.getState().air, false);
    island.arrive();
  }
}
