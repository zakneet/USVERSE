import { Bone, BufferAttribute, BufferGeometry, Group, InstancedBufferGeometry, type Material, Matrix4, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import type { ModelSet } from '../engine/models';
import { type CoatName, coatAt, eyesOf, type Marks, type RGB, type Species } from './coat';
import { type BeastContext, type BeastMove, C, gait, idle, MOVES, N, type Paw, PAWS, type Pose, stride } from './prowl';

const LIMBS = { fl: ['farmL', 'foreL', 'pawL', null], fr: ['farmR', 'foreR', 'pawR', null], bl: ['thighL', 'shinL', 'footL', 'hockL'], br: ['thighR', 'shinR', 'footR', 'hockR'] } as const;
type BoneName =
  'hips' | 'spine' | 'chest' | 'neck' | 'head' | 'jaw' | `${'eye' | 'lid' | 'ear' | 'farm' | 'fore' | 'paw' | 'thigh' | 'shin' | 'hock' | 'foot'}${'L' | 'R'}` | `tail${1 | 2 | 3 | 4 | 5}`;
export type PetLook = { kind: Species; coat: CoatName; collar: RGB };

/** The island's own cat. */
export const MOCHI: PetLook = { kind: 'cat', coat: 'calico', collar: [0.6, 0.03, 0.09] };

const COAT = 2;
const COLLAR = 3;
const IRIS = 8;
const EYES: Record<Species, RGB> = { cat: [0.34, 0.5, 0.09], dog: [0.2, 0.085, 0.024] };

/** The animal in its own colours: skin, eyes and collar, and the coat that grows on it. */
function paint(src: BufferGeometry, look: PetLook, marks: Marks, shells: number) {
  const n = src.attributes.position.count;
  const pos = src.attributes.position.array;
  const mat = new Uint8Array(src.attributes.aMat.array);
  const tint = new Uint8Array(src.attributes.aTint.array);
  const fur = new Uint8Array(n);
  const eye = eyesOf(look.coat) ?? EYES[look.kind];
  for (let i = 0; i < n; i++) {
    const slot = mat[i * 4 + 3];
    if (slot > 200) continue;
    const c = slot === COAT ? coatAt(look.coat, marks, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) : slot === COLLAR ? look.collar : slot === IRIS ? eye : null;
    if (slot === COAT) {
      fur[i] = mat[i * 4 + 2];
      mat[i * 4 + 2] = 0;
    }
    mat[i * 4 + 3] = 0;
    if (c) for (let k = 0; k < 3; k++) tint[i * 4 + k] = Math.min(255, Math.round(tint[i * 4 + k] * Math.sqrt(Math.max(0, c[k]))));
  }
  const share = (g: BufferGeometry) => {
    for (const k of ['position', 'normal', 'uv0', 'skinIndex', 'skinWeight'] as const) g.setAttribute(k, src.attributes[k]);
    g.setAttribute('aTint', at);
    g.setAttribute('aMat', am);
    return g;
  };
  const at = new BufferAttribute(tint, 4, true);
  const am = new BufferAttribute(mat, 4);
  const skin = share(new BufferGeometry());
  skin.setIndex(src.index);
  const coat = share(new InstancedBufferGeometry()) as InstancedBufferGeometry;
  coat.instanceCount = shells;
  coat.setAttribute('aFur', new BufferAttribute(fur, 1, true));
  const from = src.index!.array;
  const keep: number[] = [];
  for (let i = 0; i < from.length; i += 3) if (fur[from[i]] + fur[from[i + 1]] + fur[from[i + 2]] > 9) keep.push(from[i], from[i + 1], from[i + 2]);
  coat.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(keep) : new Uint16Array(keep), 1));
  return { skin, coat };
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const q1 = new Quaternion();
const q2 = new Quaternion();
const q3 = new Quaternion();
const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const S = new Vector3();
const T = new Vector3();
const M = new Vector3();
const D = new Vector3();
const H = new Vector3();
const m1 = new Matrix4();
const m2 = new Matrix4();
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const turn = (q: Quaternion, yaw: number, pitch: number, roll: number) => q.setFromAxisAngle(Y, yaw).multiply(q3.setFromAxisAngle(X, pitch)).multiply(q3.setFromAxisAngle(Z, roll));

/** Turns a bone that lay along `a` at rest so that it lies along `b`, hinged on `axis`. */
function lay(out: Quaternion, a: Vector3, b: Vector3, axis: Vector3) {
  const frame = (m: Matrix4, along: Vector3, hinge: Vector3) => {
    v1.copy(along).normalize();
    v2.copy(hinge).addScaledVector(v1, -hinge.dot(v1)).normalize();
    v3.crossVectors(v2, v1);
    return m.makeBasis(v2, v1, v3);
  };
  frame(m1, a, X).transpose();
  return out.setFromRotationMatrix(frame(m2, b, axis).multiply(m1));
}

export type Stroll = { speed: number; up?: boolean; ground?: (x: number, z: number) => number; look?: Vector3 | null };

/** A living animal: its body, what it is doing, and what it does by itself. */
export class Pet {
  readonly root = new Group();
  readonly bones = {} as Record<BoneName, Bone>;
  readonly rest = {} as Record<BoneName, Vector3>;
  readonly look: PetLook;
  readonly skin: SkinnedMesh;
  readonly coat: SkinnedMesh;
  /** What it holds in its mouth hangs here. */
  readonly mouth = new Group();
  onStep: ((force: number) => void) | null = null;
  context: BeastContext = {};
  /** Body size against a cat's. */
  readonly size: number;
  private name: BeastMove | null = null;
  private since = 0;
  private time: number;
  private phase = 0;
  private pose: Pose = new Float32Array(N);
  private want: Pose = new Float32Array(N);
  private before: Pose = new Float32Array(N);
  private left: Pose = new Float32Array(N);
  private drift: Pose = new Float32Array(N);
  private key = '';
  private fresh = true;
  private blink = 2;
  private blinkAt = -9;
  private looked = [0, 0];
  private yaw = 0;
  private lean = 0;
  private age = 1;
  private parent = {} as Record<BoneName, BoneName | null>;
  private turned = {} as Record<BoneName, Quaternion>;
  private placed = {} as Record<BoneName, Vector3>;

  constructor(set: ModelSet, look: PetLook, skin: Material, fur: Material, shells: number, seed = 0) {
    this.look = look;
    this.time = seed * 5.1;
    const rig = (set.extra.rig as Record<string, [BoneName, BoneName | null, number[]][]>)[look.kind];
    const marks = (set.extra.marks as Record<string, Marks>)[look.kind];
    const list: Bone[] = [];
    for (const [name, parent, at] of rig) {
      const b = new Bone();
      b.name = name;
      this.rest[name] = new Vector3(at[0], at[1], at[2]);
      this.parent[name] = parent;
      this.turned[name] = new Quaternion();
      this.placed[name] = new Vector3();
      b.position.copy(this.rest[name]);
      if (parent) {
        b.position.sub(this.rest[parent]);
        this.bones[parent].add(b);
      } else this.root.add(b);
      this.bones[name] = b;
      list.push(b);
    }
    this.size = this.rest.hips.y / 0.265;
    const skeleton = new Skeleton(
      list,
      list.map((b) => {
        const p = this.rest[b.name as BoneName];
        return new Matrix4().makeTranslation(-p.x, -p.y, -p.z);
      }),
    );
    const parts = paint(set.get(look.kind).solid!, look, marks, shells);
    const make = (g: BufferGeometry, m: Material) => {
      const o = new SkinnedMesh(g, m);
      o.boundingSphere = new Sphere(new Vector3(0, 0.3, 0), 1.3);
      o.receiveShadow = true;
      o.bind(skeleton, new Matrix4());
      this.root.add(o);
      return o;
    };
    this.skin = make(parts.skin, skin);
    this.skin.castShadow = true;
    this.coat = make(parts.coat, fur);
    this.mouth.position.set(0, marks.eye[1] - this.rest.jaw.y - 0.048 * this.size, marks.eye[2] - this.rest.jaw.z + 0.05 * this.size);
    this.bones.jaw.add(this.mouth);
  }

  get doing() {
    return this.name;
  }

  /** Small ones have big heads and short legs: 0 is a baby, 1 grown up. */
  grow(age: number) {
    this.age = clamp(age, 0, 1);
    this.root.scale.setScalar(0.62 + 0.38 * this.age);
    this.bones.head.scale.setScalar(1.24 - 0.24 * this.age);
  }

  act(name: BeastMove | null, again = false) {
    if (name === this.name && !again) return;
    this.name = name;
    this.since = 0;
  }

  update(dt: number, d: Stroll) {
    this.time += dt;
    this.since += dt;
    const { want, pose, before, left, drift } = this;
    const dog = this.look.kind === 'dog';
    // Animals lean into their turns.
    const yaw = this.root.rotation.y;
    const spin = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) / Math.max(dt, 1e-3);
    this.yaw = yaw;
    this.lean += (clamp(spin * 0.09, -0.6, 0.6) * Math.min(1, d.speed / 2) - this.lean) * (1 - Math.exp(-dt * 6));
    const c: BeastContext = { ...this.context, dog, lean: this.name === 'pilot' ? (this.context.lean ?? 0) : -this.lean };
    const v = d.speed / this.root.scale.x;
    const moving = v > 0.05 && !d.up && !this.name;
    const was = this.phase;
    if (moving) this.phase = (this.phase + (v * dt) / stride(v, dog)) % 1;
    const key = d.up ? 'air' : (this.name ?? (moving ? 'go' : 'idle'));
    if (d.up) {
      if (this.key !== 'air') this.since = 0;
      MOVES.air(want, this.since, c);
    } else if (this.name) MOVES[this.name](want, this.since, c);
    else if (moving) gait(want, v, this.phase, this.time, c);
    else idle(want, this.time, c);
    if (c.mouth) want[C.jaw] = 0.32;
    if (d.look) this.lookAt(d.look, dt);
    else this.looked = this.looked.map((x) => x * Math.exp(-dt * 4));
    want[C.nt] += this.looked[0] * 0.6;
    want[C.dt] += this.looked[0] * 0.4;
    want[C.dp] += this.looked[1];
    want[C.ex] += this.looked[0] * 0.25;

    if (this.fresh) {
      left.fill(0);
      drift.fill(0);
      this.fresh = false;
    } else if (key !== this.key)
      for (let i = 0; i < N; i++) {
        left[i] = pose[i] - want[i];
        drift[i] = dt > 0 ? clamp((pose[i] - before[i]) / Math.max(dt, 0.008), -4, 4) * 0.4 : 0;
      }
    this.key = key;
    const w = key === 'go' || key === 'air' ? 15 : 9;
    const e = Math.exp(-w * dt);
    before.set(pose);
    for (let i = 0; i < N; i++) {
      const s = drift[i] + w * left[i];
      left[i] = (left[i] + s * dt) * e;
      drift[i] = (drift[i] - w * s * dt) * e;
      pose[i] = want[i] + left[i];
    }
    this.blinks(dt);
    this.solve(d.up ? null : (d.ground ?? null));
    if (moving && this.onStep)
      for (const f of [0, 0.5]) {
        if ((this.phase + f) % 1 < (was + f) % 1) this.onStep(clamp(0.2 + v * 0.12, 0, 0.8));
      }
  }

  private lookAt(at: Vector3, dt: number) {
    v1.copy(at);
    this.root.worldToLocal(v1);
    v1.y -= this.rest.head.y;
    let yaw = Math.atan2(v1.x, v1.z);
    const pitch = -Math.atan2(v1.y, Math.max(0.12, Math.hypot(v1.x, v1.z)));
    if (Math.abs(yaw) > 2.2) yaw = 0;
    const k = 1 - Math.exp(-dt * 5);
    this.looked[0] += (clamp(yaw, -1.15, 1.15) - this.looked[0]) * k;
    this.looked[1] += (clamp(pitch, -0.62, 0.5) - this.looked[1]) * k;
  }

  private blinks(dt: number) {
    this.blink -= dt;
    if (this.blink < 0) {
      this.blinkAt = this.time;
      this.blink = Math.random() < 0.2 ? 0.3 : 2 + Math.random() * 4;
    }
    const u = (this.time - this.blinkAt) / 0.2;
    if (u > 0 && u < 1) this.pose[C.lid] = Math.max(this.pose[C.lid], Math.sin(u * Math.PI) ** 0.6);
  }

  /** Puts every bone where the pose wants it. */
  private solve(ground: ((x: number, z: number) => number) | null) {
    const { bones, rest, turned, placed, parent, size: k } = this;
    const p = this.pose;
    /** Each paw's own ground; the body follows the lower ones and tilts with the slope. */
    const under = { fl: 0, fr: 0, bl: 0, br: 0 } as Record<Paw, number>;
    let tilt = 0;
    let drop = 0;
    if (ground) {
      const { x, y, z } = this.root.position;
      const s = Math.sin(this.root.rotation.y);
      const c = Math.cos(this.root.rotation.y);
      const g = this.root.scale.x;
      for (const n of PAWS) {
        const r = rest[LIMBS[n][2]];
        const i = C[`${n}x`];
        const px = (r.x + p[i] * k) * g;
        const pz = (r.z + p[i + 2] * k) * g;
        under[n] = clamp((ground(x + px * c + pz * s, z - px * s + pz * c) - y) / g, -0.14, 0.14);
      }
      const f = (under.fl + under.fr) / 2;
      const b = (under.bl + under.br) / 2;
      tilt = Math.atan2(b - f, (rest.pawL.z - rest.footL.z) * 1);
      drop = b;
    }
    const chain = (n: BoneName) => {
      const up = parent[n]!;
      turned[n].copy(turned[up]).multiply(bones[n].quaternion);
      placed[n].copy(bones[n].position).applyQuaternion(turned[up]).add(placed[up]);
    };
    bones.hips.position.set(rest.hips.x + p[C.hx] * k, rest.hips.y + p[C.hy] * k + drop, rest.hips.z + p[C.hz] * k);
    turn(bones.hips.quaternion, p[C.ht], p[C.hp] + tilt, p[C.hr]);
    turned.hips.copy(bones.hips.quaternion);
    placed.hips.copy(bones.hips.position);
    turn(bones.spine.quaternion, p[C.st] * 0.5, p[C.sp] * 0.5, p[C.sr] * 0.5);
    chain('spine');
    turn(bones.chest.quaternion, p[C.st] * 0.5, p[C.sp] * 0.5, p[C.sr] * 0.5);
    chain('chest');
    const b = 1 + p[C.breath] * 0.009;
    bones.chest.scale.set(b, b, 1);
    turn(bones.neck.quaternion, p[C.nt] * 0.5, p[C.np] * 0.55 - tilt * 0.5, p[C.nr] * 0.5);
    turn(bones.head.quaternion, p[C.nt] * 0.5 + p[C.dt], p[C.np] * 0.45 + p[C.dp] - tilt * 0.4, p[C.nr] * 0.5 + p[C.dr]);
    bones.jaw.quaternion.setFromAxisAngle(X, clamp(p[C.jaw], 0, 1.3) * 0.42);
    bones.eyeL.quaternion.setFromAxisAngle(Y, clamp(p[C.ex], -0.3, 0.3)).multiply(q3.setFromAxisAngle(X, clamp(p[C.ey], -0.2, 0.2)));
    bones.eyeR.quaternion.copy(bones.eyeL.quaternion);
    // Lids wait inside the head and come down over the eye.
    const lid = -1.02 + 1.76 * clamp(p[C.lid], 0, 1);
    bones.lidL.quaternion.setFromAxisAngle(Y, 0.2).multiply(q3.setFromAxisAngle(X, lid));
    bones.lidR.quaternion.setFromAxisAngle(Y, -0.2).multiply(q3.setFromAxisAngle(X, lid));
    const dog = this.look.kind === 'dog';
    for (const [n, s, a] of [
      ['earL', 1, p[C.earL]],
      ['earR', -1, p[C.earR]],
    ] as const)
      if (dog) turn(bones[n].quaternion, s * a * 0.3, -a * 0.2, s * -a * 0.55);
      else turn(bones[n].quaternion, s * a * 0.75, -a * 0.35, s * -a * 0.45);
    for (let i = 1; i <= 5; i++) {
      const wave = Math.sin(this.time * 2.1 - i * 0.7) * p[C.tw] * 0.03;
      turn(bones[`tail${i}` as BoneName].quaternion, p[C.ty] + wave, i === 1 ? p[C.tp] : p[C.tc], 0);
    }

    for (const n of PAWS) {
      const [an, bn, cn, hn] = LIMBS[n];
      const front = n[0] === 'f';
      const at = C[`${n}x`];
      const base: BoneName = front ? 'chest' : 'hips';
      // Where the leg starts and where its paw goes.
      S.copy(bones[an].position).applyQuaternion(turned[base]).add(placed[base]);
      T.copy(rest[cn]);
      T.x += p[at] * k;
      T.y += p[at + 1] * k + Math.abs(Math.sin(p[at + 3])) * 0.018 * k;
      T.z += p[at + 2] * k;
      const hang = p[front ? C.tuckF : C.tuckB];
      if (hang > 0.001) {
        v1.copy(T).sub(rest[base]).applyQuaternion(turned[base]).add(placed[base]);
        T.lerp(v1, hang);
      }
      T.y += under[n] * (1 - hang);
      const goal = placed[cn].copy(T);
      q1.copy(turned[base]);
      const knee = q2.setFromAxisAngle(X, 0).slerp(q1, 0.6);
      if (hn) {
        // The heel stands up, or lies flat when sitting.
        const near = 1 - clamp(S.distanceTo(T) / rest[an].distanceTo(rest[cn]), 0.4, 1);
        D.copy(rest[hn])
          .sub(rest[cn])
          .applyAxisAngle(X, -clamp(p[at + 4] + near * 0.9, -0.5, 1.3));
        if (hang > 0.001) D.applyQuaternion(q3.identity().slerp(turned[base], hang));
        T.add(D);
      }
      const la = rest[bn].distanceTo(rest[an]);
      const lb = rest[hn ?? cn].distanceTo(rest[bn]);
      D.copy(T).sub(S);
      const far = D.length();
      const d = clamp(far, Math.abs(la - lb) + 0.012, (la + lb) * 0.999);
      D.divideScalar(Math.max(far, 1e-6));
      const cosA = clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1);
      // Elbows point back, knees forward.
      M.set(p[at] * 2 * (front ? 0.5 : 1), front ? 0.12 : 0.25, front ? -1 : 1).applyQuaternion(knee);
      M.addScaledVector(D, -M.dot(D)).normalize();
      H.crossVectors(D, M).multiplyScalar(front ? 1 : -1);
      const kneeAt = placed[bn]
        .copy(S)
        .addScaledVector(D, la * cosA)
        .addScaledVector(M, la * Math.sqrt(1 - cosA * cosA));
      const end = placed[hn ?? cn].copy(S).addScaledVector(D, d);
      const put = (bone: BoneName, up: BoneName) => bones[bone].quaternion.copy(q3.copy(turned[up]).invert()).multiply(turned[bone]);
      const aim = (bone: BoneName, next: BoneName, from: Vector3, to: Vector3) => {
        lay(turned[bone], T.copy(rest[next]).sub(rest[bone]), D.copy(to).sub(from), H);
        put(bone, parent[bone]!);
      };
      aim(an, bn, S.clone(), kneeAt);
      aim(bn, hn ?? cn, kneeAt, end);
      if (hn) aim(hn, cn, end, goal);
      q2.identity().slerp(turned[base], hang);
      turned[cn].copy(q2).multiply(q3.setFromAxisAngle(X, p[at + 3] - (hang > 0.5 ? 0 : tilt * -0.8)));
      put(cn, parent[cn]!);
    }
  }

  dispose() {
    this.skin.geometry.dispose();
    this.coat.geometry.dispose();
    this.skin.skeleton.dispose();
    this.root.removeFromParent();
  }
}
