import { describe, expect, it } from 'vitest';
import { type Action, apply, BAKE, cellX, CHOP, COAL, cookedAt, FIRE, type Kitchen, RECIPES, ROLL, setUp, type Thing, useOf, type Who } from './rules';
import { ALONE, dice, Host, MAPS, needs, SHIFTS, special, starsFor } from './shifts';

const at = (k: Kitchen, kind: string, gives?: Thing) => k.spots.find((s) => s.kind === kind && (!gives || s.gives === gives) && (gives || !s.item))!.i;

/** One cook who knows what to do: makes a pizza from flour to guest, and returns how long it took. */
function cook(k: Kitchen, who: Who, on: readonly string[], t: number) {
  const go = (a: Action) => {
    expect(apply(k, a, t), JSON.stringify(a)).not.toBeNull();
  };
  const table = at(k, 'counter');
  go({ do: 'use', who, spot: at(k, 'source', 'ball') });
  go({ do: 'use', who, spot: table });
  go({ do: 'work', who, spot: table });
  t += ROLL;
  go({ do: 'worked', spot: table });
  for (const x of on) {
    go({ do: 'use', who, spot: at(k, 'source', x as Thing) });
    if (['cheese', 'mushroom', 'pepper'].includes(x)) {
      const board = at(k, 'board');
      go({ do: 'use', who, spot: board });
      go({ do: 'work', who, spot: board });
      t += CHOP;
      go({ do: 'worked', spot: board });
      go({ do: 'use', who, spot: board });
    }
    go({ do: 'use', who, spot: table });
  }
  go({ do: 'use', who, spot: table });
  const oven = at(k, 'oven');
  go({ do: 'use', who, spot: oven });
  t += BAKE + 1;
  go({ do: 'use', who, spot: oven });
  return t;
}

describe('the kitchen', () => {
  it('turns dough into a pizza that a guest gets', () => {
    const k = setUp(MAPS.SQUARE);
    apply(k, { do: 'order', recipe: 'margherita', wait: 80 }, 0);
    const t = cook(k, 'a', RECIPES.margherita, 1);
    expect(k.hands.a).toMatchObject({ kind: 'pizza', cooked: 'done' });
    const news = apply(k, { do: 'use', who: 'a', spot: at(k, 'pass') }, t);
    expect(news?.[0]).toMatchObject({ n: 'served' });
    expect(k.score).toBeGreaterThanOrEqual(25);
    expect(k.orders).toHaveLength(0);
    expect(k.hands.a).toBeNull();
  });

  it('does not take a wrong, raw or burnt pizza at the hatch', () => {
    const k = setUp(MAPS.SQUARE);
    apply(k, { do: 'order', recipe: 'funghi', wait: 80 }, 0);
    const pass = k.spots.find((s) => s.kind === 'pass')!;
    const pizza = (cooked: 'raw' | 'done' | 'burnt', on = RECIPES.funghi) => ({ id: 9, kind: 'pizza' as const, on, cooked });
    expect(useOf(k, pass, pizza('done'), 1)).toBe('serve');
    expect(useOf(k, pass, pizza('raw'), 1)).toBeNull();
    expect(useOf(k, pass, pizza('burnt'), 1)).toBeNull();
    expect(useOf(k, pass, pizza('done', RECIPES.margherita), 1)).toBeNull();
  });

  it('asks for a knife before cheese, mushrooms and peppers go on', () => {
    const k = setUp(MAPS.SQUARE);
    const table = k.spots[at(k, 'counter')];
    table.item = { id: 5, kind: 'pizza', on: [], cooked: 'raw' };
    expect(useOf(k, table, { id: 6, kind: 'cheese' }, 0)).toBeNull();
    expect(useOf(k, table, { id: 6, kind: 'cheese', cut: true }, 0)).toBe('join');
    expect(useOf(k, table, { id: 6, kind: 'basil' }, 0)).toBe('join');
    table.item.on = ['basil'];
    expect(useOf(k, table, { id: 6, kind: 'basil' }, 0)).toBeNull();
  });

  it('keeps the part of the work that was done when one walks away', () => {
    const k = setUp(MAPS.SQUARE);
    const b = at(k, 'board');
    k.spots[b].item = { id: 4, kind: 'pepper' };
    apply(k, { do: 'work', who: 'a', spot: b }, 0);
    expect(apply(k, { do: 'work', who: 'b', spot: b }, 0.5)).toBeNull();
    apply(k, { do: 'stop', who: 'a' }, CHOP / 2);
    expect(k.spots[b].work).toBeCloseTo(0.5);
    apply(k, { do: 'work', who: 'b', spot: b }, 10);
    const host = new Host(SHIFTS[0], 1, true);
    expect(host.due(k, 10 + CHOP * 0.4).some((a) => a.do === 'worked')).toBe(false);
    expect(host.due(k, 10 + CHOP * 0.52).some((a) => a.do === 'worked')).toBe(true);
  });

  it('bakes, burns, catches fire, and is put out', () => {
    const k = setUp(MAPS.SQUARE);
    const v = at(k, 'oven');
    k.hands.a = { id: 4, kind: 'pizza', on: ['sauce'], cooked: 'raw' };
    apply(k, { do: 'use', who: 'a', spot: v }, 5);
    expect([5 + BAKE - 0.1, 5 + BAKE, 5 + COAL].map((t) => cookedAt(k.spots[v], t))).toEqual(['raw', 'done', 'burnt']);
    const host = new Host(SHIFTS[0], 1, true);
    const fire = host.due(k, 5 + FIRE).find((a) => a.do === 'fire')!;
    expect(fire).toBeTruthy();
    apply(k, fire, 5 + FIRE);
    expect(apply(k, { do: 'use', who: 'a', spot: v }, 40)).toBeNull();
    expect(apply(k, { do: 'work', who: 'a', spot: v }, 40)).toBeNull();
    apply(k, { do: 'use', who: 'a', spot: k.spots.find((s) => s.kind === 'stand')!.i }, 40);
    expect(k.hands.a?.kind).toBe('spray');
    expect(apply(k, { do: 'work', who: 'a', spot: v }, 40)).not.toBeNull();
    apply(k, { do: 'worked', spot: v }, 42);
    expect(k.spots[v]).toMatchObject({ fire: false, item: { cooked: 'burnt' } });
  });

  it('lets one throw and the other catch, but never a pizza', () => {
    const k = setUp(MAPS.SQUARE);
    k.hands.a = { id: 7, kind: 'olive' };
    apply(k, { do: 'throw', who: 'a', x0: 0, z0: 0, x1: 2, z1: 0, to: 'b' }, 1);
    expect(k.hands.a).toBeNull();
    apply(k, { do: 'land', id: 7, who: 'b' }, 1.5);
    expect(k.hands.b?.id).toBe(7);
    k.hands.a = { id: 8, kind: 'basil' };
    apply(k, { do: 'throw', who: 'a', x0: 0, z0: 0, x1: 2, z1: 0, to: 'b' }, 2);
    // Full hands: it falls, and can be picked up.
    expect(apply(k, { do: 'land', id: 8, who: 'b' }, 2.5)?.[0].n).toBe('fell');
    expect(apply(k, { do: 'pick', who: 'b', id: 8 }, 3)).toBeNull();
    expect(apply(k, { do: 'pick', who: 'a', id: 8 }, 3)).not.toBeNull();
    k.hands.a = { id: 9, kind: 'pizza', on: [], cooked: 'raw' };
    expect(apply(k, { do: 'throw', who: 'a', x0: 0, z0: 0, x1: 2, z1: 0 }, 4)).toBeNull();
  });

  it('carries things along the belt, one place at a time', () => {
    const k = setUp(MAPS.BELTS);
    const row = k.spots.filter((s) => s.kind === 'belt' && s.dir === 1).sort((a, b) => a.col - b.col);
    row[0].item = { id: 3, kind: 'cheese' };
    row[1].item = { id: 4, kind: 'basil' };
    let t = 2;
    for (let i = 0; i < 6; i++) apply(k, { do: 'belt' }, (t += 1.1));
    expect(row.map((s) => s.item?.id ?? 0)).toEqual([0, 0, 3, 4]);
  });

  it('loses the streak and a few points when a guest leaves, never below zero', () => {
    const k = setUp(MAPS.SQUARE);
    k.streak = 3;
    apply(k, { do: 'order', recipe: 'funghi', wait: 5 }, 0);
    apply(k, { do: 'late', id: k.orders[0].id }, 5);
    expect([k.score, k.streak, k.late]).toEqual([0, 0, 1]);
  });
});

describe('the evenings', () => {
  const all = [...SHIFTS, ...Array.from({ length: 40 }, (_, i) => special(i * 7919 + 3))];
  it('have everything their menu needs, and every place can be reached', () => {
    for (const s of all) {
      expect(s.map, s.id).toHaveLength(6);
      const cells = s.map.map((l) => l.split(/\s+/));
      for (const l of cells) expect(l).toHaveLength(8);
      const has = new Set(cells.flat());
      expect(s.recipes.length).toBeGreaterThan(0);
      for (const r of s.recipes) for (const c of needs(r)) expect(has.has(c), `${s.id} ${r} ${c}`).toBe(true);
      for (const c of 'BVWXE#') expect(has.has(c), `${s.id} ${c}`).toBe(true);
      // Walk everywhere from one free place.
      const free = (r: number, c: number) => cells[r]?.[c] === '.';
      const start = cells.flatMap((l, r) => l.map((_, c) => [r, c])).find(([r, c]) => free(r, c))!;
      const seen = new Set([start.join()]);
      const todo = [start];
      while (todo.length) {
        const [r, c] = todo.pop()!;
        for (const [a, b] of [
          [r + 1, c],
          [r - 1, c],
          [r, c + 1],
          [r, c - 1],
        ])
          if (free(a, b) && !seen.has(`${a},${b}`)) {
            seen.add(`${a},${b}`);
            todo.push([a, b]);
          }
      }
      cells.forEach((l, r) =>
        l.forEach((ch, c) => {
          if (ch === '.') expect(seen.has(`${r},${c}`), `${s.id} floor ${r},${c}`).toBe(true);
          // Plain counters may stand in a corner; everything with a use must be at hand.
          else if (ch !== '#')
            expect(
              [
                [r + 1, c],
                [r - 1, c],
                [r, c + 1],
                [r, c - 1],
              ].some(([a, b]) => seen.has(`${a},${b}`)),
              `${s.id} ${ch} ${r},${c}`,
            ).toBe(true);
        }),
      );
      // The hatch and the two halves of the oven belong together.
      expect(cells[2][7] + cells[3][7]).toBe('WW');
      const v = cells[0].indexOf('V');
      expect(cells[0][v + 1]).toBe('V');
    }
  });

  it('send guests at a pace two cooks can follow, and end', () => {
    for (const s of SHIFTS) {
      for (const duo of [true, false]) {
        const k = setUp(s.map);
        const h = new Host(s, 42, duo);
        let orders = 0;
        let t = 0;
        for (; t < 400 && !k.over; t += 0.1)
          for (const a of h.due(k, t)) {
            if (a.do === 'order') orders++;
            apply(k, a, t);
          }
        expect(t).toBeGreaterThan(s.seconds - 1);
        expect(t).toBeLessThan(s.seconds + 1);
        expect(orders).toBeGreaterThanOrEqual(duo ? 8 : 4);
      }
    }
  });

  it('are the same on both phones for the same seed', () => {
    const run = (seed: number) => {
      const k = setUp(SHIFTS[7].map);
      const h = new Host(SHIFTS[7], seed, true);
      const log: string[] = [];
      for (let t = 0; t < 150; t += 0.1) for (const a of h.due(k, t)) if (apply(k, a, t)) log.push(JSON.stringify(a));
      return log.join();
    };
    expect(run(5)).toBe(run(5));
    expect(run(5)).not.toBe(run(6));
    expect(special(11)).toEqual(special(11));
  });

  it('give stars for points, fewer needed alone', () => {
    const s = SHIFTS[1];
    expect(starsFor(s, 0, true)).toBe(0);
    expect(starsFor(s, s.goals[2], true)).toBe(3);
    expect(starsFor(s, s.goals[1], false)).toBe(3 - (s.goals[1] >= s.goals[2] * ALONE ? 0 : 1));
    expect(cellX(0)).toBeCloseTo(-3.325);
    const r = dice(9);
    expect(Array.from({ length: 200 }, r).every((v) => v >= 0 && v < 1)).toBe(true);
  });
});
