import { type BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, type Scene, Vector3 } from 'three';
import type { UnlockKey } from '@/features/universe/progress';
import { halos } from '../engine/air';
import { type Detail } from '../engine/files';
import { models } from '../engine/models';
import { floorHeight, groundHeight, NUMBERS, POST, SWING } from './map';
import { type Lamp, place, type Scenery } from './scenery';

const UP = new Vector3(0, 1, 0);
const LAMPIONS = [
  ['red', -1.62, 0.3, 4.62, 0.92],
  ['cream', -0.98, 0.52, 4.5, 0.74],
  ['blue', 0.98, -0.34, 4.46, 1],
  ['yellow', 1.62, 0.24, 4.34, 0.82],
] as const;

/** What stands in front of our swing: the days we have been together in light bulbs, the mailbox, the lanterns of the tree. */
export class Front {
  readonly root = new Group();
  /** Where the sign under the numbers hangs from. */
  private lights: InstancedMesh | null = null;
  private glow: Mesh | null = null;
  private count = 0;
  private lamps: { lamp: Lamp; from: number; power: number }[] = [];
  private flag = 0;
  private flagTo = 0;
  private box: Group;

  static async load(scene: Scene, land: Scenery, detail: Detail, has: ReadonlySet<UnlockKey>, days: number | null) {
    return new Front(scene, land, await models('front', detail), has, days);
  }

  private constructor(scene: Scene, land: Scenery, set: Awaited<ReturnType<typeof models>>, has: ReadonlySet<UnlockKey>, days: number | null) {
    const { root } = this;
    scene.add(root);
    this.box = place(root, set.get('mailbox'), land.wear, { x: POST.x, y: groundHeight(POST.x, POST.z) - 0.02, z: POST.z, yaw: POST.yaw, scale: POST.scale });
    if (days !== null) this.write(land, set, String(days));
    if (!has.has('lampions')) return;
    const y = groundHeight(SWING.x, SWING.z);
    LAMPIONS.forEach(([name, side, out, up, k]) => {
      const p = { x: SWING.x + Math.cos(SWING.yaw) * side + Math.sin(SWING.yaw) * out, y: y + up, z: SWING.z - Math.sin(SWING.yaw) * side + Math.cos(SWING.yaw) * out };
      const o = place(root, set.get(name), land.wear, { ...p, scale: k });
      this.hung.push({ o, k: side * 3 + up });
      land.lamps.push({ at: new Vector3(p.x, p.y - 0.72 * k, p.z), color: name === 'blue' ? [0.45, 0.6, 1] : name === 'red' ? [1, 0.36, 0.26] : [1, 0.66, 0.34], reach: 3.4, power: 0.42 });
    });
  }
  private hung: { o: Group; k: number }[] = [];

  /** The numbers side by side, their bulbs dark: the lights are switched on by `shine`. */
  private write(land: Scenery, set: Awaited<ReturnType<typeof models>>, text: string) {
    const width = set.extra.width as Record<string, number>;
    const bulbs = set.extra.bulbs as Record<string, [number, number][]>;
    // Four numbers and more are a little smaller, so that all of them stay in the picture.
    const k = NUMBERS.scale * Math.min(1, 3.35 / (text.length + 0.35));
    const gap = 0.2 * k;
    const cos = Math.cos(NUMBERS.yaw);
    const sin = Math.sin(NUMBERS.yaw);
    let x = -([...text].reduce((s, d) => s + width[d] * k + gap, -gap) / 2);
    const at: [number, number, number, number][] = [];
    for (const d of text) {
      const side = x + (width[d] * k) / 2;
      x += width[d] * k + gap;
      const p = { x: NUMBERS.x + cos * side, z: NUMBERS.z - sin * side };
      const y = floorHeight(p.x, p.z) + 0.03;
      place(this.root, set.get(`n${d}`), land.wear, { ...p, y, yaw: NUMBERS.yaw, scale: k });
      const lamp: Lamp = { at: new Vector3(p.x + sin * 0.9, y + 0.55, p.z + cos * 0.9), color: [1, 0.5, 0.2], reach: 3.2, power: 0 };
      land.lamps.push(lamp);
      this.lamps.push({ lamp, from: at.length, power: Math.min(0.34, 1.1 / text.length) });
      for (const [bx, by] of bulbs[d]) at.push([p.x + cos * bx * k, y + by * k, p.z - sin * bx * k, k]);
    }
    const mx = new Matrix4();
    const turn = new Quaternion().setFromAxisAngle(UP, NUMBERS.yaw);
    const row = (geo: BufferGeometry) => {
      const o = new InstancedMesh(geo, land.wear.solid, at.length);
      at.forEach(([a, b, c], i) => o.setMatrixAt(i, mx.compose(new Vector3(a, b, c), turn, new Vector3(k, k, k))));
      o.computeBoundingSphere();
      this.root.add(o);
      return o;
    };
    row(set.get('bulb').solid!);
    this.lights = row(set.get('light').solid!);
    this.glow = halos(
      at.map(([a, b, c]) => [a + sin * 0.1 * k, b, c + cos * 0.1 * k, 0.62 * k]),
      at.map(() => [2.3, 1.15, 0.42]),
    );
    this.root.add(this.glow);
    this.count = at.length;
    this.shine(1);
  }

  /** Switches the bulbs on from left to right, from 0 to 1. Returns how many burn. */
  shine(part: number) {
    if (!this.lights || !this.glow) return 0;
    const n = Math.round(this.count * Math.max(0, Math.min(1, part)));
    this.lights.count = n;
    this.lights.visible = this.glow.visible = n > 0;
    (this.glow.geometry as unknown as { instanceCount: number }).instanceCount = n;
    for (const l of this.lamps) l.lamp.power = n > l.from ? l.power : 0;
    return n;
  }

  /** The mailbox gives a little jump when there is something in it. */
  ring() {
    this.flagTo = 1;
  }

  update(dt: number, time: number) {
    for (const h of this.hung) h.o.rotation.set(Math.sin(time * 0.9 + h.k) * 0.05, 0, Math.sin(time * 0.7 + h.k * 2) * 0.06);
    if (!this.flagTo && this.flag < 0.001) return;
    this.flag += dt;
    const u = this.flag / 0.9;
    if (u >= 1) this.flag = this.flagTo = 0;
    const j = u < 1 ? Math.sin(u * Math.PI * 5) * (1 - u) : 0;
    this.box.rotation.z = j * 0.09;
    this.box.scale.setScalar(POST.scale * (1 + Math.max(0, j) * 0.05));
  }
}
