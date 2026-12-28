import { Bone, BufferAttribute, BufferGeometry, Group, type Material, Matrix4, Skeleton, SkinnedMesh, Vector3 } from 'three';
import type { ModelSet } from '../engine/models';
import type { Look } from './look';

const HAIR_SLOT = 2;
const SKIN_SLOT = 1;

/** Joins the chosen pieces into one mesh and paints them in the person's own colours. */
function dress(parts: BufferGeometry[], look: Look): BufferGeometry {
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
      r = [Math.sqrt(s[0] * (1 - 0.06 * b)), Math.sqrt(s[1] * (1 - 0.5 * b)), Math.sqrt(s[2] * (1 - 0.44 * b))];
    }
    for (let c = 0; c < 3; c++) tint[i * 4 + c] = Math.min(255, Math.round(tint[i * 4 + c] * r[c]));
    mat[i * 4 + 2] = 0;
    // The shader knows hair, dots and stripes by these numbers.
    mat[i * 4 + 3] = slot === HAIR_SLOT || slot === 7 ? 2 : slot === 9 ? 3 : slot === 10 ? 4 : 0;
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
    const list: Bone[] = [];
    for (const [name, parent, at] of rig) {
      const b = new Bone();
      b.name = name;
      this.rest[name] = new Vector3(...at);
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
    const piece = (n: string | null) => (n ? [set.get(n).solid!] : []);
    const bodyParts = [...piece(look.outfit), ...piece(look.hair), ...piece(look.accessory)];
    const headPart = set.get(look.head).solid!;
    const shapes = headPart.morphAttributes.position ?? [];
    const face = dress([headPart], look);
    face.morphTargetsRelative = true;
    face.morphAttributes.position = shapes;
    const make = (g: BufferGeometry) => {
      const m = new SkinnedMesh(g, material);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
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
