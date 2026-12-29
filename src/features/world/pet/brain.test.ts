import { describe, expect, it } from 'vitest';
import { dist, obstacles, random } from '../island/map';
import { type Ball, Brain, flight, FLIGHT, type Human, type News, ORDERS } from './brain';

const blocks = obstacles(new Set(['tree', 'flowers', 'pond', 'lanterns', 'lampions']), 8);
const me = (x = 0, z = 6, yaw = 0, speed = 0): Human => ({ x, z, yaw, speed });
const run = (b: Brain, secs: number, who: () => Human, f?: () => void) => {
  for (let t = 0; t < secs; t += 1 / 60) {
    b.step(1 / 60, [who(), null], blocks, false);
    f?.();
  }
};

describe('the head of our pet', () => {
  it('comes along when I walk, and sits down when I stand', () => {
    const b = new Brain(false, random(4));
    b.put({ x: 4, z: 12 });
    const who = me();
    let far = 0;
    run(b, 6, () => ((who.z -= 1.7 / 60), (who.speed = 1.7), (who.yaw = Math.PI), who));
    for (let i = 0; i < 300; i++) {
      who.z += 1.7 / 60;
      who.yaw = 0;
      b.step(1 / 60, [who, null], blocks, false);
      far = Math.max(far, dist(b, who));
    }
    expect(far).toBeLessThan(4.5);
    who.speed = 0;
    run(b, 6, () => who);
    expect(dist(b, who)).toBeLessThan(3.5);
    expect(b.speed).toBe(0);
    expect(b.move).not.toBeNull();
  });
  it('is there after a journey through the clouds', () => {
    const b = new Brain(true, random(4));
    b.put({ x: 0, z: 6 });
    run(b, 0.2, () => me(-22, -4));
    expect(dist(b, me(-22, -4))).toBeLessThan(4);
  });
  it('falls asleep in the end', () => {
    const b = new Brain(false, () => 0.99);
    b.put({ x: 1, z: 6 });
    run(b, 80, () => me());
    expect(b.move).toBe('sleep');
  });
  it('does everything one asks, and is free again', () => {
    for (const dog of [true, false])
      for (const o of ORDERS)
        for (const [x, z] of [
          [0, 6],
          [20, 14],
          [-15, -3],
          [27, 2.6],
          [-1, -24],
        ]) {
          const b = new Brain(dog, random(9));
          const said: News[] = [];
          b.tell = (n) => said.push(n);
          b.put({ x: x + 1, z });
          b.order(o, me(x, z, 2), 0, blocks);
          expect(b.busy).toBe(true);
          run(b, 26, () => me(x, z, 2));
          expect(b.ball).toBeNull();
          expect(b.bowl).toBeNull();
          expect(b.foam).toBe(false);
          expect(said).toContain('glad');
          expect(dist(b, me(x, z))).toBeLessThan(6);
        }
  });
  it('fetches the ball: in the air, in its mouth, at my feet', () => {
    const b = new Brain(true, random(9));
    b.put({ x: 1, z: 6 });
    b.order('play', me(), 0, blocks);
    const seen: (Ball['s'] | null)[] = [];
    run(
      b,
      20,
      () => me(),
      () => {
        const s = b.ball?.s ?? null;
        if (seen[seen.length - 1] !== s) seen.push(s);
      },
    );
    expect(seen).toEqual(['fly', 'held', 'down', null]);
  });
  it('lets the ball land where it was thrown', () => {
    const b = { s: 'fly' as const, x0: 0, z0: 0, x1: 4, z1: 3, t0: 10 };
    expect(flight(b, 9).away).toBe(true);
    expect(flight(b, 10 + FLIGHT / 2).up).toBeGreaterThan(1.5);
    expect(flight(b, 10 + FLIGHT + 2)).toMatchObject({ x: 4, z: 3, up: 0 });
  });
});
