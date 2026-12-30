import { BufferAttribute, BufferGeometry, Mesh, type MeshStandardMaterial, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { Engine, Level } from '../engine/engine';
import { type ModelSet, models } from '../engine/models';
import type { Sky } from '../engine/sky';
import { LAYER, surfaceMaterial } from '../engine/surfaces';
import { linear, type Look, lookOf, type Who } from './look';
import type { MoveName } from './moves';
import { Person } from './person';
import { accents } from '@/design/tokens';

/** The cloths and skins people are made of. */
export const WORN = ['skin', 'felt', 'knit', 'denim', 'leather', 'marble', 'metal', 'plaster'];
const FACE = new Vector3(0, 1.47, 0);

/** A wall that runs into the floor without an edge, as in a photographer's studio. */
function studio() {
  const line: [number, number][] = [
    [6, 0],
    [0, 0],
    [-1.6, 0],
  ];
  for (let i = 1; i <= 10; i++) {
    const q = (i / 10) * (Math.PI / 2);
    line.push([-1.6 - Math.sin(q) * 1.2, 1.2 - Math.cos(q) * 1.2]);
  }
  line.push([-2.8, 9]);
  const g = new BufferGeometry();
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const at: number[] = [];
  line.forEach(([z, y], i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const x of [-9, 9]) {
      pos.push(x, y, z);
      nor.push(0, -(b[0] - a[0]) / l, (b[1] - a[1]) / l);
      uv.push(x, y - z);
    }
    if (i) at.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  const n = pos.length / 3;
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv0', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('aMat', new BufferAttribute(new Uint8Array(Array.from({ length: n }, () => [LAYER.plaster, 128, 0, 0]).flat()), 4));
  g.setAttribute('aTint', new BufferAttribute(new Uint8Array(n * 4).fill(255), 4, true));
  g.setIndex(at);
  return g;
}

/** One person in front of a wall in their own colour. */
export class Portrait implements Level {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(26, 1, 0.1, 60);
  readonly sky: Sky;
  readonly exposure = 1;
  person: Person | null = null;
  /** How far the person is turned, by a finger; it comes back by itself. */
  turn = 0;
  held = false;
  /** The middle of the picture and its distance. */
  aim = { y: 1.4, z: 2.05 };
  private readonly wall: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly cloth: MeshStandardMaterial;
  private rest = 0;

  static async open(engine: Engine) {
    const [set] = await Promise.all([models('people', engine.quality.detail), engine.surfaces.load(WORN)]);
    const p = new Portrait(engine, set);
    await p.sky.set('day', true);
    return p;
  }

  private constructor(
    engine: Engine,
    private readonly set: ModelSet,
  ) {
    this.sky = engine.sky(this.scene, 0.95);
    this.cloth = surfaceMaterial(engine.surfaces, { person: true });
    this.wall = new Mesh(studio(), surfaceMaterial(engine.surfaces));
    this.wall.receiveShadow = true;
    this.scene.add(this.wall);
  }

  /** Puts somebody in front of the wall, in the pose the last one had. */
  show(who: Who): Look {
    const look = lookOf(who);
    const old = this.person;
    const next = new Person(this.set, look, this.cloth, 1);
    this.scene.add(next.root);
    old?.doll.dispose();
    this.person = next;
    for (let i = 0; i < 40; i++) next.update(1 / 30, { speed: 0, look: this.camera.position });
    const [r, g, b] = linear((accents[who.accent ?? 'lavender'] ?? accents.lavender).mid);
    this.wall.material.color.setRGB(r * 0.8, g * 0.8, b * 0.8);
    return look;
  }

  /** A short gesture, then quiet again. */
  play(name: MoveName, seconds: number) {
    this.person?.act(name, {}, true);
    this.rest = seconds;
  }

  resize(aspect: number) {
    // A narrow picture steps back until the shoulders fit.
    const z = this.aim.z * Math.max(1, 0.78 / aspect);
    this.camera.position.set(0, this.aim.y + 0.12, z);
    this.camera.lookAt(0, this.aim.y, 0);
    this.camera.updateMatrixWorld();
  }

  update(dt: number) {
    const { person } = this;
    if (!person) return;
    if (this.rest > 0) {
      this.rest -= dt;
      if (this.rest <= 0) person.act(null);
    }
    if (!this.held) this.turn *= Math.exp(-dt * 2.4);
    person.root.rotation.y = this.turn;
    person.update(dt, { speed: 0, look: this.camera.position });
  }

  dispose() {
    this.person?.doll.dispose();
    this.person = null;
    this.wall.geometry.dispose();
    this.wall.material.dispose();
    this.cloth.dispose();
    this.sky.dispose();
  }
}
