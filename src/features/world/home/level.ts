import { Color, type Material, Mesh, type Object3D, PointLight, Scene, Vector3 } from 'three';
import { catalogItem } from '@/features/house/catalog/furniture';
import { pointInPolygon } from '@/features/house/model/geometry';
import { metaOf } from '@/features/house/model/derive';
import type { HouseDoc } from '@/features/house/model/types';
import type { Quality } from '@/features/house/scene/build';
import { LIGHTING, sunDirection } from '@/features/house/scene/lighting';
import { setGlow } from '@/features/house/scene/materials3d';
import { hasModel, loadModel, type Model } from '@/features/house/scene/models';
import { Flame } from '../engine/air';
import { inShadows, LAMPS, shared } from '../engine/gl';
import type { Sky } from '../engine/sky';
import { Still } from '../engine/still';
import type { Air } from '../hud';
import { angleDelta, clamp, type Point, random } from '../island/map';
import { type Body, Walker } from '../island/walk';
import { Follow } from '../levels/follow';
import { moodFor, seasonNow } from '../clock';
import { Walkabout } from '../levels/walkabout';
import type { Packet } from '../net/flow';
import type { BeastMove } from '../people/prowl';
import type { Pet, PetLook } from '../people/pet';
import type { Room, World } from '../world';
import { buildHouse, type Door } from './build';
import { Garden } from './garden';
import { floorOf, type Plan, planOf, roomOf, settleIn, storeyAt, viewOf } from './plan';

const INDOORS = 0.27;
const WOOD = /oak|walnut|wood|ash|parquet|herring|teak|bamboo|cedar/;
const SOFT = /rug|carpet|grass/;
const dir = new Vector3();
/** What the inside of the house tells its buttons. */
export type HomeState = { room: string | null; /** The storey's name, when there is more than one. */ level: string | null };

type Animal = { pet: Pet; at: Point; yaw: number; next: number; move: BeastMove };

/** Our own house, as we built it: one walks in, sits down, goes upstairs, and meets the other there. */
export class HomeRoom extends Walkabout implements Room {
  readonly where = 'home';
  private doors: Door[] = [];
  private lights: PointLight[] = [];
  private lit: number[] = [];
  private garden!: Garden;
  private house!: Object3D;
  private animals: Animal[] = [];
  private flames: Flame[] = [];
  private inside = 0;
  private clock = 0;
  private lampClock = 0;
  private air: Air;
  private loops: { set: (v: { gain?: number }) => void; stop: () => void }[] = [];
  private seen: HomeState = { room: null, level: null };
  private rnd = random(12);

  static async load(world: World, doc: HouseDoc): Promise<HomeRoom> {
    const { engine } = world;
    const plan = planOf(doc);
    const scene = new Scene();
    const [, meta] = metaOf(doc);
    // The late sun, from where it stands in the couple's own plan.
    const [sx, , sz] = sunDirection({ ...LIGHTING.golden, sunAzimuth: LIGHTING.golden.sunAzimuth + (meta.northDeg ?? 0) });
    const sky = engine.sky(scene, Math.atan2(sz, sx));
    const names = [...new Set(plan.storeys.flatMap((s) => s.info.items.map(([, it]) => catalogItem(it.cat)?.model)))].filter((m): m is string => hasModel(m) && !m.startsWith('pet-'));
    const [garden, shapes] = await Promise.all([
      Garden.load(engine, scene, plan, world.island!.land.wear),
      Promise.all(names.map(async (n) => [n, await loadModel(n)] as const)),
      sky.set(moodFor(world.hud.getState().air), true),
    ]);
    const room = new HomeRoom(world, scene, sky, plan);
    room.garden = garden;
    room.furnish(new Map(shapes.filter((s): s is [string, Model] => !!s[1])));
    room.settle();
    return room;
  }

  private constructor(
    world: World,
    scene: Scene,
    sky: Sky,
    readonly plan: Plan,
  ) {
    super(world, scene, sky);
    this.air = world.hud.getState().air;
  }

  private furnish(shapes: ReadonlyMap<string, Model>) {
    const { world, plan, scene } = this;
    const { tier } = world.engine.quality;
    const q: Quality = tier >= 2 ? 'high' : tier === 1 ? 'medium' : 'low';
    const { root, doors } = buildHouse(plan, q, shapes);
    scene.add(root);
    this.house = root;
    this.doors = doors;
    // Always the same number of lamps: another number would mean preparing every surface again.
    for (let i = 0; i < [2, 3, 5, 6][tier]; i++) {
      const l = new PointLight('#FFC48A', 0, 7, 2);
      this.lights.push(l);
      this.lit.push(-1);
      scene.add(l);
    }
    for (const { info, y } of plan.storeys)
      for (const [id, it] of info.items) {
        const c = catalogItem(it.cat);
        if (it.cat === 'fire-pit') {
          const f = new Flame(new Vector3(it.pos[0], y + it.pos[1] + 0.3, it.pos[2]), 0.6, 0.6, id.length);
          this.flames.push(f);
          scene.add(f);
        }
        if (!c?.pet) continue;
        const look = lookOfPet(it.cat, it.mats?.coat?.mat ?? c.slots.coat);
        const pet = world.pet(look, this.animals.length + 5);
        pet.root.position.set(it.pos[0], y + it.pos[1], it.pos[2]);
        pet.root.rotation.y = it.rot;
        scene.add(pet.root);
        this.animals.push({ pet, at: { x: it.pos[0], z: it.pos[2] }, yaw: it.rot, next: 0, move: 'sit' });
      }
    this.seats = plan.seats;
    this.spots = plan.spots;
    this.walker = new Walker({ blocks: [], seats: plan.seats, floor: (x, z, y) => floorOf(plan, x, z, y), settle: (to, from, y) => settleIn(plan, to, from, y) });
    this.follow = new Follow(
      this.camera,
      (x, z) => floorOf(plan, x, z, this.walker.me.y),
      [],
      (at, d, far) => viewOf(plan, [at.x, at.y, at.z], [d.x, d.y, d.z], far),
    );
    this.follow.want = this.follow.dist = 3.4;
    this.follow.rest = this.follow.pitch = 0.16;
    this.camera.near = 0.06;
    this.people();
    const s = plan.start;
    const side = world.link.leads ? -0.45 : 0.45;
    const from = { x: s.x + Math.cos(s.yaw) * side, z: s.z - Math.sin(s.yaw) * side };
    this.walker.arrive({ ...settleIn(plan, from, from, s.y), y: s.y, yaw: s.yaw });
    this.follow.yaw = s.yaw;
    this.follow.jump();
    world.sound.prepare(['wood', 'stone', 'grass', 'sand', 'lever', 'lock', 'slide']);
    this.loops = [world.sound.loop('leaves', { gain: 0.12 }), world.sound.loop('crickets', { gain: 0 })];
    this.music();
    world.hud.setState({ game: this.seen });
  }

  /** Phones draw the shadows of walls, furniture and trees once; doors, animals and the two of us cast theirs in every picture. */
  private settle() {
    const { gl, quality } = this.world.engine;
    if (quality.tier >= 2) return;
    const still = new Still(gl, quality.tier ? 2048 : 1536);
    still.adopt(
      this.house,
      this.doors.map((d) => d.root),
    );
    still.adopt(this.garden.root, this.garden.moving);
    this.house.traverse((o) => {
      if (o instanceof Mesh) [o.material as Material | Material[]].flat().forEach(inShadows);
    });
    this.sky.keep(still);
    this.sky.near = true;
  }

  floor(x: number, z: number, y: number) {
    return floorOf(this.plan, x, z, y);
  }
  protected music() {
    const { walker, world } = this;
    const dancing = [walker?.me, walker?.you].some((b) => b?.act === 'dance');
    world.sound.score(walker?.pair === 'slow' || this.sky.name === 'night' ? 'night' : dancing ? 'dance' : 'island');
  }
  protected step(b: Body, force: number) {
    const st = storeyAt(this.plan, b.y);
    const room = st && roomOf(st, b);
    const mat = room ? (room.tag?.floor.mat ?? 'oak-natural') : (st?.info.areas.find(([, a]) => a.kind !== 'pool' && pointInPolygon([b.x, b.z], a.poly))?.[1].finish.mat ?? 'grass');
    const name = mat === 'grass' ? 'grass' : WOOD.test(mat) ? 'wood' : SOFT.test(mat) ? 'sand' : 'stone';
    this.world.sound.play(name, { at: { x: b.x, y: b.y, z: b.z }, gain: 0.08 + 0.22 * force, reach: 5 });
  }

  /** Up or down the stairs. */
  climb(index: number) {
    const c = this.plan.climbs[index];
    if (!c) return;
    const now = storeyAt(this.plan, this.walker.me.y)?.index ?? 0;
    const [to, on] = now === c.from ? [c.top, c.to] : [c.foot, c.from];
    this.world.sound.play('wood', { gain: 0.35 });
    [0.16, 0.32, 0.48].forEach((d) => this.world.sound.play('wood', { gain: 0.3, delay: d, rate: 1 + d * 0.2 }));
    this.go({ x: to.x, z: to.z, y: this.plan.storeys[on].y, yaw: now === c.from ? to.yaw : to.yaw + Math.PI });
  }

  setAir(air: Air) {
    this.air = air;
    const m = moodFor(air);
    if (m !== this.sky.name) void this.sky.set(m).catch(() => undefined);
    this.music();
  }
  hear(p: Packet) {
    if (this.meet(p)) return;
    if (p.k === 'pet' || p.k === 'petdo' || p.k === 'petn') this.world.island?.hear(p);
  }
  here(v: boolean) {
    this.partner(v);
  }

  update(dt: number, time: number) {
    const { walker, world, plan, follow, camera } = this;
    this.due(time);
    this.steer(true);
    // Nobody runs between chairs.
    walker.boost = this.follow.open > 5 ? 0.62 : 0.9;
    this.follows(dt);
    walker.update(dt);
    this.place(dt);
    const first = this.clock === 0;
    for (const d of this.doors) d.update(dt, [walker.me, walker.you], world.sound, first);
    this.tell(dt);
    const st = storeyAt(plan, walker.me.y);
    const room = st ? roomOf(st, walker.me) : null;
    const roofed = !!room && room.tag?.ceiling !== false;
    follow.open += ((roofed ? 11 : 0) - follow.open) * (1 - Math.exp(-dt * 3));
    const far = roofed ? 2.6 : 3.9;
    if (Math.abs(follow.want - far) > 1.6) follow.want += (far - follow.want) * (1 - Math.exp(-dt * 1.5));
    const focus = this.chase(dt, time);
    // The light follows the eye, which may still be outside.
    const above = st ? roomOf(st, camera.position) : null;
    const shade = !!above && above.tag?.ceiling !== false && camera.position.y < (st?.y ?? 0) + (st?.top ?? 3);
    // So close that I would only see my own hair.
    this.me.root.visible = camera.position.distanceTo(focus) > 0.62;

    // The eye gets used to the shade of a room.
    this.inside += ((shade ? 1 : 0) - this.inside) * (1 - Math.exp(-dt * 3.2));
    const { night } = this.sky.mood;
    const k = this.inside;
    this.scene.environmentIntensity = this.sky.mood.sky * (1 - (1 - INDOORS) * k);
    world.engine.post.exposure = 1 + k * (0.5 + 0.3 * night);
    const glow = clamp(0.35 + 0.65 * k * 0.6 + shared.uGlow.value, 0, 1.3);
    setGlow(0.35 + glow * 1.5);
    this.lamps(dt, time, glow);
    // Doors and animals may be anywhere around.
    shared.uMovers.value[3].w = 500;
    for (let i = 0; i < LAMPS; i++) shared.uLampPos.value[i].set(0, -999, 0, 1);
    this.pets(dt, time);
    this.garden.update(camera.position, focus, { night, inside: k, weather: this.air.weather, winter: (this.air.season === 'auto' ? seasonNow() : this.air.season) === 'winter' });
    this.loops[0].set({ gain: (0.14 - 0.1 * k) * (1 - night * 0.5) });
    this.loops[1].set({ gain: night * (0.12 - 0.08 * k) });
    this.bits.update(dt);
    this.clock += dt;
    if (this.clock < 0.1 && !first) return;
    this.clock = 1e-6;
    this.notice();
    const next: HomeState = { room: room?.tag?.name ?? null, level: plan.storeys.length > 1 && room ? (st?.info.level.name ?? null) : null };
    if (next.room !== this.seen.room || next.level !== this.seen.level) {
      this.seen = next;
      world.hud.setState({ game: next });
    }
  }

  /** The nearest lamps really light the room; when I walk on, one fades out before another begins. */
  private lamps(dt: number, time: number, glow: number) {
    const { plan, walker, lights, lit } = this;
    this.lampClock -= dt;
    if (this.lampClock < 0) {
      this.lampClock = 0.25;
      const { x, z, y } = walker.me;
      const want = plan.lamps
        .map((l, i) => ({ i, d: Math.hypot(l.at[0] - x, l.at[2] - z) + Math.abs(l.at[1] - y - 1.4) * 2 }))
        .sort((a, b) => a.d - b.d)
        .slice(0, lights.length)
        .map((l) => l.i);
      const free = want.filter((i) => !lit.includes(i));
      lit.forEach((i, n) => {
        if (want.includes(i)) return;
        if (lights[n].intensity < 0.02) {
          lit[n] = free.shift() ?? -1;
          if (lit[n] >= 0) lights[n].position.set(...plan.lamps[lit[n]].at);
        }
      });
      this.want = new Set(want);
    }
    lights.forEach((l, n) => {
      const lamp = plan.lamps[lit[n]];
      const on = lamp && this.want.has(lit[n]);
      const flick = lamp?.kind === 'fire' ? 0.8 + 0.12 * Math.sin(time * 11 + n) + 0.08 * Math.sin(time * 17.3) : 1;
      const to = on ? 2.3 * glow * flick : 0;
      l.intensity += (to - l.intensity) * (1 - Math.exp(-dt * 7));
    });
  }
  private want = new Set<number>();

  /** Those who live here rest, wash, and look up when someone comes. */
  private pets(dt: number, time: number) {
    const { me, you } = this.walker;
    for (const a of this.animals) {
      const near = [me, you]
        .filter((b): b is Body => !!b && Math.abs(b.y - a.pet.root.position.y) < 1.2 && Math.hypot(b.x - a.at.x, b.z - a.at.z) < 2.6)
        .sort((p, q) => Math.hypot(p.x - a.at.x, p.z - a.at.z) - Math.hypot(q.x - a.at.x, q.z - a.at.z))[0];
      if (time > a.next) {
        a.next = time + 7 + this.rnd() * 9;
        const calm: BeastMove[] = near ? ['sit', 'sit', 'happy'] : ['lie', 'sleep', 'sit', 'groom'];
        a.move = calm[Math.floor(this.rnd() * calm.length)];
      }
      if (near && (a.move === 'sleep' || a.move === 'lie') && a.next - time > 1) a.next = time + 0.4;
      if (near && a.move !== 'sleep') {
        const to = Math.atan2(near.x - a.at.x, near.z - a.at.z);
        const turn = angleDelta(a.pet.root.rotation.y, to);
        if (Math.abs(turn) > 0.7) a.pet.root.rotation.y += turn * (1 - Math.exp(-dt * 1.6));
      }
      a.pet.act(a.move);
      a.pet.update(dt, { speed: 0, look: near ? dir.set(near.x, near.y + 1.3, near.z) : null });
    }
  }

  dispose() {
    for (const l of this.loops) l.stop();
    setGlow(0.25);
    this.world.engine.post.exposure = 1;
    for (const a of this.animals) a.pet.dispose();
    for (const f of this.flames) f.material.dispose();
    this.world.hud.setState({ game: null });
    this.rest();
    // The finishes are kept on the shelf for the next visit; only the shapes go.
    this.scene.traverse((o) => (o as unknown as { geometry?: { dispose(): void } }).geometry?.dispose());
  }
}

/** The animals of the plan, as the real ones they look most like. */
function lookOfPet(cat: string, coat: string): PetLook {
  const dog = cat === 'pet-dog';
  const pick = dog
    ? ([
        [/black|dark|grey/, 'husky'],
        [/choco|brown/, 'choco'],
        [/white|cream/, 'cream'],
        [/spot/, 'spots'],
      ] as const)
    : ([
        [/black|dark/, 'black'],
        [/grey|gray/, 'grey'],
        [/white|cream/, 'siamese'],
        [/calico/, 'calico'],
      ] as const);
  const c = new Color(dog ? '#7a2b2b' : '#2f5d62');
  return { kind: dog ? 'dog' : 'cat', coat: pick.find(([re]) => re.test(coat))?.[1] ?? (dog ? 'golden' : 'ginger'), collar: [c.r, c.g, c.b] };
}
