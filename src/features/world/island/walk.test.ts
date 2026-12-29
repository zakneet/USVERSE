import { describe, expect, it } from 'vitest';
import { Motion } from '../net/motion';
import { dist, floorHeight, isFree, obstacles, PLAZA, seatsFor, spotsFor, MEMORIES, settle, ahead, DOCK, HOUSE, PIZZERIA } from './map';
import { body, HAND_GAP, PAIR, readWire, RUN, toWire, Walker, type Body, type News } from './walk';

const ALL = new Set(['cottage', 'tree', 'flowers', 'pond', 'lanterns', 'swing', 'mochi', 'rainbow', 'islet'] as const);
const land = { blocks: obstacles(ALL, 8), seats: seatsFor(ALL), floor: (x: number, z: number) => floorHeight(x, z) };
const make = (x: number, z: number, yaw = 0) => {
  const w = new Walker(land);
  w.arrive({ x, z, yaw });
  return w;
};
const run = (w: Walker, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 60; i++) {
    each?.();
    w.update(1 / 60);
  }
};
/** Two phones that hear each other at once. */
const two = (gap = 2) => {
  const a = make(PLAZA.x - gap / 2, PLAZA.z, Math.PI / 2);
  const b = make(PLAZA.x + gap / 2, PLAZA.z, -Math.PI / 2);
  const said: News[] = [];
  a.tell = (n) => said.push(n);
  const go = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      a.you = { ...b.me };
      b.you = { ...a.me };
      a.update(1 / 60);
      b.update(1 / 60);
    }
  };
  return { a, b, go, said };
};

describe('walking', () => {
  it('goes ahead as the camera looks, and stops', () => {
    const w = make(0, 4);
    w.view = 0;
    w.way = { x: 0, y: 1 };
    run(w, 0.8);
    expect(w.me.z).toBeGreaterThan(5.5);
    expect(Math.abs(w.me.x)).toBeLessThan(0.3);
    expect(w.me.speed).toBeGreaterThan(RUN * 0.8);
    w.way = { x: 0, y: 0 };
    run(w, 0.8);
    expect(w.me.speed).toBe(0);
  });
  it('goes right on the screen when pushed right', () => {
    const w = make(0, 4);
    // The camera looks north: right is east.
    w.view = Math.PI;
    w.way = { x: 1, y: 0 };
    run(w, 0.5);
    expect(w.me.x).toBeGreaterThan(0.6);
  });
  it('never leaves the island or enters a wall', () => {
    for (let k = 0; k < 16; k++) {
      const w = make(0, 4);
      w.view = (k / 16) * Math.PI * 2;
      w.way = { x: 0, y: 1 };
      run(w, 12);
      expect(dist(settle(w.me, land.blocks), w.me)).toBeLessThan(0.05);
    }
  });
  it('reaches every place on foot', () => {
    for (const s of spotsFor(ALL, MEMORIES.length)) {
      if (s.kind === 'seat') continue;
      const near = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].some((i) => isFree({ x: s.x + Math.sin(i / 1.9) * s.r * 0.95, z: s.z + Math.cos(i / 1.9) * s.r * 0.95 }, land.blocks));
      expect(near, s.id).toBe(true);
    }
    expect(isFree(ahead(HOUSE, 5), land.blocks)).toBe(true);
    expect(isFree(ahead(PIZZERIA, 4.4), land.blocks)).toBe(true);
  });
  it('walks to the end of the pier and not beyond', () => {
    const w = make(DOCK.x - 1.5, DOCK.z);
    w.view = DOCK.yaw;
    w.way = { x: 0, y: 1 };
    run(w, 6);
    expect(dist(w.me, DOCK)).toBeGreaterThan(7.5);
    expect(dist(w.me, DOCK)).toBeLessThan(8.7);
    expect(w.me.y).toBeCloseTo(0.16, 1);
  });
  it('jumps and lands', () => {
    const w = make(0, 4);
    const said: News[] = [];
    w.tell = (n) => said.push(n);
    w.jump();
    run(w, 0.3);
    expect(w.me.up).toBeGreaterThan(0.5);
    run(w, 0.7);
    expect(w.me.up).toBe(0);
    expect(said).toEqual(['jump', 'land']);
  });
  it('sits, and gets up when walking on', () => {
    const w = make(3, 9);
    w.sit(land.seats.find((s) => s.id === 'bench1a')!);
    run(w, 0.3);
    expect(w.me.seat).toBe('bench1a');
    w.way = { x: 0, y: 1 };
    run(w, 0.5);
    expect(w.me.seat).toBeNull();
    expect(isFree(w.me, land.blocks, -0.05)).toBe(true);
  });
});

describe('the two of us', () => {
  it('hug only when both open their arms, then let go', () => {
    const { a, b, go, said } = two();
    a.ask('hug');
    go(1);
    expect(a.pair).toBeNull();
    b.ask('hug');
    go(1.5);
    expect(a.pair).toBe('hug');
    expect(b.pair).toBe('hug');
    expect(dist(a.me, b.me)).toBeCloseTo(PAIR.hug.gap, 1);
    go(7);
    expect(a.pair).toBeNull();
    expect(b.pair).toBeNull();
    expect(a.me.want).toBeNull();
    expect(said.filter((n) => n === 'hug')).toHaveLength(1);
  });
  it('do not hug from far away, and wanting ends by itself', () => {
    const { a, b, go } = two(9);
    a.ask('hug');
    b.ask('kiss');
    go(1);
    expect(a.pair ?? b.pair).toBeNull();
    go(16);
    expect(a.me.want).toBeNull();
  });
  it('dance slowly until one walks away', () => {
    const { a, b, go } = two(1.6);
    a.ask('slow');
    b.ask('slow');
    go(20);
    expect(a.pair).toBe('slow');
    b.way = { x: 0, y: 1 };
    go(0.6);
    expect(a.pair).toBeNull();
    expect(b.pair).toBeNull();
  });
  it('walk hand in hand: the one without a wish comes along', () => {
    const { a, b, go } = two(1.2);
    a.me.hand = b.me.hand = true;
    go(0.2);
    expect(a.holding && b.holding).toBe(true);
    a.view = 0.2;
    a.way = { x: 0, y: 1 };
    go(1.6);
    expect(a.holding && b.holding).toBe(true);
    expect(dist(a.me, b.me)).toBeGreaterThan(HAND_GAP * 0.6);
    expect(dist(a.me, b.me)).toBeLessThan(HAND_GAP * 1.8);
    expect(b.me.speed).toBeGreaterThan(2);
  });
  it('never stand inside each other', () => {
    const { a, b, go } = two(0.1);
    go(1);
    expect(dist(a.me, b.me)).toBeGreaterThan(0.5);
  });
});

describe('what travels', () => {
  it('survives the trip and rejects nonsense', () => {
    const b: Body = { ...body(1.234, -5.678, 1), act: 'dance', want: 'hug', hand: true };
    const w = readWire(JSON.parse(JSON.stringify(toWire(b, 12.3456))) as Record<string, unknown>)!;
    expect(w).toMatchObject({ x: 1.23, z: -5.68, a: 'dance', q: 'hug', h: 1, t: 12.346 });
    expect(readWire({ x: 1, z: 'a' })).toBeNull();
    expect(readWire({ ...w, x: 900 })).toBeNull();
    expect(readWire({ ...w, a: 'hack' })!.a).toBeNull();
  });
  it('plays back smoothly between two positions', () => {
    const m = new Motion();
    for (let i = 0; i < 10; i++) m.push({ t: 10 + i * 0.1, x: i * 0.4, y: 0, z: 0, w: 0 });
    let last = m.at(10.05, 1 / 60).x;
    for (let t = 10.06; t < 10.85; t += 1 / 60) {
      const x = m.at(t, 1 / 60).x;
      expect(x - last).toBeGreaterThan(0.03);
      expect(x - last).toBeLessThan(0.11);
      last = x;
    }
    expect(m.speed).toBeCloseTo(4, 0);
    // No more news: a little farther, then it waits.
    const end = m.at(12, 1 / 60).x;
    expect(end).toBeGreaterThan(3.55);
    expect(end).toBeLessThan(4.4);
  });
});
