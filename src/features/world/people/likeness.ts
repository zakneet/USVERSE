import type { Face } from '@/design/components/avatar-spec';

/** How the head was modelled (tools/art/people.py): its size, where it turns, the eyes and the mouth. */
export type HeadPlan = { scale: number; neck: [number, number, number]; drop: number; eye: [number, number, number]; mouth: number; curve: number };

const ss = (x: number, a: number, b: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bell = (x: number, w: number) => Math.exp(-((x / w) ** 2));

/** The middle line of an eyebrow above a point. */
const browAt = (a: number) => {
  const t = Math.max(0, Math.min(1, (a - 0.02) / 0.056));
  return 1.58 + 0.0105 * Math.sin(t * Math.PI * 0.86) - 0.004 * t;
};

/** What a piece is to the face: part of it, an eyebrow, or only worn on the head. */
export type Part = 'face' | 'brow' | 'worn';

/**
 * Turns the drawn face into somebody's: moves one point, given and returned in
 * the person's own measures. Everything fades out before the neck and the back
 * of the head, so that any hair still fits.
 */
export function shaper(plan: HeadPlan, f: Face) {
  const { scale, neck, drop, eye, mouth, curve } = plan;
  return (out: Float32Array | number[], at: number, part: Part) => {
    let x = (out[at] - neck[0]) / scale + neck[0];
    let y = (out[at + 1] + drop - neck[1]) / scale + neck[1];
    let z = (out[at + 2] - neck[2]) / scale + neck[2];
    const s = x < 0 ? -1 : 1;
    let a = Math.abs(x);
    const front = ss(z, 0.02, 0.07);
    if (part !== 'worn') {
      if (part === 'brow') y = browAt(a) + (y - browAt(a)) * (1 + 0.5 * f.brow);
      // Lips first, while their line is where it was drawn.
      const q = y - mouth - curve * a * a;
      const lips = bell(q, 0.014) * (1 - ss(a, 0.022, 0.04)) * ss(z, 0.08, 0.1);
      y += q * 0.5 * f.lips * lips;
      z += 0.0035 * f.lips * lips;
      a *= 1 + (f.mouth < 0 ? 0.09 : 0.14) * f.mouth * bell(y - mouth - 0.004, 0.02) * (1 - ss(a, 0.035, 0.075)) * front;
      const n = (1 - ss(a, 0.012, 0.034)) * ss(z, 0.095, 0.115);
      const tip = bell(y - 1.493, 0.022);
      a *= 1 + 0.3 * f.nose * n * bell(y - 1.497, 0.026);
      y -= 0.005 * f.noseLong * n * tip;
      z += 0.0035 * f.noseLong * n * tip;
      // The eye keeps its own shape: it grows and moves as a whole. The middle of the nose stays where it is.
      const e = (1 - ss(Math.hypot(a - eye[0], (y - eye[1]) * 0.9), 0.04, 0.074)) * front * Math.min(1, a / 0.013);
      const k = 1 + 0.11 * f.eyes * e;
      a = eye[0] + (a - eye[0]) * k + 0.005 * f.gap * e;
      y = eye[1] + (y - eye[1]) * k;
      z = eye[2] + (z - eye[2]) * k;
      // The jaw closes in around the mouth without pinching it.
      a *= 1 + 0.13 * f.jaw * ss(a, 0.016, 0.07) * bell(y - 1.432, 0.036) * ss(y, 1.345, 1.4);
      y -= 0.015 * f.long * ss(1.5 - y, 0, 0.09) * ss(y, 1.335, 1.39);
    }
    a *= 1 + 0.075 * f.wide * ss(y, 1.36, 1.46);
    out[at] = neck[0] + (s * a - neck[0]) * scale;
    out[at + 1] = neck[1] + (y - neck[1]) * scale - drop;
    out[at + 2] = neck[2] + (z - neck[2]) * scale;
  };
}

/** How dark a day-old beard makes the skin at a point, 0 to 1. */
export function stubble(plan: HeadPlan, px: number, py: number, pz: number) {
  const a = Math.abs((px - plan.neck[0]) / plan.scale + plan.neck[0]);
  const y = (py + plan.drop - plan.neck[1]) / plan.scale + plan.neck[1];
  const z = (pz - plan.neck[2]) / plan.scale + plan.neck[2];
  const q = y - plan.mouth - plan.curve * a * a;
  const cheek = ss(1.462 + 0.045 * ss(a, 0.045, 0.115) - y, 0, 0.022) * ss(y, 1.358, 1.385) * ss(z, -0.025, 0.02);
  const lip = (1 - ss(Math.abs(q - 0.0215), 0.006, 0.015)) * (1 - ss(a, 0.028, 0.046)) * ss(z, 0.06, 0.09);
  const mouth = Math.exp(-((a / 0.03) ** 4) - ((q + 0.0015) / 0.0115) ** 4);
  return Math.max(cheek, lip) * (1 - mouth);
}
