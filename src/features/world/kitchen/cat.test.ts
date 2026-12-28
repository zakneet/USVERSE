import { describe, expect, it } from 'vitest';
import type { Packet } from '../net/flow';
import { catAt, enter, lasts, leave, OUT, route } from './cat';
import { apply, COLS, CUDDLE, type Kitchen, ROWS, setUp } from './rules';
import { Host, MAPS, type Shift, SHIFTS } from './shifts';
import { solidOf } from './steps';
import { Table } from './table';

const HUNGRY: Shift = { ...SHIFTS[2], chaos: ['cat'], seconds: 400 };
/** A place somebody can stand next to; corners between two crates are out of everyone's reach. */
const beside = (k: Kitchen, s: { col: number; row: number }) =>
  [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].some(([x, z]) => {
    const [c, r] = [s.col + x, s.row + z];
    return c >= 0 && r >= 0 && c < COLS && r < ROWS && !k.spots.some((o) => o.col === c && o.row === r);
  });
const cheese = (k: Kitchen, kind: 'counter' | 'board' = 'counter') => {
  const s = k.spots.find((x) => x.kind === kind && !x.item && beside(k, x))!;
  s.item = { id: k.next++, kind: 'cheese' };
  return s;
};
/** Runs the evening without cooks until something is true. */
function until(k: Kitchen, host: Host, from: number, ok: (t: number) => boolean, most = 90) {
  let t = from;
  for (; t < from + most && !ok(t); t += 0.05) for (const a of host.due(k, t)) apply(k, a, t);
  return t;
}

describe("Mochi's way through the kitchen", () => {
  it('reaches every counter of every kitchen from outside, and finds the way out again', () => {
    for (const map of Object.values(MAPS)) {
      const k = setUp(map);
      for (const s of k.spots.filter((x) => (x.kind === 'counter' || x.kind === 'board' || x.kind === 'belt') && beside(k, x))) {
        const cell = s.row * COLS + s.col;
        const way = enter(k, cell)!;
        expect(way[0]).toBeGreaterThanOrEqual(OUT);
        expect(way[way.length - 1]).toBe(cell);
        const home = leave(k, cell);
        expect(home[0]).toBe(cell);
        expect(home[home.length - 1]).toBeGreaterThanOrEqual(OUT);
        // One cell at a time, never through ovens or crates.
        for (const w of [way.slice(1), home.slice(0, -1)])
          for (let i = 1; i < w.length; i++) {
            expect(Math.abs((w[i] % COLS) - (w[i - 1] % COLS)) + Math.abs(Math.floor(w[i] / COLS) - Math.floor(w[i - 1] / COLS))).toBe(1);
            const f = k.spots.find((x) => x.row * COLS + x.col === w[i]);
            expect(!f || ['counter', 'board', 'belt'].includes(f.kind)).toBe(true);
          }
      }
    }
  });

  it('is one unbroken movement, and she stands where the path ends', () => {
    const k = setUp(MAPS.MARKET);
    const s = cheese(k, 'board');
    const cell = s.row * COLS + s.col;
    const path = enter(k, cell)!;
    apply(k, { do: 'cat', path, for: lasts(k, path, 'in') + 0.6, spot: s.i }, 10);
    let was = catAt(k, 10)!;
    for (let t = 10; t < k.cat!.t1; t += 1 / 60) {
      const at = catAt(k, t)!;
      expect(Math.hypot(at.x - was.x, at.z - was.z, at.up - was.up)).toBeLessThan(0.25);
      was = at;
    }
    expect(was).toMatchObject({ speed: 0, up: 1 });
    expect(Math.hypot(was.x - s.x, was.z - s.z)).toBeLessThan(1e-6);
  });

  it('has no way when a fire stands in front of her food', () => {
    const k = setUp(MAPS.SQUARE);
    for (const s of k.spots) s.fire = true;
    const walled = k.spots.find((x) => x.row === 0 && x.col === 0)!;
    expect(route(k, 4 * COLS + 1, 0)).toBeNull();
    expect(walled.fire).toBe(true);
    expect(solidOf(k).filter(Boolean).length).toBeLessThan(COLS * ROWS);
  });
});

describe('a hungry evening', () => {
  it('she takes what lies around, carries it out, and the trouble is over', () => {
    const k = setUp(HUNGRY.map);
    const host = new Host(HUNGRY, 5, true);
    const s = cheese(k);
    let t = until(k, host, 0, () => !!k.cat);
    expect(k.chaos?.kind).toBe('cat');
    t = until(k, host, t, () => !!k.cat?.mouth);
    expect(s.item).toBeNull();
    expect(k.cat).toMatchObject({ mode: 'out', mouth: { kind: 'cheese' } });
    until(k, host, t, () => !k.cat);
    expect(k.cat).toBeNull();
    expect(k.chaos).toBeNull();
    expect(k.loose).toHaveLength(0);
  });

  it('she waits politely when there is nothing, and goes home in the end', () => {
    const k = setUp(HUNGRY.map);
    const host = new Host(HUNGRY, 5, true);
    const t = until(k, host, 0, () => k.cat?.mode === 'wait');
    expect(k.cat?.mode).toBe('wait');
    until(k, host, t, () => !k.cat);
    expect(k.cat).toBeNull();
    expect(k.late + k.score).toBeLessThanOrEqual(k.late);
  });

  it('a cuddle makes her drop it, gives points, and both phones agree', () => {
    const wires: Packet[][] = [[], []];
    let me = { x: 99, z: 99 };
    const make = (leads: boolean) =>
      new Table(HUNGRY, 5, {
        duo: true,
        leads,
        who: leads ? 'a' : 'b',
        send: (p) => wires[leads ? 1 : 0].push(structuredClone(p)),
        close: (w, x, z) => w === 'a' && Math.hypot(me.x - x, me.z - z) < 1.15,
      });
    const [a, b] = [make(true), make(false)];
    for (const x of [a, b]) cheese(x.k);
    cheese((b as unknown as { sure: Kitchen }).sure);
    let cuddles = 0;
    let paid = 0;
    a.onNews = b.onNews = (n) => (cuddles += Number(n.n === 'cuddle'));
    let caught = 0;
    for (let t = 0; t < 66; t += 0.05) {
      const had = a.k.score;
      const count = cuddles;
      a.update(t);
      if (cuddles > count) paid = a.k.score - had;
      if (a.k.cat?.mouth && !caught) {
        // Somebody runs after her.
        const c = catAt(a.k, t)!;
        me = { x: c.x, z: c.z };
        caught = t;
      }
      for (const p of wires[1].splice(0)) b.hear(p, t);
      for (const p of wires[0].splice(0)) a.hear(p, t);
      expect(catAt(b.k, t)).toEqual(catAt(a.k, t));
    }
    expect(caught).toBeGreaterThan(0);
    expect(cuddles).toBe(2);
    expect(paid).toBe(CUDDLE.points);
    expect(b.k.score).toBe(a.k.score);
    const lies = a.k.spots.some((s) => s.item?.kind === 'cheese') || a.k.loose.some((l) => l.item.kind === 'cheese');
    expect(lies).toBe(true);
    expect(a.k.cat).toBeNull();
  });

  it('a guest cannot claim cuddles', () => {
    const t = new Table(HUNGRY, 5, { duo: true, leads: true, who: 'a', send: () => undefined });
    t.k.cat = { path: [33], mode: 'wait', spot: null, t0: 0, t1: 9, mouth: null };
    t.hear({ k: 'kw', w: 1, a: { do: 'cuddle', who: 'b', cell: 33, from: { x: 0, z: 0, up: 0 } } }, 1);
    expect(t.k.score).toBe(0);
  });
});
