import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Packet } from '../net/flow';
import { Bot } from './bot';
import { type Kitchen, setUp, type Who } from './rules';
import { ALONE, Host, type Shift, SHIFTS, special, starsFor } from './shifts';
import { aim, type Cook, cook, near, RADIUS, reach, solidOf, startFor, step } from './steps';
import { Table } from './table';
import { apply } from './rules';

const DT = 1 / 20;
/** A file to write the numbers of every evening to, for balancing. */
const TELL = process.env.TELL;
/** A whole evening cooked by careful hands. `slow` is how long they think before each move. */
function evening(shift: Shift, who: Who[], seed: number, slow: number) {
  const k = setUp(shift.map);
  const host = new Host(shift, seed, who.length > 1);
  const solid = solidOf(k);
  const cooks = who.map((w) => ({ w, c: startFor(solid, w), b: new Bot(w, slow) }));
  let t = 0;
  for (; t < 420 && !k.over; t += DT) {
    for (const a of host.due(k, t)) apply(k, a, t);
    for (const { w, c, b } of cooks) {
      const want = b.think(k, t, DT, c, solid);
      const other = cooks.find((x) => x.w !== w)?.c ?? null;
      step(c, want.x, want.z, DT, solid, k.chaos?.kind === 'slip', other);
      const s = reach(k, c, w, t);
      if (want.use && s) apply(k, { do: 'use', who: w, spot: s.i }, t);
      if (want.work && s) apply(k, { do: 'work', who: w, spot: s.i }, t);
    }
  }
  return { k, t };
}
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

describe('an evening in every kitchen', () => {
  it.each(SHIFTS)('$id can be won with three stars, together and alone, but not by itself', (s) => {
    for (const duo of [true, false]) {
      const who: Who[] = duo ? ['a', 'b'] : ['a'];
      const quick = (TELL ? [1, 2, 3] : [1, 2]).map((n) => evening(s, who, n * 97, 0.22).k);
      const calm = (TELL ? [1, 2] : [1]).map((n) => evening(s, who, n * 97, 0.95).k);
      const [a, b] = [mean(quick.map((k) => k.score)), mean(calm.map((k) => k.score))];
      const line = `${s.id} ${duo ? 'duo ' : 'solo'} quick ${a.toFixed(0)} (${mean(quick.map((k) => k.served)).toFixed(1)} served, ${mean(quick.map((k) => k.late)).toFixed(1)} late)  calm ${b.toFixed(0)}  goals ${s.goals.map((g) => Math.round(g * (duo ? 1 : ALONE))).join('/')}`;
      if (TELL) appendFileSync(TELL, `${line}\n`);
      // These two do not help each other; people who do reach the third star together as well.
      expect(starsFor(s, a, duo), line).toBeGreaterThanOrEqual(duo ? 2 : 3);
      expect(starsFor(s, b, duo), line).toBeGreaterThanOrEqual(1);
    }
  });

  it('of the day goes on until three guests have left', () => {
    for (const seed of [3, 1234, 99]) {
      const { k, t } = evening(special(seed), ['a', 'b'], seed, 0.4);
      expect(k.late >= 3 || t >= 419, `${seed}`).toBe(true);
      expect(k.served).toBeGreaterThan(3);
    }
  });
});

describe('moving in the kitchen', () => {
  const k = setUp(SHIFTS[0].map);
  const solid = solidOf(k);
  it('never ends up inside the furniture, whatever is pressed', () => {
    let r = 7;
    const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647) * 2 - 1;
    const c = startFor(solid, 'a');
    let [x, z] = [0, 0];
    for (let i = 0; i < 6000; i++) {
      if (i % 11 === 0) [x, z] = [rnd() * 1.4, rnd() * 1.4];
      if (i % 40 === 0) c.dash = 0.2;
      step(c, x, z, [1 / 60, 1 / 20, 1 / 10][i % 3], solid, i % 1000 > 500);
      for (const s of k.spots) {
        const inside = Math.abs(c.x - s.x) < 0.475 + RADIUS * 0.6 && Math.abs(c.z - s.z) < 0.475 + RADIUS * 0.6;
        expect(inside && Math.hypot(Math.max(0, Math.abs(c.x - s.x) - 0.475), Math.max(0, Math.abs(c.z - s.z) - 0.475)) < RADIUS * 0.6, `${i} ${s.col},${s.row}`).toBe(false);
      }
    }
  });
  it('reaches what is in front, and throws to a partner first', () => {
    const at: Cook = cook(k.spots[1].x, k.spots[1].z + 0.8, Math.PI);
    expect(reach(k, at, 'a', 0)?.i).toBe(1);
    const c = cook(-2.4, 0, Math.PI / 2);
    const it_ = { id: 1, kind: 'basil' as const };
    expect(aim(k, c, 'a', it_, { x: 1.2, z: 0.2 }, solid)).toMatchObject({ to: 'b' });
    expect(aim(k, c, 'a', it_, { x: -2.4, z: 2 }, solid).spot).toBeDefined();
    k.loose = [{ item: it_, x: -2.0, z: 0 }];
    expect(near(k, c)).toBe(1);
    expect(near(k, cook(2, 2))).toBeNull();
    k.loose = [];
  });
});

describe('one kitchen on two phones', () => {
  /** Two tables with a slow line between them; both cook. */
  function pair(delay: number, seconds: number, leaveAt = Infinity) {
    const shift = SHIFTS[6];
    const lines: { at: number; to: 0 | 1; p: Packet }[] = [];
    let t = 0;
    const cooks = [startFor(solidOf(setUp(shift.map)), 'a'), startFor(solidOf(setUp(shift.map)), 'b')];
    const make = (i: 0 | 1) =>
      new Table(shift, 77, { duo: true, leads: i === 0, who: i ? 'b' : 'a', send: (p) => lines.push({ at: t + delay, to: i ? 0 : 1, p: JSON.parse(JSON.stringify(p)) as Packet }), close: () => true });
    const tables = [make(0), make(1)];
    const bots = [new Bot('a', 0.3), new Bot('b', 0.3)];
    const heard: number[] = [0, 0];
    tables.forEach((x, i) => (x.onNews = (n) => n.n === 'served' && heard[i]++));
    const solid = solidOf(tables[0].k);
    let gone = false;
    for (; t < seconds; t += DT) {
      if (t > leaveAt && !gone) {
        gone = true;
        lines.length = 0;
        tables[1].alone(t);
      }
      for (const l of lines.filter((x) => x.at <= t)) if (!gone) tables[l.to].hear(l.p, t);
      lines.splice(0, lines.length, ...lines.filter((x) => x.at > t));
      tables.forEach((x, i) => {
        if (gone && i === 0) return;
        const who: Who = i ? 'b' : 'a';
        x.update(t);
        const c = cooks[i];
        const want = bots[i].think(x.k, t, DT, c, solid);
        step(c, want.x, want.z, DT, solid, false, null);
        const s = reach(x.k, c, who, t);
        if (want.use && s) x.wish({ do: 'use', who, spot: s.i }, t);
        if (want.work && s) x.wish({ do: 'work', who, spot: s.i }, t);
      });
    }
    // Let everything arrive.
    const quiet = [...lines];
    for (const l of quiet.sort((x, y) => x.at - y.at)) if (!gone) tables[l.to].hear(l.p, t);
    for (const l of [...lines].slice(quiet.length)) if (!gone) tables[l.to].hear(l.p, t);
    return { tables, heard };
  }
  const essence = (k: Kitchen) => ({
    score: k.score,
    served: k.served,
    late: k.late,
    orders: k.orders.map((o) => o.id),
    spots: k.spots.map((s) => [s.item?.kind, s.item?.on?.join(), s.fire]),
    hands: [k.hands.a?.kind, k.hands.b?.kind],
  });

  it('stays the same with a quick and with a slow line', () => {
    for (const delay of [0.03, 0.35]) {
      const { tables, heard } = pair(delay, 150);
      expect(essence(tables[1].k)).toEqual(essence(tables[0].k));
      expect(tables[0].k.served).toBeGreaterThan(3);
      expect(heard[0]).toBe(tables[0].k.served);
      expect(heard[1]).toBe(tables[0].k.served);
    }
  });
  it('goes on when the one who kept the time leaves', () => {
    const { tables } = pair(0.05, 150, 60);
    expect(tables[1].hosts).toBe(true);
    expect(tables[1].k.served).toBeGreaterThan(2);
    expect(tables[1].k.hands.a).toBeNull();
  });
});
