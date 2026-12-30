import { Bone, BufferAttribute, BufferGeometry, Group, type Material, Matrix4, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import type { ModelSet } from '../engine/models';
import { type HeadPlan, type Part, shaper, stubble } from './likeness';
import type { Look } from './look';

const HAIR_SLOT = 2;
const SKIN_SLOT = 1;
const BROW_SLOT = 7;

/** Joins the chosen pieces into one mesh and paints them in the person's own colours. */
function dress(parts: BufferGeometry[], look: Look, plan?: HeadPlan): BufferGeometry {
  const n = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  const t = parts.reduce((s, g) => s + g.index!.count, 0);
  const pos = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const nor = new Int8Array(n * 4);
  const tint = new Uint8Array(n * 4);
  const mat = new Uint8Array(n * 4);
  const bone = new Uint8Array(n * 4);
  const pull = new Uint8Array(n * 4);
  const idx = n > 65535 ? new Uint32Array(t) : new Uint16Array(t);
  let v = 0;
  let f = 0;
  for (const g of parts) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, v * 3);
    uv.set(g.attributes.uv0.array, v * 2);
    nor.set(g.attributes.normal.array, v * 4);
    tint.set(g.attributes.aTint.array, v * 4);
    mat.set(g.attributes.aMat.array, v * 4);
    bone.set(g.attributes.skinIndex.array, v * 4);
    pull.set(g.attributes.skinWeight.array, v * 4);
    const src = g.index!.array;
    for (let i = 0; i < src.length; i++) idx[f + i] = src[i] + v;
    v += c;
    f += src.length;
  }
  const root = look.slots.map((s) => s.map((x) => Math.sqrt(Math.max(x, 0))));
  for (let i = 0; i < n; i++) {
    const slot = mat[i * 4 + 3];
    if (slot === 0 || slot > 200) continue;
    let r = root[slot] ?? root[0];
    if (slot === SKIN_SLOT) {
      const b = (mat[i * 4 + 2] / 255) * look.blush * 0.62;
      const s = look.slots[SKIN_SLOT];
      const grown = plan && look.stubble ? look.stubble * stubble(plan, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) : 0;
      const h = look.slots[HAIR_SLOT];
      r = [1 - 0.06 * b, 1 - 0.5 * b, 1 - 0.44 * b].map((k, c) => Math.sqrt(s[c] * k * (1 - grown) + (h[c] * 0.6 + s[c] * 0.12) * grown));
    }
    for (let c = 0; c < 3; c++) tint[i * 4 + c] = Math.min(255, Math.round(tint[i * 4 + c] * r[c]));
    mat[i * 4 + 2] = 0;
    // The shader knows hair, dots and stripes by these numbers.
    mat[i * 4 + 3] = slot === HAIR_SLOT || slot === BROW_SLOT ? 2 : slot === 9 ? 3 : slot === 10 ? 4 : 0;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 4, true));
  g.setAttribute('uv0', new BufferAttribute(uv, 2));
  g.setAttribute('aTint', new BufferAttribute(tint, 4, true));
  g.setAttribute('aMat', new BufferAttribute(mat, 4));
  g.setAttribute('skinIndex', new BufferAttribute(bone, 4));
  g.setAttribute('skinWeight', new BufferAttribute(pull, 4, true));
  g.setIndex(new BufferAttribute(idx, 1));
  return g;
}

export type BoneName =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'eyeL'
  | 'eyeR'
  | 'armL'
  | 'foreL'
  | 'handL'
  | 'armR'
  | 'foreR'
  | 'handR'
  | 'legL'
  | 'shinL'
  | 'footL'
  | 'toeL'
  | 'legR'
  | 'shinR'
  | 'footR'
  | 'toeR'
  | 'hairB'
  | 'hairL'
  | 'hairR'
  | 'skF'
  | 'skB'
  | 'skL'
  | 'skR';
type Rig = [BoneName, BoneName | null, [number, number, number]][];

/** The pieces of a head, moved to the measures of one person; the originals stay as they are for the next one. */
function shaped(g: BufferGeometry, plan: HeadPlan, look: Look, worn: boolean): BufferGeometry {
  if (Object.values(look.face).every((v) => v === 0)) return g;
  const move = shaper(plan, look.face);
  const from = g.attributes.position.array as Float32Array;
  const slot = g.attributes.aMat.array;
  const part = (i: number): Part => (worn ? 'worn' : slot[i * 4 + 3] === BROW_SLOT ? 'brow' : 'face');
  const to = Float32Array.from(from);
  for (let i = 0; i < to.length / 3; i++) move(to, i * 3, part(i));
  const out = new BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, name === 'position' ? new BufferAttribute(to, 3) : a);
  out.setIndex(g.index);
  const p = [0, 0, 0];
  // An expression moves a point of the new face to where the same expression of the old one would.
  out.morphAttributes.position = (g.morphAttributes.position ?? []).map((m) => {
    const src = m.array as Float32Array;
    const d = new Float32Array(src.length);
    for (let i = 0; i < src.length / 3; i++) {
      const k = i * 3;
      if (!src[k] && !src[k + 1] && !src[k + 2]) continue;
      for (let c = 0; c < 3; c++) p[c] = from[k + c] + src[k + c];
      move(p, 0, part(i));
      for (let c = 0; c < 3; c++) d[k + c] = p[c] - to[k + c];
    }
    const a = new BufferAttribute(d, 3);
    a.name = m.name;
    return a;
  });
  return out;
}

/** Expressions of several pieces, one after the other; a piece without one stays still. */
function joined(parts: BufferGeometry[]) {
  const names = [...new Set(parts.flatMap((g) => (g.morphAttributes.position ?? []).map((m) => m.name)))];
  const n = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  return names.map((name) => {
    const d = new Float32Array(n * 3);
    let at = 0;
    for (const g of parts) {
      const m = (g.morphAttributes.position ?? []).find((x) => x.name === name);
      if (m) d.set(m.array, at);
      at += g.attributes.position.count * 3;
    }
    const a = new BufferAttribute(d, 3);
    a.name = name;
    return a;
  });
}

/** Worn on the head, not on the face. */
const LOOSE = ['acc_flower', 'acc_beanie', 'acc_bow'];

/** A person: one skeleton, a body with its clothes and hair, and a face that moves. */
export class Doll {
  readonly root = new Group();
  readonly bones = {} as Record<BoneName, Bone>;
  /** Where every joint is while standing still. */
  readonly rest = {} as Record<BoneName, Vector3>;
  readonly face: SkinnedMesh;
  readonly body: SkinnedMesh;
  readonly look: Look;
  private shapes = new Map<string, number>();

  constructor(set: ModelSet, look: Look, material: Material) {
    this.look = look;
    const rig = (set.extra.rig as Record<string, Rig>)[look.figure];
    const plan = set.extra.head as HeadPlan;
    const move = shaper(plan, look.face);
    const list: Bone[] = [];
    for (const [name, parent, at] of rig) {
      const b = new Bone();
      b.name = name;
      const p = [...at];
      if (name === 'eyeL' || name === 'eyeR') move(p, 0, 'face');
      this.rest[name] = new Vector3(p[0], p[1], p[2]);
      b.position.copy(this.rest[name]);
      if (parent) {
        b.position.sub(this.rest[parent]);
        this.bones[parent].add(b);
      } else this.root.add(b);
      this.bones[name] = b;
      list.push(b);
    }
    const skeleton = new Skeleton(
      list,
      list.map((b) => {
        const p = this.rest[b.name as BoneName];
        return new Matrix4().makeTranslation(-p.x, -p.y, -p.z);
      }),
    );
    const piece = (n: string | null, on: 'body' | 'worn' | 'face' = 'body') => {
      if (!n) return [];
      const g = set.get(n).solid!;
      return [on === 'body' ? g : shaped(g, plan, look, on === 'worn')];
    };
    const acc = look.accessory;
    const bodyParts = [...piece(look.outfit), ...piece(look.hair, 'worn'), ...piece(acc, acc && LOOSE.includes(acc) ? 'worn' : 'face')];
    // A beard belongs to the face: it moves with the mouth.
    const headParts = [...piece(look.head, 'face'), ...piece(look.beard, 'face')];
    const shapes = joined(headParts);
    const face = dress(headParts, look, plan);
    face.morphTargetsRelative = true;
    face.morphAttributes.position = shapes;
    const make = (g: BufferGeometry) => {
      const m = new SkinnedMesh(g, material);
      m.castShadow = m.receiveShadow = true;
      // Wide enough for every pose, so that nothing is measured again while we move.
      m.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 2);
      m.bind(skeleton, new Matrix4());
      this.root.add(m);
      return m;
    };
    this.body = make(dress(bodyParts, look));
    this.face = make(face);
    shapes.forEach((a, i) => this.shapes.set(a.name, i));
    this.face.morphTargetInfluences = shapes.map(() => 0);
  }

  shape(name: string, amount: number) {
    const i = this.shapes.get(name);
    if (i !== undefined) this.face.morphTargetInfluences![i] = amount;
  }

  dispose() {
    this.body.geometry.dispose();
    this.face.geometry.dispose();
    this.body.skeleton.dispose();
    this.root.removeFromParent();
  }
}
