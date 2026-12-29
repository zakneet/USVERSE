import { describe, expect, it } from 'vitest';
import { type Body, type Box, detour, walk } from './walk';

const ROOM: Box = { x0: -6.6, z0: -2.6, x1: 6.6, z1: 2.6 };
const WALLS: Box[] = [
  { x0: -0.2, z0: -2.6, x1: 0.2, z1: 1.06 },
  { x0: -0.2, z0: 2.0, x1: 0.2, z1: 2.6 },
  { x0: 3, z0: 0.2, x1: 3.9, z1: 1 },
  { x0: -3.9, z0: 0.2, x1: -3, z1: 1 },
];
describe('walking in the tower', () => {
  it('finds the way around things, through the gate', () => {
    for (const [from, to] of [
      [-2.5, 1.68],
      [2.5, -1.68],
      [-6, 6],
      [5.6, -5.6],
    ])
      for (const z of [-2, -1.6, 0.6, 2.1])
        for (const z2 of [-2, 0.4, 1.9]) {
          const b: Body = { x: from, z, yaw: 0, speed: 0 };
          let t = 0;
          for (; t < 12 && Math.hypot(b.x - to, b.z - z2) > 0.2; t += 1 / 60) {
            const q = detour(b, { x: to, z: z2 }, ROOM, WALLS);
            const d = Math.max(1e-3, Math.hypot(q.x - b.x, q.z - b.z));
            walk(b, { x: (q.x - b.x) / d, z: (q.z - b.z) / d }, 1 / 60, ROOM, WALLS);
          }
          expect(t, `${from},${z} to ${to},${z2}`).toBeLessThan(9);
        }
  });
  it('never ends inside a wall', () => {
    const b: Body = { x: -1, z: 0, yaw: 0, speed: 0 };
    for (let i = 0; i < 900; i++) {
      walk(b, { x: Math.cos(i / 80), z: Math.sin(i / 9) }, 1 / 30, ROOM, WALLS);
      for (const w of WALLS) expect(b.x > w.x0 && b.x < w.x1 && b.z > w.z0 && b.z < w.z1).toBe(false);
      expect(b.x > ROOM.x0 && b.x < ROOM.x1 && b.z > ROOM.z0 && b.z < ROOM.z1).toBe(true);
    }
  });
});
