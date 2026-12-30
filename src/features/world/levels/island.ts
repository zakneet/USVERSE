import { Matrix4, type Object3D, Quaternion, Scene, Vector3 } from 'three';
import { Ambience } from '../audio/ambience';
import { shared } from '../engine/gl';
import { Still } from '../engine/still';
import { moodFor, seasonNow } from '../clock';
import type { Sky } from '../engine/sky';
import type { Air, Session } from '../hud';
import {
  ahead,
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
  seatsFor,
  type Spot,
  spotsFor,
  STAGE,
  SUNSET,
  SWING,
  TOWER,
} from '../island/map';
import { Fireworks } from '../island/fireworks';
import { Front } from '../island/front';
import { Scenery } from '../island/scenery';
import { type Body, Walker } from '../island/walk';
import type { Packet } from '../net/flow';
import { Easel } from '../draw/easel';
import { Keepsakes } from '../memories/keepsakes';
import { Companion } from '../pet/companion';
import type { Pet, PetLook } from '../people/pet';
import type { World } from '../world';
import type { View } from '../front/view';
import { startMode } from './modes';
import { Perch } from './perch';
import { Follow, type Tall } from './follow';
import { Walkabout } from './walkabout';

const v = new Vector3();
const v2 = new Vector3();
const look = new Matrix4();
const turn = new Quaternion();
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
  /** Nobody walks, but we are in the picture where the mode has put us. */
  sits?: boolean;
  /** Slow enough for the sharpest picture. */
  restful?: boolean;
  dispose(): void;
}

const TALL: Tall[] = [
  ...[-1.6, 0.4, 2.0].flatMap((d) => [-2.4, 0, 2.4].map((s) => ({ ...ahead(HOUSE, d, s), r: 1.7, top: groundHeight(HOUSE.x, HOUSE.z) + 5.4 }))),
  ...[-2.2, -0.4, 1.4].flatMap((d) => [-2.9, 0, 2.9].map((s) => ({ ...ahead(PIZZERIA, d, s), r: 1.7, top: groundHeight(PIZZERIA.x, PIZZERIA.z) + 5.6 }))),
  { x: TOWER.x, z: TOWER.z, r: 2.6, top: groundHeight(TOWER.x, TOWER.z) + 11 },
  { ...LOVE_TREE, r: 0.7, top: groundHeight(LOVE_TREE.x, LOVE_TREE.z) + 3.2 },
];

export class Island extends Walkabout {
  readonly where = 'island';
  readonly easel: Easel;
  readonly fireworks: Fireworks;
  mode: Mode | null = null;
  /** The animal we raise together, once there is one. */
  pet: Companion | null = null;
  /** One that is being looked at before it moves in. */
  private guest: Pet | null = null;
  /** Our places, each with its photo in a frame. */
  keep: Keepsakes | null = null;
  /** The numbers and the mailbox in front of the swing. */
  front: Front | null = null;
  /** The photo we are looking at, and how close we already are. */
  private gaze: number | null = null;
  private gazed = 0;
  private near = 0;
  private air: Air;
  private ambience: Ambience;
  private clock = 0;
  private swingK = 0;

  static async load(world: World, step: (v: number) => void) {
    const scene = new Scene();
    const sky = world.engine.sky(scene, SUNSET);
    const air = world.hud.getState().air;
    const [land] = await Promise.all([Scenery.load(world.engine, scene, world.setup.has, step), sky.set(moodFor(air), true)]);
    const island = new Island(world, scene, sky, land);
    [island.keep, island.front] = await Promise.all([Keepsakes.load(island, world.setup.places), Front.load(scene, land, world.engine.quality.detail, world.setup.has, world.setup.days)]);
    const { quality, gl } = world.engine;
    if (quality.tier < 2) {
      // Phones draw the shadows of houses and trees once; the moving ones stay close to us.
      const still = new Still(gl, quality.tier ? 2048 : 1536);
      still.adopt(scene, land.moving);
      sky.keep(still);
    }
    return island;
  }

  private constructor(
    world: World,
    scene: Scene,
    sky: Sky,
    readonly land: Scenery,
  ) {
    super(world, scene, sky);
    this.air = world.hud.getState().air;
    this.ambience = new Ambience(world.sound, world.setup.has.has('pond'));
    this.easel = new Easel(scene);
    this.fireworks = new Fireworks(world, scene, this.bits);
    this.setAir(this.air, true);
  }

  /** Puts the two of us in, once our models are there. */
  settle() {
    const { world } = this;
    const { has, places } = world.setup;
    this.seats = seatsFor();
    this.spots = spotsFor(places.length);
    this.walker = new Walker({ blocks: obstacles(has, places.length), seats: this.seats, floor: (x, z) => floorHeight(x, z) });
    const kept = MEMORIES.slice(0, places.length).map((p) => ({ x: p.x, z: p.z, r: 0.8, top: floorHeight(p.x, p.z) + 2.5 }));
    this.follow = new Follow(this.camera, floorHeight, [...TALL, ...kept]);
    this.people();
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

  /** The picture behind the first screens of the app; null when we walk about again, next to the swing. */
  stage(view: View | null, how?: 'cut' | 'glide' | 'fly') {
    if (view) {
      if (!(this.mode instanceof Perch)) {
        this.mode?.dispose();
        this.mode = new Perch(this);
        this.world.sound.score(null);
      }
      (this.mode as Perch).show(view, how);
      return;
    }
    if (!(this.mode instanceof Perch)) return;
    this.mode.dispose();
    this.mode = null;
    this.walker.arrive({ ...ahead(SWING, 2.1, this.world.link.leads ? -0.7 : 0.7), yaw: SWING.yaw });
    this.follow.yaw = SWING.yaw + Math.PI * 0.94;
    this.follow.pitch = 0.17;
    this.follow.jump();
    this.world.sound.score(this.tune());
  }
  get perch() {
    return this.mode instanceof Perch ? this.mode : null;
  }
  seat(id: string) {
    return this.seats.find((s) => s.id === id)!;
  }

  /** Coming out of the house. */
  atDoor() {
    this.walker.arrive({ ...ahead(HOUSE, 5.2, this.world.link.leads ? -0.5 : 0.5), yaw: HOUSE.yaw });
    this.follow.yaw = HOUSE.yaw + Math.PI * 0.92;
    this.follow.jump();
    this.world.sound.score(this.tune());
  }

  // ─────────── sky and weather
  setAir(air: Air, atOnce: boolean) {
    const ok = ['golden', 'real', 'day', 'dusk', 'night'].includes(air.sky) && ['auto', 'spring', 'summer', 'autumn', 'winter'].includes(air.season) && ['clear', 'rain', 'snow'].includes(air.weather);
    if (!ok) return;
    this.air = { sky: air.sky, season: air.season, weather: air.weather };
    this.world.hud.setState({ air: this.air });
    this.land.setSeason(air.season === 'auto' ? seasonNow() : air.season);
    this.sky.still?.stale();
    this.land.setWeather(air.weather, atOnce);
    if (!atOnce) this.turnSky();
    this.world.hud.setState({ night: moodFor(this.air) === 'night' });
  }
  turnSky() {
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
  override partner(here: boolean) {
    super.partner(here);
    this.mode?.here?.(here);
    this.pet?.partner(here);
  }
  hear(p: Packet) {
    if (this.meet(p)) return;
    if (p.k === 'boom') return this.fireworks.fire(Number(p.s), this.camera);
    if (p.k === 'pet' || p.k === 'petdo' || p.k === 'petn') return this.pet?.hear(p);
    this.mode?.hear?.(p);
  }

  /** Sends a firework up for both of us. */
  rocket() {
    if (this.time - this.shot < 0.3) return;
    this.shot = this.time;
    const s = Math.floor(Math.random() * 2 ** 31);
    this.fireworks.fire(s, this.camera);
    this.world.link.send({ k: 'boom', s });
  }
  private shot = 0;
  protected override get skyward() {
    return this.fireworks.on;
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
  posed() {
    return this.mode instanceof Perch;
  }
  restful(dt: number) {
    if (this.mode?.restful) return true;
    return !this.mode && super.restful(dt);
  }
  floor(x: number, z: number) {
    return floorHeight(x, z);
  }
  protected music() {
    this.world.sound.score(this.tune());
  }
  protected step(b: Body, force: number) {
    const { sound } = this.world;
    const c = cover(b.x, b.z);
    const wood = floorHeight(b.x, b.z) > groundHeight(b.x, b.z) + 0.03 || dist(b, STAGE) < 3.6;
    const name = wood ? 'wood' : shared.uSnow.value > 0.6 && c.path < 0.8 ? 'snowstep' : c.cobble > 0.5 || c.rock > 0.6 ? 'stone' : c.path > 0.45 || c.sand > 0.5 ? 'sand' : 'grass';
    sound.play(name, { at: { x: b.x, y: b.y, z: b.z }, gain: 0.1 + 0.26 * force, reach: 5 });
    if (b.speed > 3.4 && (name === 'sand' || name === 'snowstep'))
      this.bits.burst({ kind: 'dust', at: { x: b.x, y: b.y + 0.04, z: b.z }, n: 1, size: 0.12, color: name === 'sand' ? [0.62, 0.5, 0.38] : [0.9, 0.93, 1] });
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
    this.mode = await startMode(this, s);
  }

  // ─────────── every picture
  update(dt: number, time: number) {
    const { world, walker, follow } = this;
    const walks = !this.mode || this.mode.walks;
    const seen = walks || !!this.mode?.sits;
    this.due(time);
    this.steer(walks);
    this.follows(dt);
    walker.update(dt);
    if (seen) {
      this.swingBy(dt);
      this.place(dt);
    }
    this.mode?.update(dt, time);
    this.movers();
    this.keep?.light(this.world.engine.post.exposure);
    this.pet?.update(dt, time, walks);

    this.tell(dt);
    this.look(dt, time);
    this.front?.update(dt, time);
    this.fireworks.update(dt, time, this.camera);
    this.bits.update(dt);
    this.land.update(dt, time, this.camera.position, follow.at, this.sky.mood.night);
    this.ambience.update(dt, {
      night: this.sky.mood.night,
      rain: this.air.weather === 'rain',
      snow: this.air.weather === 'snow',
      cold: this.land.season === 'winter',
      ear: this.camera.position,
      quiet: !!this.perch,
    });
    this.clock -= dt;
    if (this.clock < 0) {
      this.clock = 0.1;
      this.notice(!!this.pet && !this.mode && dist(this.pet.at, walker.me) < 4);
      if (this.air.sky === 'real' && time % 30 < 0.1) this.turnSky();
    }
  }

  thin(part: number) {
    this.land.thin(part);
  }

  /** Says where something moves: only there the moving shadows are looked up. */
  private movers() {
    const [a, b, c, d] = shared.uMovers.value;
    const put = (m: typeof a, o: Object3D | null | undefined, up: number, r: number) => (o?.visible ? m.set(o.position.x, o.position.y + up, o.position.z, r) : m.set(0, -999, 0, 0));
    put(a, this.me?.root, 0.9, 1.35);
    put(b, this.you?.root, 0.9, 1.35);
    put(c, this.guest?.root ?? this.pet?.pet.root, 0.3, 0.8);
    put(d, this.land.swing, ROPE / 2, ROPE * 0.62);
    // A game may bring anything, also far away.
    this.sky.near = !this.mode || this.mode instanceof Perch;
    if (!this.sky.near) d.w = 500;
  }

  /** The swing goes by itself as long as someone sits on it; the same on both phones. */
  private swingBy(dt: number) {
    const s = this.land.swing;
    const on = [this.walker.me.seat, this.walker.you?.seat].some((x) => x?.startsWith('swing'));
    this.swingK += ((on ? 0.36 : 0.02) - this.swingK) * (1 - Math.exp(-dt * (on ? 0.6 : 0.8)));
    const a = this.swingK * Math.sin((this.world.link.now() % 4000) * ((Math.PI * 2) / 3.4));
    const y0 = groundHeight(SWING.x, SWING.z) + 0.5;
    const out = Math.sin(a) * ROPE;
    s.position.set(SWING.x + Math.sin(SWING.yaw) * out, y0 + ROPE * (1 - Math.cos(a)), SWING.z + Math.cos(SWING.yaw) * out);
    s.rotation.set(-a, SWING.yaw, 0, 'YXZ');
    s.updateMatrixWorld();
  }
  protected override ride(at: Vector3, seat: string) {
    const s = this.land.swing;
    if (!seat.startsWith('swing')) return;
    // Feet hang half a metre below the seat.
    v.set(seat.endsWith('a') ? -0.34 : 0.34, -0.5, 0).applyMatrix4(s.matrixWorld);
    at.copy(v);
  }

  private look(dt: number, time: number) {
    const { walker, me } = this;
    const { input } = this.world;
    shared.uSee.value.w = 0;
    if (this.mode?.camera?.(dt)) return;
    if (this.guest) return this.show(this.guest, dt, time);
    if (this.gaze !== null && (Math.hypot(input.way.x, input.way.y) > 0.3 || walker.me.speed > 0.8 || this.mode)) this.gazeAt(null);
    const focus = this.chase(dt, time);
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

  protected override within(p: Point) {
    return Math.hypot(p.x, p.z) <= 40 || dist(p, DOCK) <= PIER.to;
  }
  protected override get busy() {
    return !!this.mode;
  }
  protected override came(s: Spot) {
    if (s.kind !== 'memory') return;
    const f = this.keep?.frames[s.index ?? -1];
    if (f) this.bits.burst({ kind: 'heart', at: f.at, n: 5, spread: 0.3, size: 0.07 });
    this.world.sound.play('heart', { gain: 0.2 });
  }

  dispose() {
    this.mode?.dispose();
    this.pet?.dispose();
    if (this.guest) this.tryPet(null);
    this.ambience.dispose();
    this.easel.dispose();
    this.fireworks.dispose();
    this.keep?.dispose();
    this.rest();
    this.scene.traverse((o) => {
      const m = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void } };
      m.geometry?.dispose();
      m.material?.dispose?.();
    });
  }
}
