import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, type Material, Matrix4, Mesh, type Object3D, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { catalogItem, type Part, partsFor } from '@/features/house/catalog/furniture';
import { levelAbove, wallTop } from '@/features/house/model/derive';
import { mainBuilding, openingSpan, wallPieces } from '@/features/house/model/geometry';
import type { Finish, Opening, Vec2, Vec3 } from '@/features/house/model/types';
import {
  ceilingGeometry,
  floorGeometry,
  footprintBounds,
  openingParts,
  openingTransform,
  partsGeometry,
  poolGeometry,
  prismGeometry,
  type Quality,
  roofGeometry,
  stairParts,
  wallGeometry,
} from '@/features/house/scene/build';
import { materialFor } from '@/features/house/scene/materials3d';
import { fitModel, type Model } from '@/features/house/scene/models';
import type { Sound } from '../audio/sound';
import { dist } from '../island/map';
import type { Body } from '../island/walk';
import { type Leaf, PASSES, type Plan, sizeOf, THICK } from './plan';

const m4 = new Matrix4();
const at = (x: number, y: number, z: number, yaw = 0) => new Matrix4().makeRotationY(yaw).setPosition(x, y, z);

/** Everything that stands still, sorted by what it is made of and drawn in as few goes as possible. */
class Pile {
  private map = new Map<Material, BufferGeometry[]>();
  put(g: BufferGeometry, what: Material | Material[], where?: Matrix4) {
    const list = Array.isArray(what) ? what : [what];
    const parts =
      Array.isArray(what) && g.groups.length ? g.groups.filter((p) => p.count > 0).map((p) => ({ m: list[p.materialIndex ?? 0], g: piece(g, p.start, p.count) })) : [{ m: list[0], g: piece(g) }];
    for (const p of parts) {
      if (!p.m) continue;
      if (where) p.g.applyMatrix4(where);
      const l = this.map.get(p.m) ?? [];
      l.push(p.g);
      this.map.set(p.m, l);
    }
  }
  into(root: Object3D, o: { cast?: boolean } = {}) {
    for (const [m, list] of this.map) {
      const g = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!g) continue;
      if (list.length > 1) for (const x of list) x.dispose();
      const mesh = new Mesh(g, m);
      mesh.castShadow = o.cast !== false && !m.transparent;
      mesh.receiveShadow = true;
      if (m.transparent) mesh.renderOrder = 5;
      mesh.matrixAutoUpdate = false;
      root.add(mesh);
    }
    this.map.clear();
  }
}
/** A copy with just what every part has: place, direction and texture; the wanted faces only. */
function piece(g: BufferGeometry, start = 0, count = Infinity): BufferGeometry {
  const out = new BufferGeometry();
  const n = g.attributes.position.count;
  const whole = count === Infinity;
  const src = g.index?.array;
  const total = src ? src.length : n;
  const end = Math.min(total, start + count);
  const pick = whole && src ? null : Uint32Array.from({ length: end - start }, (_, i) => (src ? src[start + i] : start + i));
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
  ] as const) {
    const a = g.attributes[name];
    const data = new Float32Array((pick ? pick.length : n) * size);
    if (a)
      for (let i = 0; i < data.length / size; i++) {
        const k = pick ? pick[i] : i;
        data[i * size] = a.getX(k);
        data[i * size + 1] = a.getY(k);
        if (size === 3) data[i * size + 2] = a.getZ(k);
      }
    out.setAttribute(name, new BufferAttribute(data, size));
  }
  out.setIndex(new BufferAttribute(pick ? Uint32Array.from({ length: pick.length }, (_, i) => i) : Uint32Array.from(src!), 1));
  return out;
}

const bx = (slot: string, x: number, y: number, z: number, w: number, h: number, d: number): Part => ({ s: 'box', slot, p: [x, y + h / 2, z], d: [w, h, d] });
/** The frame of a passage; its leaves are hung separately, because they move. */
function frame(o: Opening, thick: number): Part[] {
  const f = 0.05;
  const t = thick + 0.03;
  const { width: w, height: h, sill: s } = o;
  const parts = [bx('frame', -w / 2 + f / 2, s, 0, f, h, t), bx('frame', w / 2 - f / 2, s, 0, f, h, t), bx('frame', 0, s + h - f, 0, w, f, t)];
  // Casings on both sides of the wall.
  for (const k of [-1, 1]) {
    const z = k * (thick / 2 + 0.008);
    parts.push(bx('frame', -w / 2 - 0.03, s, z, 0.07, h + 0.06, 0.02), bx('frame', w / 2 + 0.03, s, z, 0.07, h + 0.06, 0.02), bx('frame', 0, s + h, z, w + 0.13, 0.07, 0.022));
  }
  if (o.kind === 'sliding-door') {
    const pw = (w - 0.1) / 2 + 0.04;
    parts.push(...pane(0.025).map((p) => ({ ...p, p: [p.p[0] + (w - 0.1) / 2 - pw, p.p[1] + s, p.p[2]] as Vec3 })));
    function pane(z: number): Part[] {
      return glazed(pw, h - f, z);
    }
  }
  return parts;
}
const glazed = (w: number, h: number, z = 0): Part[] => [
  bx('frame', w / 2, 0, z, w, 0.09, 0.045),
  bx('frame', w / 2, h - 0.08, z, w, 0.08, 0.045),
  bx('frame', 0.035, 0, z, 0.07, h, 0.045),
  bx('frame', w - 0.035, 0, z, 0.07, h, 0.045),
  bx('glass', w / 2, 0.09, z, w - 0.14, h - 0.17, 0.012),
];

/** A door that opens by itself when one of us comes near, away from whoever comes. */
export class Door {
  readonly root = new Group();
  private k = 0;
  private way = 1;
  private readonly mid: { x: number; z: number };

  constructor(
    readonly leaf: Leaf,
    q: Quality,
  ) {
    const { w, h, opening: o } = leaf;
    this.root.position.set(...leaf.at);
    this.root.rotation.y = leaf.yaw;
    this.mid = { x: leaf.at[0] + (Math.cos(leaf.yaw) * w) / 2, z: leaf.at[2] - (Math.sin(leaf.yaw) * w) / 2 };
    const wood = materialFor(o.frame, q);
    const pile = new Pile();
    const put = (g: BufferGeometry, m: Material, x: number, y: number, z: number, rx = 0, rz = 0) => {
      m4.makeRotationX(rx);
      if (rz) m4.multiply(new Matrix4().makeRotationZ(rz));
      pile.put(g, m, m4.setPosition(x, y, z).clone());
      g.dispose();
    };
    const glass = o.kind === 'french-door' || o.kind === 'sliding-door';
    const z0 = leaf.slides ? -0.025 : 0;
    if (glass) {
      for (const [slot, g] of partsGeometry(glazed(w - 0.006, h, z0), q)) {
        pile.put(g, materialFor(slot === 'glass' ? 'glass-clear' : o.frame, q));
        g.dispose();
      }
      if (o.kind === 'french-door') for (const y of [0.36, 0.64]) put(new BoxGeometry(w - 0.12, 0.025, 0.035), wood, w / 2, h * y, 0);
    } else {
      put(new BoxGeometry(w - 0.008, h - 0.012, 0.042), wood, w / 2, h / 2, 0);
      // Raised panels, as on a real door.
      for (const [y0, y1] of [
        [0.1, 0.42],
        [0.5, 0.94],
      ])
        for (const s of [-1, 1]) {
          const pw = w - 0.26;
          const ph = h * (y1 - y0) - 0.05;
          const y = (h * (y0 + y1)) / 2;
          put(new RoundedBoxGeometry(pw, ph, 0.02, 2, 0.008), wood, w / 2, y, s * 0.024);
          for (const [x, yy, ww, hh] of [
            [w / 2 - pw / 2 - 0.018, y, 0.018, ph + 0.05],
            [w / 2 + pw / 2 + 0.018, y, 0.018, ph + 0.05],
            [w / 2, y - ph / 2 - 0.018, pw + 0.05, 0.018],
            [w / 2, y + ph / 2 + 0.018, pw + 0.05, 0.018],
          ])
            put(new BoxGeometry(ww, hh, 0.012), wood, x, yy, s * 0.026);
        }
    }
    const brass = materialFor('brass', q);
    const hx = w - 0.075;
    for (const s of [-1, 1]) {
      put(new CylinderGeometry(0.026, 0.026, 0.008, 16), brass, hx, 1.02, z0 + s * 0.026, Math.PI / 2);
      put(new CylinderGeometry(0.009, 0.009, 0.045, 10), brass, hx, 1.02, z0 + s * 0.045, Math.PI / 2);
      put(new RoundedBoxGeometry(0.125, 0.018, 0.014, 2, 0.006), brass, hx - 0.05, 1.02, z0 + s * 0.066);
    }
    pile.into(this.root);
    this.root.traverse((x) => (x.matrixAutoUpdate = true));
  }

  update(dt: number, who: readonly (Body | null)[], sound: Sound, now: boolean) {
    const { leaf } = this;
    let near = false;
    for (const b of who) {
      if (!b || Math.abs(b.y - leaf.at[1]) > 1.2) continue;
      if (dist(b, this.mid) > (this.k > 0.1 ? 1.7 : 1.35)) continue;
      near = true;
      if (this.k < 0.02) {
        // Which side one comes from, in the leaf's own space.
        const dx = b.x - leaf.at[0];
        const dz = b.z - leaf.at[2];
        this.way = dx * Math.sin(leaf.yaw) + dz * Math.cos(leaf.yaw) >= 0 ? 1 : -1;
        if (!now) sound.play(leaf.slides ? 'slide' : 'lever', { gain: 0.28, rate: leaf.slides ? 1 : 1.25, at: { x: this.mid.x, y: leaf.at[1] + 1, z: this.mid.z } });
      }
    }
    const was = this.k;
    this.k += ((near ? 1 : 0) - this.k) * (now ? 1 : 1 - Math.exp(-dt * (near ? 5.2 : 2.6)));
    if (!near && was > 0.03 && this.k <= 0.03) {
      this.k = 0;
      sound.play('lock', { gain: 0.16, rate: 0.8, at: { x: this.mid.x, y: leaf.at[1] + 1, z: this.mid.z } });
    }
    if (this.k === was) return;
    if (leaf.slides) this.root.position.set(leaf.at[0] + Math.cos(leaf.yaw) * leaf.slides * this.k, leaf.at[1], leaf.at[2] - Math.sin(leaf.yaw) * leaf.slides * this.k);
    else this.root.rotation.y = leaf.yaw + this.way * this.k * 1.72;
  }
}

/** The couple's own house, with every wall, finish and piece of furniture they chose. */
export function buildHouse(plan: Plan, q: Quality, shapes: ReadonlyMap<string, Model>): { root: Group; doors: Door[] } {
  const root = new Group();
  const levels = plan.storeys.map((s) => s.info);
  const fin = (f: Finish | string) => materialFor(f, q);
  const plaster = fin('plaster');
  for (const { info, y } of plan.storeys) {
    const group = new Group();
    group.position.y = y;
    group.updateMatrixWorld();
    root.add(group);
    const pile = new Pile();
    const put = (g: BufferGeometry | null, m: Material | Material[], where?: Matrix4) => {
      if (!g) return;
      pile.put(g, m, where);
      g.dispose();
    };
    const parts = (list: readonly Part[], pick: (slot: string) => Material, where: Matrix4) => {
      for (const [slot, g] of partsGeometry(list, q)) put(g, pick(slot), where);
    };
    const top = wallTop(info);
    const raw = fin('concrete-raw');
    for (const r of info.rooms) {
      put(prismGeometry(r.poly, -info.level.slab, 0), raw);
      put(floorGeometry(r.poly, 0.004), fin(r.tag?.floor ?? 'oak-natural'));
      if (r.tag?.ceiling !== false) put(ceilingGeometry(r.poly, top - 0.002), plaster);
    }
    for (const [id, w] of info.walls) {
      const fp = info.footprints.get(id);
      if (!fp) continue;
      put(prismGeometry([fp.La, fp.Ra, fp.Rb, fp.Lb], -info.level.slab, 0), raw);
      const open = (info.openings.get(id) ?? []).map(([, o]) => o);
      put(wallGeometry(w, wallPieces(w, fp, open), Infinity), [fin(w.left), fin(w.right), plaster]);
      for (const o of open) {
        const s = openingSpan(w, o);
        const t = openingTransform(w, s.center);
        const own = { ...o, offset: s.center, width: s.end - s.start };
        parts(
          PASSES.includes(o.kind) ? frame(own, w.thickness) : openingParts(own, w.thickness),
          (slot) => fin(slot === 'glass' ? 'glass-clear' : slot === 'handle' ? 'brass' : slot === 'cushion' ? 'linen-oat' : o.frame),
          at(t.position[0], 0, t.position[2], t.rotationY),
        );
      }
    }
    for (const c of info.caps) put(prismGeometry(c.poly, 0, c.height, false), plaster);
    for (const [, a] of info.areas) {
      if (a.poly.length < 3) continue;
      if (a.kind === 'pool') put(poolGeometry(a.poly, Math.max(0.8, a.depth ?? 1.5)), [fin('pool-tile'), fin('water'), fin(a.finish)]);
      else if (a.kind === 'balcony') {
        put(prismGeometry(a.poly, -(a.depth ?? 0.2), 0.02), fin(a.finish));
        parts(railing(a.poly), (slot) => fin(slot === 'glass' ? 'glass-clear' : 'metal-black'), m4.identity().clone());
      } else if (a.kind !== 'lawn') put(prismGeometry(a.poly, 0, THICK[a.kind]), fin(a.finish));
    }
    for (const [, s] of info.stairs) {
      const rise = info.level.height + (levelAbove(levels, info.id)?.level.slab ?? 0.2);
      parts(stairParts(s, rise), (slot) => fin(slot === 'rail' ? 'metal-black' : slot === 'glass' ? 'glass-clear' : s.finish), at(s.pos[0], 0, s.pos[1], s.rot));
    }
    for (const [, r] of info.roofs) {
      const foot = footprintBounds(mainBuilding(info.walls.map(([, w]) => w)));
      if (foot.length || r.poly?.length) put(roofGeometry(r, foot, top), [materialFor(r.finish, q, 'double'), materialFor('plaster', q, 'double')]);
    }
    for (const [, it] of info.items) {
      const c = catalogItem(it.cat);
      // The animals are real ones here.
      if (!c || c.pet) continue;
      const size = sizeOf(it);
      const pick = (slot: string) => fin(it.mats?.[slot] ?? { mat: c.slots[slot] ?? 'paint-warm-white' });
      const where = at(it.pos[0], it.pos[1], it.pos[2], it.rot);
      const shape = c.model ? shapes.get(c.model) : undefined;
      if (!shape) parts(partsFor(it.cat, size), pick, where);
      else for (const p of fitModel(shape, size, c.margin)) for (const [slot, g] of p.slots) pile.put(g, pick(slot), new Matrix4().copy(where).multiply(m4.makeTranslation(new Vector3(...p.pivot))));
    }
    pile.into(group);
    group.traverse((o) => o.updateMatrixWorld());
  }
  const doors = plan.leaves.map((l) => new Door(l, q));
  root.add(...doors.map((d) => d.root));
  return { root, doors };
}

function railing(poly: readonly Vec2[]): Part[] {
  return poly.flatMap((a, i): Part[] => {
    const b = poly[(i + 1) % poly.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.2) return [];
    const r: Vec3 = [0, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), 0];
    const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return [
      { s: 'box', slot: 'glass', p: [x, 0.55, z], d: [l, 0.9, 0.015], r },
      { s: 'box', slot: 'rail', p: [x, 1.02, z], d: [l, 0.04, 0.05], r },
    ];
  });
}
