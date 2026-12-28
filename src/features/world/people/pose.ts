import { Matrix4, Quaternion, Vector3 } from 'three';
import type { BoneName } from './doll';

/**
 * A pose is a row of numbers: angles in radians, places in metres in the
 * person's own frame (feet at 0, looking along +z, left hand at +x). Hands and
 * feet can be given by where they are; the joints in between are worked out.
 */
export const CHANNELS = [
  // Hips: shift, then lean forward, turn, roll. Spine and head: the same three angles.
  ...(['hx', 'hy', 'hz', 'hp', 'ht', 'hr', 'sp', 'st', 'sr', 'np', 'nt', 'nr'] as const),
  // Arms: swing forward, lift sideways, twist, bend, forearm turn, wrist; reach (0..1) for a place, elbow out.
  ...(['Ls', 'Ll', 'Lt', 'Lb', 'Lp', 'Lw', 'Lk', 'Lx', 'Ly', 'Lz', 'Le'] as const),
  ...(['Rs', 'Rl', 'Rt', 'Rb', 'Rp', 'Rw', 'Rk', 'Rx', 'Ry', 'Rz', 'Re'] as const),
  // Feet: place, heel up, turned out, knee out, toes bent.
  ...(['lx', 'ly', 'lz', 'lp', 'lt', 'lo', 'le'] as const),
  ...(['rx', 'ry', 'rz', 'rp', 'rt', 'ro', 're'] as const),
  // Face.
  ...(['smile', 'open', 'kiss', 'glad', 'sad', 'up', 'lid', 'winkL', 'winkR', 'ex', 'ey', 'breath'] as const),
] as const;
export type Channel = (typeof CHANNELS)[number];
export const N = CHANNELS.length;
export const C = Object.fromEntries(CHANNELS.map((c, i) => [c, i])) as Record<Channel, number>;
export type Pose = Float32Array;

export const FOOT = 0.093;

/** Standing at ease. */
export function stand(p: Pose, wide = 0) {
  p.fill(0);
  p[C.lx] = FOOT;
  p[C.rx] = -FOOT;
  p[C.lt] = 0.12;
  p[C.rt] = -0.12;
  p[C.lo] = 0.12;
  p[C.ro] = 0.12;
  p[C.Ll] = p[C.Rl] = 0.14 + wide;
  p[C.Ls] = p[C.Rs] = 0.04;
  p[C.Lb] = p[C.Rb] = 0.3;
  p[C.Lp] = p[C.Rp] = 0.35;
  p[C.Le] = p[C.Re] = 0.5;
  p[C.smile] = 0.35;
}

/** Sets several channels at once; `both` writes the left and the right side alike. */
export function put(p: Pose, v: Partial<Record<Channel, number>>) {
  for (const k in v) p[C[k as Channel]] = v[k as Channel]!;
}
export const SIDES = ['L', 'R'] as const;
export type Side = (typeof SIDES)[number];
type ArmKey = 's' | 'l' | 't' | 'b' | 'p' | 'w' | 'k' | 'x' | 'y' | 'z' | 'e';
type LegKey = 'x' | 'y' | 'z' | 'p' | 't' | 'o' | 'e';
export function arm(p: Pose, side: Side, v: Partial<Record<ArmKey, number>>) {
  for (const k in v) p[C[`${side}${k as ArmKey}` as Channel]] = v[k as ArmKey]!;
}
export function leg(p: Pose, side: Side, v: Partial<Record<LegKey, number>>) {
  const s = side === 'L' ? 'l' : 'r';
  for (const k in v) p[C[`${s}${k as LegKey}` as Channel]] = v[k as LegKey]!;
}
/** Both hands go to places mirrored left and right. */
export function hands(p: Pose, x: number, y: number, z: number, e = 0.5, more: Partial<Record<ArmKey, number>> = {}) {
  arm(p, 'L', { k: 1, x, y, z, e, ...more });
  arm(p, 'R', { k: 1, x: -x, y, z, e, ...more });
}

type Bones = Record<BoneName, { position: Vector3; quaternion: Quaternion }>;
type Rest = Record<BoneName, Vector3>;
export const ARM_REST = (42 * Math.PI) / 180;

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const q1 = new Quaternion();
const q2 = new Quaternion();
const q3 = new Quaternion();
const qHips = new Quaternion();
const qChest = new Quaternion();
const qArm = new Quaternion();
const qFore = new Quaternion();
const hang = { L: new Quaternion().setFromAxisAngle(Z, ARM_REST), R: new Quaternion().setFromAxisAngle(Z, -ARM_REST) };
const hangBack = { L: hang.L.clone().invert(), R: hang.R.clone().invert() };
const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const v4 = new Vector3();
const u = new Vector3();
const w = new Vector3();
const x = new Vector3();
const m1 = new Matrix4();
const m2 = new Matrix4();
const pHips = new Vector3();
const pChest = new Vector3();

const turn = (q: Quaternion, yaw: number, pitch: number, roll: number) => q.setFromAxisAngle(Y, yaw).multiply(q3.setFromAxisAngle(X, pitch)).multiply(q3.setFromAxisAngle(Z, roll));

/** Turns the direction `from` onto `to`, with the side `fromSide` ending up towards `toSide`. */
function aim(out: Quaternion, from: Vector3, fromSide: Vector3, to: Vector3, toSide: Vector3) {
  u.copy(from).normalize();
  w.copy(fromSide).addScaledVector(u, -fromSide.dot(u)).normalize();
  x.crossVectors(w, u);
  m1.makeBasis(x, u, w).transpose();
  u.copy(to).normalize();
  w.copy(toSide).addScaledVector(u, -toSide.dot(u));
  if (w.lengthSq() < 1e-8) w.set(u.y, u.z, u.x).addScaledVector(u, -(u.x * u.y + u.y * u.z + u.z * u.x));
  w.normalize();
  x.crossVectors(w, u);
  m2.makeBasis(x, u, w).multiply(m1);
  return out.setFromRotationMatrix(m2);
}

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Where the ankle is for a foot standing at (x, y, z), turned and with its heel up (or its toes up). */
function ankle(out: Vector3, px: number, py: number, pz: number, pitch: number, yaw: number, height: number) {
  const front = pitch > 0 ? 0.095 : -0.055;
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  // Turned around the ball of the foot or around the heel.
  const y = height * c - -front * s;
  const z = front + height * s + -front * c;
  return out.set(px + Math.sin(yaw) * z, py + y, pz + Math.cos(yaw) * z);
}

/** Puts the bones where the pose wants them. */
export function solve(p: Pose, bones: Bones, rest: Rest) {
  // Trunk and head.
  bones.hips.position.set(rest.hips.x + p[C.hx], rest.hips.y + p[C.hy], rest.hips.z + p[C.hz]);
  pHips.copy(bones.hips.position);
  turn(qHips, p[C.ht], p[C.hp], p[C.hr]);
  bones.hips.quaternion.copy(qHips);
  turn(bones.spine.quaternion, p[C.st] * 0.4, p[C.sp] * 0.45, p[C.sr] * 0.45);
  turn(bones.chest.quaternion, p[C.st] * 0.6, p[C.sp] * 0.55 - p[C.breath] * 0.02, p[C.sr] * 0.55);
  turn(bones.neck.quaternion, p[C.nt] * 0.35, p[C.np] * 0.35 + p[C.breath] * 0.012, p[C.nr] * 0.35);
  turn(bones.head.quaternion, p[C.nt] * 0.65, p[C.np] * 0.65, p[C.nr] * 0.65);
  turn(bones.eyeL.quaternion, p[C.ex], p[C.ey], 0);
  bones.eyeR.quaternion.copy(bones.eyeL.quaternion);
  // Chest in the person's frame.
  qChest.copy(qHips).multiply(bones.spine.quaternion);
  pChest.copy(bones.spine.position).applyQuaternion(qHips).add(pHips);
  pChest.add(v1.copy(bones.chest.position).applyQuaternion(qChest));
  qChest.multiply(bones.chest.quaternion);

  for (const side of SIDES) {
    const s = side === 'L' ? 1 : -1;
    const at = C[`${side}s` as Channel];
    const [swing, lift, twist, bend, pron, wrist, reach] = [p[at], p[at + 1], p[at + 2], p[at + 3], p[at + 4], p[at + 5], clamp(p[at + 6], 0, 1)];
    const upper = rest[`fore${side}`].distanceTo(rest[`arm${side}`]);
    const fore = rest[`hand${side}`].distanceTo(rest[`fore${side}`]);
    qArm
      .setFromAxisAngle(X, -swing)
      .multiply(q3.setFromAxisAngle(Z, s * lift))
      .multiply(q3.setFromAxisAngle(Y, s * twist));
    qFore.setFromAxisAngle(X, -clamp(bend, 0, 2.6));
    if (reach > 0) {
      const armBone = bones[`arm${side}`];
      v1.copy(armBone.position).applyQuaternion(qChest).add(pChest);
      v2.set(p[at + 7], p[at + 8], p[at + 9])
        .sub(v1)
        .applyQuaternion(q1.copy(qChest).invert());
      const d = clamp(v2.length(), Math.abs(upper - fore) + 0.03, (upper + fore) * 0.998);
      const theta = Math.PI - Math.acos(clamp((upper * upper + fore * fore - d * d) / (2 * upper * fore), -1, 1));
      v3.set(0, -upper - fore * Math.cos(theta), fore * Math.sin(theta));
      const e = p[at + 10];
      // The elbow hangs down and out: the forearm folds away from it.
      v4.set(-s * Math.sin(e), Math.cos(e), 0.35);
      aim(q1, v3, Z, v2, v4);
      q2.setFromAxisAngle(X, -theta);
      qArm.slerp(q1, reach);
      qFore.slerp(q2, reach);
    }
    bones[`arm${side}`].quaternion.copy(qArm).multiply(hangBack[side]);
    qFore.multiply(q3.setFromAxisAngle(Y, s * pron * 0.55));
    bones[`fore${side}`].quaternion.copy(hang[side]).multiply(qFore).multiply(hangBack[side]);
    q1.setFromAxisAngle(Y, s * pron * 0.45).multiply(q3.setFromAxisAngle(Z, -s * wrist));
    bones[`hand${side}`].quaternion.copy(hang[side]).multiply(q1).multiply(hangBack[side]);
  }

  for (const side of SIDES) {
    const s = side === 'L' ? 1 : -1;
    const at = side === 'L' ? C.lx : C.rx;
    const [pitch, yaw, out, toes] = [p[at + 3], p[at + 4], p[at + 5], p[at + 6]];
    ankle(v2, p[at], p[at + 1], p[at + 2] + rest[`foot${side}`].z, pitch, yaw, rest[`foot${side}`].y);
    const legBone = bones[`leg${side}`];
    v1.copy(legBone.position).applyQuaternion(qHips).add(pHips);
    q1.copy(qHips).invert();
    v2.sub(v1).applyQuaternion(q1);
    const thigh = bones[`shin${side}`].position;
    const shin = bones[`foot${side}`].position;
    const a = thigh.length();
    const b = shin.length();
    const d = clamp(v2.length(), 0.12, (a + b) * 0.9995);
    const theta = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
    q2.setFromAxisAngle(X, theta);
    v3.copy(shin).applyQuaternion(q2).add(thigh);
    v4.set(s * Math.sin(out + yaw * s * 0.5), 0.02, Math.cos(out + yaw * s * 0.5)).applyQuaternion(q1);
    aim(legBone.quaternion, v3, Z, v2, v4);
    bones[`shin${side}`].quaternion.copy(q2);
    q1.copy(qHips).multiply(legBone.quaternion).multiply(q2).invert();
    turn(q2, yaw, pitch, 0);
    bones[`foot${side}`].quaternion.copy(q1).multiply(q2);
    bones[`toe${side}`].quaternion.setFromAxisAngle(X, -toes);
  }
}
