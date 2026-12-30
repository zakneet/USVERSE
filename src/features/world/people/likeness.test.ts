import { describe, expect, it } from 'vitest';
import { normalizeAvatar, plainFace } from '@/design/components/avatar-spec';
import { type HeadPlan, shaper, stubble } from './likeness';
import { lookOf } from './look';

const plan: HeadPlan = { scale: 1.3, neck: [0, 1.385, -0.01], drop: 0.1092, eye: [0.0495, 1.531, 0.087], mouth: 1.4418, curve: 5.5 };
/** From the measures of the model to those of the finished head. */
const at = (x: number, y: number, z: number) => [plan.neck[0] + (x - plan.neck[0]) * 1.3, plan.neck[1] + (y - plan.neck[1]) * 1.3 - plan.drop, plan.neck[2] + (z - plan.neck[2]) * 1.3];
const POINTS = [at(0.05, 1.53, 0.12), at(-0.02, 1.442, 0.118), at(0.1, 1.44, 0.03), at(0, 1.49, 0.145), at(0, 1.7, 0), at(0.02, 1.34, 0.02)];

describe('the shape of a face', () => {
  it('leaves the drawn face alone when nothing was chosen', () => {
    const move = shaper(plan, plainFace());
    for (const p of POINTS) {
      const q = [...p];
      move(q, 0, 'face');
      q.forEach((v, i) => expect(v).toBeCloseTo(p[i], 6));
    }
  });
  it('moves both sides alike and never the neck', () => {
    const move = shaper(plan, { ...plainFace(), wide: 1, long: 1, jaw: -1, eyes: 1, gap: 1, nose: 1, mouth: -1 });
    for (const [x, y, z] of POINTS) {
      const [a, b] = [
        [x, y, z],
        [-x, y, z],
      ];
      move(a, 0, 'face');
      move(b, 0, 'face');
      expect(a[0]).toBeCloseTo(-b[0], 6);
      expect(a[1]).toBeCloseTo(b[1], 6);
    }
    const neck = at(0.05, 1.33, 0);
    const q = [...neck];
    move(q, 0, 'face');
    q.forEach((v, i) => expect(v).toBeCloseTo(neck[i], 6));
  });
  it('never folds the skin over: what is further out stays further out', () => {
    for (const f of [{ eyes: 1 }, { eyes: 1, gap: -1 }, { gap: -1, nose: -1 }, { eyes: -1, gap: 1, nose: 1 }, { wide: -1, jaw: -1, mouth: -1 }, { mouth: 1, jaw: 1 }]) {
      const move = shaper(plan, { ...plainFace(), ...f });
      for (let y = 1.4; y < 1.6; y += 0.01) {
        let last = -1;
        for (let x = 0; x < 0.11; x += 0.001) {
          const q = at(x, y, 0.12);
          move(q, 0, 'face');
          expect(q[0], `${JSON.stringify(f)} at ${x.toFixed(3)}, ${y.toFixed(2)}`).toBeGreaterThan(last);
          last = q[0];
        }
      }
    }
  });
  it('grows a beard on the jaw, not on the lips or the forehead', () => {
    const on = (x: number, y: number, z: number) => stubble(plan, ...(at(x, y, z) as [number, number, number]));
    expect(on(0.06, 1.425, 0.09)).toBeGreaterThan(0.6);
    expect(on(0, 1.442, 0.12)).toBeLessThan(0.1);
    expect(on(0, 1.62, 0.12)).toBe(0);
  });
});

describe('avatars from before', () => {
  const old = { skin: 0, hair: 'curly', hairColor: 3, eyes: 'round', accessory: 'none', blush: true } as const;
  it('look the same: same pieces, same eyes, no beard, still to be asked', () => {
    const a = normalizeAvatar(old);
    expect(a).toMatchObject({ ...old, beard: 'none', iris: null, tone: null, dye: null, outfit: null, made: null, face: plainFace() });
    const look = lookOf({ avatar: old, accent: 'rose', presentation: null, seed: 0 });
    expect(look).toMatchObject({ hair: 'hair_curly', head: 'head_n', beard: null, stubble: 0, accessory: null });
    expect(look.outfit).toBe('sweater_n');
  });
  it('survive anything that was saved', () => {
    const a = normalizeAvatar({ skin: 99, tone: 4, dye: 'red', iris: -1, beard: 'x', face: { nose: 7, jaw: 'a' }, made: 'yes' } as never);
    expect(a).toMatchObject({ tone: null, dye: null, iris: null, beard: 'none', made: null });
    expect(a.face).toMatchObject({ nose: 1, jaw: 0 });
  });
  it('are not rebuilt when only the answer was saved', () => {
    const k = (made: 'kept' | null) => lookOf({ avatar: { ...old, made }, accent: 'rose', presentation: null, seed: 0 }).key;
    expect(k('kept')).toBe(k(null));
  });
});
