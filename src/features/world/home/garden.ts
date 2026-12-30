import { BufferAttribute, BufferGeometry, Group, Mesh, type Object3D, type Scene, Shape, ShapeGeometry, type Vector3 } from 'three';
import { bounds, pointInPolygon } from '@/features/house/model/geometry';
import type { Vec2 } from '@/features/house/model/types';
import { clouds, Motes } from '../engine/air';
import type { Engine } from '../engine/engine';
import { Grass } from '../engine/grass';
import { models } from '../engine/models';
import { LAYER } from '../engine/surfaces';
import { random, smooth } from '../island/map';
import { many, place, type Wardrobe, type Weather } from '../island/scenery';
import { type Ground, groundMaps, meadow } from '../island/terrain';
import type { Plan } from './plan';

const wave = (a: number, k: number) => Math.sin(a * 3 + k) * 0.5 + Math.sin(a * 7 + k * 2.3) * 0.3 + Math.sin(a * 13 - k) * 0.2;
/** How far one is from a shape; nothing inside it. */
function gap(p: Vec2, poly: readonly Vec2[]) {
  if (pointInPolygon(p, poly)) return 0;
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez || 1)));
    d = Math.min(d, Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ez * t));
  }
  return d;
}

/** The grounds around our house: a mown lawn, wild flowers behind it, trees, and then the sky. */
export class Garden {
  readonly root = new Group();
  /** What drifts by, far away. */
  readonly moving: Object3D[] = [];
  private grass: Grass;
  private air: { pollen: Motes; flies: Motes; rain: Motes; snow: Motes };

  static async load(engine: Engine, scene: Scene, plan: Plan, wear: Wardrobe) {
    const { detail } = engine.quality;
    const [plants, cliffs] = await Promise.all([models('plants', detail), models('cliffs', detail)]);
    return new Garden(engine, scene, plan, wear, plants, cliffs);
  }

  private constructor(engine: Engine, scene: Scene, plan: Plan, w: Wardrobe, plants: Awaited<ReturnType<typeof models>>, cliffs: Awaited<ReturnType<typeof models>>) {
    const { root } = this;
    const { quality, surfaces } = engine;
    const high = quality.tier >= 2;
    const rnd = random(41);
    scene.add(root);
    const [hx, hz] = plan.half;
    const edge = (a: number) => {
      const s = Math.abs(Math.sin(a)) / (hx + 7);
      const c = Math.abs(Math.cos(a)) / (hz + 7);
      return (s ** 3.2 + c ** 3.2) ** (-1 / 3.2) + wave(a, 1.7) * 0.9;
    };
    const ground = plan.storeys[0]?.info;
    const rooms = ground?.rooms.map((r) => r.poly) ?? [];
    const pools = ground?.areas.filter(([, a]) => a.kind === 'pool').map(([, a]) => a.poly) ?? [];
    const laid = ground?.areas.filter(([, a]) => a.kind !== 'lawn' && a.kind !== 'pool').map(([, a]) => a.poly) ?? [];
    const box = rooms.length ? bounds(rooms.flat()) : { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
    const near = (x: number, z: number, m: number) => x > box.minX - m && x < box.maxX + m && z > box.minZ - m && z < box.maxZ + m;
    // A small path up to our door, unless there is one already.
    const s = plan.start;
    const door: Vec2 = [s.x + Math.sin(s.yaw) * 3.2, s.z + Math.cos(s.yaw) * 3.2];
    const from: Vec2 = [s.x - Math.sin(s.yaw) * 2.4, s.z - Math.cos(s.yaw) * 2.4];
    const own = laid.some((p) => pointInPolygon([s.x + Math.sin(s.yaw) * 1.4, s.z + Math.cos(s.yaw) * 1.4], p));
    const way = (x: number, z: number) => {
      if (own || !rooms.length) return 9;
      const ex = door[0] - from[0];
      const ez = door[1] - from[1];
      const t = Math.max(0, Math.min(1, ((x - from[0]) * ex + (z - from[1]) * ez) / (ex * ex + ez * ez)));
      return Math.hypot(x - from[0] - ex * t, z - from[1] - ez * t);
    };
    const on: Ground = {
      half: Math.max(hx, hz) + 9.5,
      edge,
      height: () => 0,
      cover: (x, z) => {
        const p: Vec2 = [x, z];
        const wild = smooth(Math.max(Math.abs(x) - hx, Math.abs(z) - hz), 0.2, 2.2);
        const path = 1 - smooth(way(x, z) + wave(x * 2 + z, 0.4) * 0.06, 0.62, 0.86);
        const built = (near(x, z, 0.3) && rooms.some((r) => gap(p, r) < 0.22)) || laid.some((r) => gap(p, r) < 0.06) || pools.some((r) => gap(p, r) < 0.42);
        return { path: path * 0.35, cobble: path, sand: 0, rock: 0, litter: wild * 0.5, grass: built ? 0 : 1 - path, wild } as ReturnType<Ground['cover']>;
      },
      shade: (x, z) => {
        if (!near(x, z, 3)) return 1;
        const d = Math.min(9, ...rooms.map((r) => gap([x, z], r)));
        return 1 - 0.55 * Math.exp(-Math.max(0, d - 0.1) / 0.7);
      },
    };
    const maps = groundMaps(high ? 512 : 256, on);
    this.root.add(this.lawn(on, pools, meadow(surfaces, maps, on.half, -2).material));
    this.grass = new Grass(surfaces, w.sheet.map, maps.field, on.half, quality.grass, -2, random(5));
    // Mown not long ago.
    this.grass.season(0.1, 0.62);
    root.add(this.grass);

    // ── what grows
    type Spot = { x: number; y: number; z: number; yaw: number; scale: number };
    const out = (x: number, z: number) => Math.max(Math.abs(x) - hx, Math.abs(z) - hz);
    const taken: Vec2[] = [];
    const scatter = (n: number, apart: number, ok: (x: number, z: number) => boolean, size: [number, number], y = -0.03): Spot[] => {
      const list: Spot[] = [];
      for (let i = 0; i < n * 30 && list.length < n; i++) {
        const a = rnd() * Math.PI * 2;
        const d = edge(a) * Math.sqrt(rnd());
        const x = Math.sin(a) * d;
        const z = Math.cos(a) * d;
        if (d > edge(a) - 0.8 || !ok(x, z) || taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < apart)) continue;
        if (apart > 1) taken.push([x, z]);
        list.push({ x, y, z, yaw: rnd() * 6.3, scale: size[0] + rnd() * (size[1] - size[0]) });
      }
      return list;
    };
    // The view from the door stays open; the tall ones stand at the back and the sides.
    const back = (x: number, z: number) => (x - s.x) * -Math.sin(s.yaw) + (z - s.z) * -Math.cos(s.yaw) < 1.5;
    many(
      root,
      plants.get('oak'),
      w,
      scatter(5, 5.5, (x, z) => out(x, z) > 2.4 && back(x, z), [0.75, 1.05]),
    );
    many(
      root,
      plants.get('cypress'),
      w,
      scatter(9, 2.6, (x, z) => out(x, z) > 1.2 && back(x, z), [0.7, 1.05]),
    );
    many(
      root,
      plants.get('olive'),
      w,
      scatter(5, 4, (x, z) => out(x, z) > 1.8, [0.75, 1]),
    );
    many(
      root,
      plants.get('bushRose'),
      w,
      scatter(14, 1.6, (x, z) => out(x, z) > 0.6, [0.7, 1.15]),
      high,
    );
    many(
      root,
      plants.get('bush'),
      w,
      scatter(18, 1.5, (x, z) => out(x, z) > 0.8, [0.7, 1.2]),
      high,
    );
    for (const k of ['lavender', 'daisy', 'poppy'] as const) {
      const c = { lavender: 0, daisy: 2.1, poppy: 4.2 }[k];
      many(
        root,
        plants.get(k),
        w,
        scatter(Math.round(230 * quality.leaves), 0, (x, z) => out(x, z) > 0.5 && Math.sin(x * 0.45 + c) + Math.cos(z * 0.5 - c) > 0.25, [0.75, 1.25], -0.04),
        false,
      );
    }

    // ── the world around: other islands far away, and clouds below us
    (
      [
        [-0.6, 120, -16, 1],
        [0.75, 160, -2, 1.3],
        [2.3, 140, -22, 1],
        [-2.3, 175, -9, 1.4],
      ] as const
    ).forEach(([a, r, y, k], i) => {
      const o = place(root, cliffs.get('far'), w, { x: Math.sin(a) * r, y, z: -Math.cos(a) * r, yaw: i * 1.9, scale: k });
      o.traverse((q) => (q.castShadow = false));
    });
    this.moving.push(place(root, cliffs.get('balloon'), w, { x: -hx - 38, y: 17, z: -hz - 26, scale: 1.25 }));
    const puff: [number, number, number, number][] = [];
    for (let i = 0; i < (high ? 60 : 28); i++) {
      const a = rnd() * Math.PI * 2;
      const r = edge(a) + 9 + rnd() * 90;
      puff.push([Math.sin(a) * r, -11 - rnd() * 14, Math.cos(a) * r, 11 + rnd() * 17]);
    }
    root.add(clouds(puff, rnd));
    const n = (kind: 'pollen' | 'firefly' | 'rain' | 'snow', many_: number) => {
      const m = new Motes(kind, high ? many_ : many_ * 0.45, rnd);
      root.add(m);
      return m;
    };
    this.air = { pollen: n('pollen', 240), flies: n('firefly', 100), rain: n('rain', 2000), snow: n('snow', 1800) };
  }

  /** The ground with the pools cut out. */
  private lawn(on: Ground, pools: readonly Vec2[][], material: Mesh['material']) {
    const shape = new Shape();
    const n = 180;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const e = on.edge(a);
      const [x, y] = [Math.sin(a) * e, -Math.cos(a) * e];
      if (i) shape.lineTo(x, y);
      else shape.moveTo(x, y);
    }
    shape.closePath();
    for (const p of pools) {
      const hole = new Shape();
      p.forEach((q, i) => (i ? hole.lineTo(q[0], -q[1]) : hole.moveTo(q[0], -q[1])));
      hole.closePath();
      shape.holes.push(hole);
    }
    const flat = new ShapeGeometry(shape).rotateX(-Math.PI / 2);
    const at = flat.attributes.position;
    const g = new BufferGeometry();
    const uv = new Float32Array(at.count * 2);
    const mat = new Uint8Array(at.count * 4);
    for (let i = 0; i < at.count; i++) {
      uv.set([at.getX(i), at.getZ(i)], i * 2);
      mat.set([LAYER.meadow, 128, 0, 0], i * 4);
    }
    g.setAttribute('position', at);
    g.setAttribute(
      'normal',
      new BufferAttribute(
        new Float32Array(at.count * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    g.setAttribute('uv0', new BufferAttribute(uv, 2));
    g.setAttribute('aMat', new BufferAttribute(mat, 4));
    g.setAttribute('aTint', new BufferAttribute(new Uint8Array(at.count * 4).fill(255), 4, true));
    g.setIndex(flat.index);
    const m = new Mesh(g, material);
    m.receiveShadow = true;
    return m;
  }

  /** `inside`: how much of a roof there is above the eye. */
  update(eye: Vector3, at: Vector3, o: { night: number; inside: number; weather: Weather; winter: boolean }) {
    const dx = at.x - eye.x;
    const dz = at.z - eye.z;
    const l = Math.hypot(dx, dz) || 1;
    this.grass.center(eye.x + (dx / l) * 5.5, eye.z + (dz / l) * 5.5);
    const { pollen, flies, rain, snow } = this.air;
    const near = (m: Motes, up: number, on: number) => m.center.set(eye.x + (dx / l) * on, up, eye.z + (dz / l) * on);
    near(pollen, eye.y - 0.4, 6);
    near(flies, 1.6, 9);
    near(rain, eye.y + 1.5, 5);
    near(snow, eye.y + 1.5, 6);
    const open = 1 - o.inside;
    const dry = o.weather === 'clear' ? open : 0;
    pollen.amount = dry * (1 - o.night) * (o.winter ? 0.3 : 1);
    flies.amount = o.winter ? 0 : dry * Math.max(0, o.night - 0.45) * 1.8;
    rain.amount = o.weather === 'rain' ? open : 0;
    snow.amount = o.weather === 'snow' ? open : 0;
  }
}
