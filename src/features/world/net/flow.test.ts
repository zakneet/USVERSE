import { describe, expect, it } from 'vitest';
import { Flow, type Frame, type Packet, SharedClock } from './flow';

const say = (n: number): Packet => ({ k: 'say', n });

describe('important messages', () => {
  it('arrive once and in order, however shuffled', () => {
    const [a, b] = [new Flow(), new Flow()];
    const f = [1, 2, 3, 4].map((n) => a.push(say(n), 0));
    const got = [f[2], f[0], f[0], f[3], f[1], f[2]].flatMap((x) => b.take(x));
    expect(got.map((p) => p.n)).toEqual([1, 2, 3, 4]);
    a.forget(b.heard);
    expect(a.waiting).toBe(0);
  });
  it('are sent again until the other side heard them', () => {
    const [a, b] = [new Flow(), new Flow()];
    a.push(say(1), 0);
    a.push(say(2), 0);
    expect(a.due(0.5)).toHaveLength(0);
    const late = a.due(1.5);
    expect(late.map((x) => x.n)).toEqual([1, 2]);
    expect(a.due(1.6)).toHaveLength(0);
    expect(late.flatMap((x) => b.take(x))).toHaveLength(2);
  });
  it('do not wait for ever for one the sender gave up on', () => {
    const [a, b] = [new Flow(), new Flow()];
    a.push(say(1), 0);
    a.due(30);
    const f: Frame = a.push(say(2), 30);
    expect(b.take(f).map((p) => p.n)).toEqual([2]);
  });
  it('start afresh when the other one comes back', () => {
    const [a, b] = [new Flow(), new Flow()];
    b.take(a.push(say(1), 0));
    a.forget(1);
    const again = new Flow();
    a.restart();
    expect(again.take(a.push(say(5), 1)).map((p) => p.n)).toEqual([5]);
  });
});

describe('the shared clock', () => {
  it('trusts the quickest answers', () => {
    const c = new SharedClock();
    // My clock is 5 s behind the leader's.
    c.learn(100, 105 + 0.02, 100.04);
    c.learn(101, 106 + 0.9, 102.0);
    c.learn(103, 108 + 0.03, 103.06);
    c.learn(104, 109 + 0.025, 104.05);
    expect(c.offset).toBeCloseTo(5, 1);
  });
  it('ignores nonsense', () => {
    const c = new SharedClock();
    c.learn(10, 500, 9);
    c.learn(10, 500, 50);
    expect(c.offset).toBe(0);
  });
});
