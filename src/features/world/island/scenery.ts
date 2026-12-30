import { type BufferGeometry, Group, InstancedMesh, type Material, Matrix4, Mesh, type MeshDepthMaterial, type MeshStandardMaterial, type Object3D, Quaternion, type Scene, Vector3 } from 'three';
import type { UnlockKey } from '@/features/universe/progress';
import { clouds, Flame, halos, Motes, Plume } from '../engine/air';
import type { Engine } from '../engine/engine';
import { shared, LAMPS } from '../engine/gl';
import { Grass } from '../engine/grass';
import { leafSheet, type LeafSheet } from '../engine/leaves';
import { type Mesh3, models } from '../engine/models';
import { LAYERS, leafDepth, leafMaterial, surfaceMaterial, uBare, uSeason, uTurn } from '../engine/surfaces';
import { pool, stream, waterfall, waterMaterial } from '../engine/water';
import {
  ahead,
  BROOK,
  brookDistance,
  CAFE,
  CAMPFIRE,
  cover,
  DOCK,
  edgeAt,
  groundHeight,
  HOUSE,
  LANTERNS,
  LOVE_TREE,
  noise,
  pathDistance,
  PIZZERIA,
  PLANTS,
  type PlantKind,
  PLAZA,
  type Point,
  POND,
  POND_LEVEL,
  random,
  STAGE,
  SWING,
  TOWER,
} from './map';
import { groundMaps, HALF, terrain } from './terrain';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Weather = 'clear' | 'rain' | 'snow';
export type Lamp = { at: Vector3; color: [number, number, number]; reach: number; power: number; /** Fire burns by day too, and flickers. */ fire?: boolean };

/** Leaves of the sheet and the two materials almost everything wears. */
export type Wardrobe = { solid: MeshStandardMaterial; leaf: MeshStandardMaterial; leafShade: MeshDepthMaterial; sheet: LeafSheet };
export async function wardrobe(engine: Engine): Promise<Wardrobe> {
  const sheet = await leafSheet(engine.gl, engine.quality.detail);
  return { solid: surfaceMaterial(engine.surfaces, { outside: true }), leaf: leafMaterial(engine.surfaces, sheet), leafShade: leafDepth(sheet.map), sheet };
}

/** Puts a model in a branch of the scene, leaves included. */
export function place(root: Object3D, m: Mesh3, w: Wardrobe, at?: { x?: number; y?: number; z?: number; yaw?: number; scale?: number }) {
  const g = new Group();
  for (const [geo, mat] of [
    [m.solid, w.solid],
    [m.cards, w.leaf],
  ] as const) {
    if (!geo) continue;
    const o = new Mesh(geo, mat);
    o.matrixAutoUpdate = false;
    o.castShadow = o.receiveShadow = true;
    if (mat === w.leaf) o.customDepthMaterial = w.leafShade;
    g.add(o);
  }
  g.position.set(at?.x ?? 0, at?.y ?? 0, at?.z ?? 0);
  g.rotation.y = at?.yaw ?? 0;
  g.scale.setScalar(at?.scale ?? 1);
  root.add(g);
  return g;
}

const UP = new Vector3(0, 1, 0);
const FEW = 24;
const PLOT = 17;
/** The same model in many places. */
export function many(root: Object3D, m: Mesh3, w: Wardrobe, at: { x: number; y: number; z: number; yaw: number; scale: number }[], shadow = true, plot = false) {
  if (!at.length) return;
  // Many of them stand in groups, so that those behind us are left out.
  if (!plot && at.length > FEW) {
    const groups = new Map<string, typeof at>();
    for (const p of at) {
      const k = `${Math.floor(p.x / PLOT + 0.5)} ${Math.floor(p.z / PLOT + 0.5)}`;
      const g = groups.get(k);
      if (g) g.push(p);
      else groups.set(k, [p]);
    }
    if (groups.size > 1) {
      for (const g of groups.values()) many(root, m, w, g, shadow, true);
      return;
    }
  }
  const put = (geo: BufferGeometry, mat: Material) => {
    const o = new InstancedMesh(geo, mat, at.length);
    const mx = new Matrix4();
    const q = new Quaternion();
    at.forEach((p, i) => o.setMatrixAt(i, mx.compose(new Vector3(p.x, p.y, p.z), q.setFromAxisAngle(UP, p.yaw), new Vector3(p.scale, p.scale, p.scale))));
    o.matrixAutoUpdate = false;
    o.castShadow = shadow;
    o.receiveShadow = true;
    if (mat === w.leaf) o.customDepthMaterial = w.leafShade;
    o.computeBoundingSphere();
    root.add(o);
  };
  if (m.solid) put(m.solid, w.solid);
  if (m.cards) put(m.cards, w.leaf);
}

const WARM: [number, number, number] = [1, 0.62, 0.28];

/** The island as one sees it: ground, plants, houses, water, air. What moves with us lives elsewhere. */
export class Scenery {
  readonly root = new Group();
  readonly lamps: Lamp[] = [];
  season: Season = 'summer';
  weather: Weather = 'clear';
  private pollen: Motes;
  private flies: Motes;
  private petals: Motes;
  private rain: Motes;
  private snow: Motes;
  private wet = 0;
  private white = 0;
  private lampClock = 0;
  private drift: { o: Object3D; y: number; k: number }[] = [];
  private balloons: { o: Object3D; r: number; y: number; k: number }[] = [];
  private grass: Grass;
  private ground: ReturnType<typeof terrain>;
  private lit: Lamp[] = [];

  static async load(engine: Engine, scene: Scene, has: ReadonlySet<UnlockKey>, step: (done: number) => void = () => undefined) {
    const { detail } = engine.quality;
    let n = 0;
    const total = LAYERS.length * 2 + 4;
    const tick = () => step(++n / total);
    const load = <T>(p: Promise<T>) => p.then((v) => (tick(), v));
    const [areas, plants, cliffs, w] = await Promise.all([
      load(models('areas', detail)),
      load(models('plants', detail)),
      load(models('cliffs', detail)),
      load(wardrobe(engine)),
      engine.surfaces.load(
        LAYERS.map((l) => l.name),
        tick,
      ),
    ]);
    return new Scenery(engine, scene, has, areas, plants, cliffs, w);
  }

  private constructor(
    engine: Engine,
    scene: Scene,
    has: ReadonlySet<UnlockKey>,
    areas: Awaited<ReturnType<typeof models>>,
    plants: Awaited<ReturnType<typeof models>>,
    cliffs: Awaited<ReturnType<typeof models>>,
    readonly wear: Wardrobe,
  ) {
    const { root } = this;
    const { quality, surfaces } = engine;
    const w = wear;
    const rnd = random(77);
    const high = quality.tier >= 2;
    scene.add(root);

    const pond = has.has('pond');
    const maps = groundMaps(high ? 512 : 256);
    this.ground = terrain(surfaces, maps, POND_LEVEL, high ? 120 : 70, high ? 280 : 160);
    root.add(this.ground.mesh);
    this.grass = new Grass(surfaces, w.sheet.map, maps.field, HALF, quality.grass, POND_LEVEL, random(5));
    root.add(this.grass);
    place(root, cliffs.get('cliff'), w).traverse((o) => (o.castShadow = false));

    for (const name of ['house', 'pizzeria', 'tower', 'dock', 'stage', 'camp', 'plaza', 'bridge', 'hill', 'cafe']) place(root, areas.get(name), w);
    if (has.has('lanterns')) place(root, areas.get('lanterns'), w);

    // ── plants
    const stand = (kind: PlantKind[], dy = -0.03) => PLANTS.filter((p) => kind.includes(p.kind)).map((p) => ({ x: p.x, y: groundHeight(p.x, p.z) + dy, z: p.z, yaw: p.yaw, scale: p.scale }));
    const oaks = stand(['oak']);
    many(
      root,
      plants.get('oak'),
      w,
      oaks.filter((_, i) => i % 2 === 0),
    );
    many(
      root,
      plants.get('oakB'),
      w,
      oaks.filter((_, i) => i % 2 === 1),
    );
    many(root, plants.get('olive'), w, stand(['olive']));
    many(root, plants.get('cypress'), w, stand(['cypress']));
    const bushes = stand(['bush']);
    many(
      root,
      plants.get('bush'),
      w,
      bushes.filter((_, i) => i % 3 !== 0),
      high,
    );
    many(
      root,
      plants.get('bushRose'),
      w,
      bushes.filter((_, i) => i % 3 === 0),
      high,
    );
    many(root, plants.get('boulder'), w, stand(['boulder'], -0.12));
    many(root, plants.get('rock'), w, stand(['rock'], -0.06), high);
    // Our tree and its swing are there from the first day; the blossom comes with the second level.
    const tree = plants.get('lovetree');
    const blooms = has.has('tree');
    place(root, blooms ? tree : { solid: tree.solid, cards: null }, w, { x: LOVE_TREE.x, y: groundHeight(LOVE_TREE.x, LOVE_TREE.z), z: LOVE_TREE.z });
    this.swing = place(root, plants.get('swing'), w, { x: SWING.x, y: groundHeight(SWING.x, SWING.z) + 0.5, z: SWING.z, yaw: SWING.yaw });

    // Wild flowers grow in patches, lavender on the dry side.
    type Clump = { x: number; y: number; z: number; yaw: number; scale: number };
    const beds: Record<'lavender' | 'daisy' | 'poppy' | 'fern', Clump[]> = { lavender: [], daisy: [], poppy: [], fern: [] };
    const want = Math.round((has.has('flowers') ? 1100 : 220) * quality.leaves);
    for (let i = 0, k = 0; i < 16000 && k < want; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * (edgeAt(a) - 0.7);
      const p = { x: Math.sin(a) * d, z: Math.cos(a) * d };
      const patch = noise(p.x * 0.22 + 3, p.z * 0.22 - 8);
      if (patch < 0.12 - rnd() * 0.2 || pathDistance(p) < 0.22 || brookDistance(p) < 0.9 || Math.hypot(p.x - POND.x, p.z - POND.z) < POND.r + 0.5) continue;
      if (cover(p.x, p.z).grass < 0.75) continue;
      const tone = noise(p.x * 0.09 - 20, p.z * 0.09 + 6);
      const shade = PLANTS.some((t) => t.kind === 'oak' && Math.hypot(t.x - p.x, t.z - p.z) < 3.4);
      const kind = shade ? 'fern' : tone > 0.16 ? 'lavender' : tone < -0.14 ? 'poppy' : 'daisy';
      beds[kind].push({ ...p, y: groundHeight(p.x, p.z) - 0.04, yaw: rnd() * 6.3, scale: 0.8 + rnd() * 0.55 });
      k++;
    }
    for (const k of Object.keys(beds) as (keyof typeof beds)[]) many(root, plants.get(k), w, beds[k], false);

    // ── water
    const water = waterMaterial(maps.field, HALF);
    if (pond) {
      root.add(pool(POND.x, POND.z, POND.r + 1.6, POND_LEVEL, water));
      const line: Point[] = [];
      for (let i = 1; i < BROOK.length; i++)
        for (let k = 0; k < 6; k++) line.push({ x: BROOK[i - 1].x + ((BROOK[i].x - BROOK[i - 1].x) * k) / 6, z: BROOK[i - 1].z + ((BROOK[i].z - BROOK[i - 1].z) * k) / 6 });
      const end = BROOK[BROOK.length - 1];
      line.push(end);
      root.add(stream(line, 1.9, (x, z) => Math.min(POND_LEVEL + 0.012, groundHeight(x, z) + 0.26), water));
      const l = Math.hypot(end.x, end.z);
      const fallY = Math.min(POND_LEVEL, groundHeight(end.x, end.z) + 0.24);
      root.add(waterfall(end.x, fallY, end.z, end.x / l, end.z / l, 1.7, 25));
      root.add(
        new Plume(
          {
            n: high ? 46 : 22,
            from: new Vector3(end.x + (end.x / l) * 2.6, fallY - 21, end.z + (end.z / l) * 2.6),
            spread: [3, 2, 3],
            rise: [0, 1.6, 0],
            size: [1.6, 5, 0.6, 0.3],
            rate: 0.13,
            a: [0.8, 0.9, 1, 0.22],
            b: [0.9, 0.95, 1, 0.1],
          },
          rnd,
        ),
      );
    }

    // ── around the island
    const orbit = random(9);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + orbit() * 0.35;
      const r = 39 + orbit() * 15;
      const y = -9 + orbit() * 11;
      const o = place(root, cliffs.get(['rockA', 'rockB', 'rockC'][i % 3]), w, { x: Math.sin(a) * r, y, z: Math.cos(a) * r, yaw: orbit() * 6, scale: 0.8 + orbit() * 0.6 });
      o.traverse((q) => (q.castShadow = false));
      this.drift.push({ o, y, k: i });
    }
    if (has.has('islet')) this.drift.push({ o: place(root, cliffs.get('rockB'), w, { x: -40.5, y: 4.2, z: -17, yaw: 1, scale: 1.7 }), y: 4.2, k: 40 });
    (
      [
        [-0.55, 172, -14, 1],
        [0.62, 205, 4, 1.25],
        [2.2, 190, -20, 0.95],
        [-2.35, 215, -6, 1.35],
      ] as const
    ).forEach(([a, r, y, s], i) => {
      const o = place(root, cliffs.get('far'), w, { x: Math.sin(a) * r, y, z: -Math.cos(a) * r, yaw: i * 1.9, scale: s });
      o.traverse((q) => (q.castShadow = false));
    });
    for (const [r, y, k] of [
      [64, 15, 0.4],
      [92, 24, 3.4],
    ] as const)
      this.balloons.push({ o: place(root, cliffs.get('balloon'), w, { scale: 1.25 }), r, y, k });
    const puff: [number, number, number, number][] = [];
    for (let i = 0; i < (high ? 64 : 30); i++) {
      const a = rnd() * Math.PI * 2;
      const r = 46 + rnd() * 90;
      puff.push([Math.sin(a) * r, -13 - rnd() * 15 + (rnd() > 0.92 ? 26 : 0), Math.cos(a) * r, 11 + rnd() * 17]);
    }
    root.add(clouds(puff, rnd));

    // ── air
    this.pollen = new Motes('pollen', high ? 320 : 140, rnd);
    this.flies = new Motes('firefly', high ? 130 : 60, rnd);
    this.petals = new Motes('petal', high ? 210 : 90, rnd);
    this.petals.visible = blooms;
    this.petals.center.set(LOVE_TREE.x, groundHeight(LOVE_TREE.x, LOVE_TREE.z) + 3.4, LOVE_TREE.z);
    this.rain = new Motes('rain', high ? 2200 : 900, rnd);
    this.snow = new Motes('snow', high ? 2000 : 800, rnd);
    root.add(this.pollen, this.flies, this.petals, this.rain, this.snow);

    const smoke = (p: Vector3, k = 1) =>
      root.add(new Plume({ n: 26, from: p, spread: [0.1, 0, 0.1], rise: [0, 3.2 * k, 0], size: [0.12, 1.0 * k, 2.4, 0.2], rate: 0.14, a: [0.78, 0.74, 0.72, 0.34], b: [0.9, 0.88, 0.88, 0.0] }, rnd));
    const local = (p: { x: number; z: number; yaw: number }, side: number, y: number, d: number) => {
      const q = ahead(p, d, side);
      return new Vector3(q.x, groundHeight(p.x, p.z) + y, q.z);
    };
    smoke(local(PIZZERIA, 3.0, 7.3, -1.15));
    smoke(local(HOUSE, 4.02, 7.2, -0.6), 0.8);

    const fireY = groundHeight(CAMPFIRE.x, CAMPFIRE.z);
    const fire = (dx: number, dz: number, wd: number, h: number, s: number) => root.add(new Flame(new Vector3(CAMPFIRE.x + dx, fireY + 0.05, CAMPFIRE.z + dz), wd, h, s));
    fire(0, 0, 0.95, 1.15, 0);
    fire(0.14, 0.1, 0.6, 0.75, 7);
    fire(-0.15, 0.06, 0.55, 0.66, 13);
    root.add(
      new Plume(
        {
          n: 26,
          from: new Vector3(CAMPFIRE.x, fireY + 0.3, CAMPFIRE.z),
          spread: [0.4, 0.2, 0.4],
          rise: [0, 2.6, 0],
          size: [0.018, 0.006, 0.8, 0.35],
          rate: 0.42,
          a: [6, 2.6, 0.7, -1],
          b: [4, 0.8, 0.1, -0.7],
          lit: false,
        },
        rnd,
      ),
    );
    root.add(
      new Plume(
        {
          n: 18,
          from: new Vector3(CAMPFIRE.x, fireY + 0.9, CAMPFIRE.z),
          spread: [0.2, 0, 0.2],
          rise: [0, 3.4, 0],
          size: [0.15, 0.9, 1.6, 0.2],
          rate: 0.17,
          a: [0.6, 0.56, 0.54, 0.16],
          b: [0.8, 0.78, 0.78, 0],
        },
        rnd,
      ),
    );

    // ── lamps
    const add = (at: Vector3, power = 1, reach = 7.5, color = WARM, fire_ = false) => this.lamps.push({ at, color, reach, power, fire: fire_ });
    add(new Vector3(CAMPFIRE.x, fireY + 0.75, CAMPFIRE.z), 1.7, 9, [1, 0.45, 0.14], true);
    if (has.has('lanterns')) for (const l of LANTERNS) add(new Vector3(l.x + Math.cos(l.yaw) * 0.42, groundHeight(l.x, l.z) + 2.15, l.z - Math.sin(l.yaw) * 0.42), 0.9);
    for (const a of [0.85, 2.6, 3.75, 5.0]) {
      const p = { x: PLAZA.x + Math.sin(a) * 5.5, z: PLAZA.z + Math.cos(a) * 5.5 };
      add(new Vector3(p.x, groundHeight(p.x, p.z) + 2.35, p.z), 1.2, 8.5);
    }
    add(local(PIZZERIA, -1.95, 2.2, 3.5), 1.3, 7);
    add(local(PIZZERIA, 1.75, 1.9, 2.2), 1.6, 7, [1, 0.5, 0.2]);
    add(local(PIZZERIA, 0, 2.9, 5.6), 1.4, 9);
    add(local(HOUSE, 1.6, 2.0, 3.3), 1.2, 7);
    add(local(HOUSE, -1.95, 1.7, 4.6), 0.9, 6);
    add(local(TOWER, 0, 2.3, 3.2), 1.2, 7.5);
    add(local(STAGE, 0, 2.6, -1.5), 1.6, 9.5);
    add(local(DOCK, 0, 2.2, 0), 0.7, 7);
    // The café: over its card table, and by the door.
    add(local(CAFE, 0.5, 2.6, 2.3), 1.35, 6.5);
    add(local(CAFE, -1.0, 2.1, -0.8), 1.0, 6);
    root.add(
      halos(
        this.lamps.filter((l) => !l.fire).map((l) => [l.at.x, l.at.y, l.at.z, 0.75] as [number, number, number, number]),
        this.lamps.filter((l) => !l.fire).map(() => [0.55, 0.32, 0.13] as [number, number, number]),
      ),
    );
  }
  readonly swing: Group;
  /** What drifts or swings: its shadow moves along. */
  get moving() {
    return [this.swing, ...this.drift.map((d) => d.o), ...this.balloons.map((b) => b.o)];
  }

  /** Shows only a part of the grass. */
  thin(part: number) {
    this.grass.thin(part);
  }

  setSeason(s: Season) {
    this.season = s;
    uTurn.value = s === 'autumn' ? 1 : 0;
    uBare.value = s === 'winter' ? 0.55 : s === 'autumn' ? 0.12 : 0;
    if (s === 'autumn') uSeason.value.setRGB(2.5, 1.15, 0.32);
    else uSeason.value.setRGB(1, 1, 1);
    this.ground.uniforms.uFall.value = s === 'autumn' ? 1 : s === 'winter' ? 0.35 : 0;
    const [dry, long] = { spring: [0, 1], summer: [0.12, 1.08], autumn: [0.4, 0.95], winter: [0.34, 0.78] }[s];
    this.grass.season(dry, long);
    shared.uMoss.value = s === 'winter' ? 0.2 : 0.35;
  }
  setWeather(w: Weather, atOnce = false) {
    this.weather = w;
    if (atOnce) {
      this.wet = w === 'rain' ? 1 : 0;
      this.white = this.snowGoal();
    }
  }
  private snowGoal() {
    return this.weather === 'snow' ? 0.95 : this.season === 'winter' ? 0.5 : 0;
  }

  update(dt: number, time: number, eye: Vector3, look: Vector3, night: number) {
    const ease = (v: number, to: number, speed: number) => v + (to - v) * (1 - Math.exp(-dt * speed));
    this.wet = ease(this.wet, this.weather === 'rain' ? 1 : 0, this.weather === 'rain' ? 0.35 : 0.08);
    this.white = ease(this.white, this.snowGoal(), 0.15);
    shared.uWet.value = this.wet;
    shared.uSnow.value = this.white;
    const dx = look.x - eye.x;
    const dz = look.z - eye.z;
    const l = Math.hypot(dx, dz) || 1;
    this.grass.center(eye.x + (dx / l) * 5.5, eye.z + (dz / l) * 5.5);
    const near = (m: Motes, up: number, on = 6) => m.center.set(eye.x + (dx / l) * on, up, eye.z + (dz / l) * on);
    near(this.pollen, eye.y - 0.4);
    near(this.rain, eye.y + 1.5, 5);
    near(this.snow, eye.y + 1.5, 6);
    near(this.flies, 1.6, 9);
    const dry = this.weather === 'clear' ? 1 : 0;
    this.pollen.amount = dry * (1 - night) * (this.season === 'winter' ? 0.3 : 1);
    this.flies.amount = dry * Math.max(0, night - 0.45) * 1.8 * (this.season === 'winter' ? 0 : 1);
    this.rain.amount = this.weather === 'rain' ? 1 : 0;
    this.snow.amount = this.weather === 'snow' ? 1 : 0;

    for (const d of this.drift) {
      d.o.position.y = d.y + Math.sin(time * 0.24 + d.k * 1.7) * 0.55;
      d.o.rotation.y += dt * 0.006 * (d.k % 2 ? 1 : -1);
    }
    for (const b of this.balloons) {
      const a = b.k + time * 0.006;
      b.o.position.set(Math.sin(a) * b.r, b.y + Math.sin(time * 0.11 + b.k) * 1.6, Math.cos(a) * b.r);
      b.o.rotation.y = a * 2;
    }

    this.lampClock -= dt;
    if (this.lampClock <= 0) {
      this.lampClock = 0.2;
      const from = new Vector3(eye.x + (dx / l) * 5, look.y, eye.z + (dz / l) * 5);
      this.lit = [...this.lamps, ...this.extra].sort((a, b) => a.at.distanceToSquared(from) - b.at.distanceToSquared(from)).slice(0, LAMPS);
    }
    const glow = shared.uGlow.value;
    for (let i = 0; i < LAMPS; i++) {
      const lamp = this.lit[i];
      const p = shared.uLampPos.value[i];
      const c = shared.uLampColor.value[i];
      if (!lamp) {
        p.set(0, -999, 0, 1);
        continue;
      }
      // The farthest one fades out before it is swapped for another.
      const flick = lamp.fire ? 0.82 + 0.1 * Math.sin(time * 11 + i) + 0.08 * Math.sin(time * 17.3) + 0.06 * Math.sin(time * 29.1) : 1;
      const fade = i === LAMPS - 1 ? 0.4 : 1;
      const k = lamp.power * flick * fade * (lamp.fire ? 0.5 + 0.9 * (1 - glow) + 0.35 * glow : glow) * 1.35;
      p.set(lamp.at.x, lamp.at.y, lamp.at.z, lamp.reach);
      c.set(lamp.color[0] * k, lamp.color[1] * k, lamp.color[2] * k);
    }
  }
  /** What drifts around the island makes way for a race; null puts everything back. */
  makeWay(free: ((at: Vector3, r: number) => boolean) | null) {
    for (const d of this.drift) d.o.visible = !free || free(d.o.position, 5);
    for (const b of this.balloons) b.o.visible = !free;
  }
  /** Lights that come and go: a held lantern, a firework. */
  readonly extra: Lamp[] = [];
}
