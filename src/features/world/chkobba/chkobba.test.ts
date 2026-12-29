import { describe, expect, it } from 'vitest';
import { random } from '../island/map';
import { danger, think } from './ai';
import { type Card, count, type Deal, dealOut, legal, letterOf, LIVING, type Match, movesOf, nextDeal, play, shuffled, start, step, SUITS, suitOf, takes, worth } from './rules';

const card = (name: string): Card => {
  const s = SUITS.findIndex((x) => x[0] === name.at(-1));
  return s * 10 + ['A', '2', '3', '4', '5', '6', '7', 'Q', 'J', 'K'].indexOf(name.slice(0, -1));
};
const cards = (names: string) => names.split(' ').map(card);
const deal = (o: Partial<Deal>): Deal => ({ deck: cards('Kh Ks Kc Jh Js Jc'), table: [], hands: [[], []], won: [[], []], chkobba: [0, 0], turn: 0, last: null, ...o });
const sorted = (all: Card[][]) => all.map((t) => [...t].sort((a, b) => a - b).join()).sort();

describe('chkobba', () => {
  it('has forty cards, with the queen worth 8, the jack 9 and the king 10', () => {
    const deck = shuffled(5);
    expect(new Set(deck).size).toBe(40);
    expect([worth(card('Ad')), worth(card('7s')), worth(card('Qh')), worth(card('Jc')), worth(card('Kd'))]).toEqual([1, 7, 8, 9, 10]);
    expect(letterOf(card('Qh'))).toBe('Q');
    expect(LIVING).toBe(card('7d'));
    expect(suitOf(LIVING)).toBe(0);
  });
  it('never opens with three kings on the table', () => {
    for (let s = 0; s < 400; s++)
      expect(
        shuffled(s)
          .slice(0, 4)
          .filter((c) => worth(c) === 10).length,
      ).toBeLessThan(3);
  });
  it('takes an equal card before any sum, and otherwise every sum', () => {
    expect(sorted(takes(cards('3d 4s 7h'), card('7c')))).toEqual(sorted([cards('7h')]));
    expect(sorted(takes(cards('3d 4s 5h 2c'), card('7c')))).toEqual(sorted([cards('3d 4s'), cards('5h 2c')]));
    expect(sorted(takes(cards('Ad As 2c 4h'), card('5c')))).toEqual(sorted([cards('Ad 4h'), cards('As 4h')]));
    expect(takes(cards('Kd Js'), card('5c'))).toEqual([]);
  });
  it('offers the most precious cards first', () => {
    expect(takes(cards('7d 7s'), card('7c'))[0]).toEqual([LIVING]);
    expect(takes(cards('2s 6s 5d 3d'), card('Qh'))[0]).toEqual(cards('5d 3d'));
  });
  it('makes taking a must', () => {
    const d = deal({ table: cards('4s Kd'), hands: [cards('4h 2c'), cards('5d')] });
    expect(legal(d, { card: card('4h'), take: [] })).toBe(false);
    expect(legal(d, { card: card('4h'), take: cards('4s') })).toBe(true);
    expect(legal(d, { card: card('2c'), take: [] })).toBe(true);
    expect(legal(d, { card: card('5d'), take: [] })).toBe(false);
  });
  it('counts a swept table, but not with the last card of the deal', () => {
    const d = deal({ table: cards('4s 3s'), hands: [cards('7h 2c'), cards('5d')] });
    const a = play(d, { card: card('7h'), take: cards('4s 3s') });
    expect(a.done.chkobba).toBe(true);
    expect(a.deal.chkobba).toEqual([1, 0]);
    const last = deal({ deck: [], table: cards('4s 3s'), hands: [cards('7h'), []] });
    const b = play(last, { card: card('7h'), take: cards('4s 3s') });
    expect(b.done).toMatchObject({ chkobba: false, over: true });
  });
  it('gives the leftovers to whoever took last', () => {
    const d = deal({ deck: [], table: cards('4s Ks'), hands: [cards('2h'), []], last: 1 });
    const { deal: after, done } = play(d, { card: card('2h'), take: [] });
    expect(done.swept).toEqual({ to: 1, cards: cards('4s Ks 2h') });
    expect(after.won[1]).toHaveLength(3);
    expect(after.table).toEqual([]);
  });
  it('counts cards, diamonds, sevens with sixes behind them, and the living seven', () => {
    const d = deal({ won: [cards('7d 7s 6h Ad 2d'), cards('7h 7c 6s 6c 3d 4d 5d')], chkobba: [2, 0] });
    const t = count(d);
    expect(t).toMatchObject({ karta: 1, dinar: null, bermila: 1, living: 0, points: [3, 2] });
  });
  it('plays whole matches in which nothing gets lost', () => {
    for (let s = 1; s <= 60; s++) {
      const rnd = random(s);
      let m: Match = start(s * 77, s % 3 === 0 ? 21 : s % 3 === 1 ? 11 : 0);
      let moves = 0;
      while (m.winner === null && moves < 2000) {
        const all = movesOf(m.deal);
        const { match, done } = step(m, all[Math.floor(rnd() * all.length)]);
        moves++;
        const d = match.deal;
        const seen = [...d.deck, ...d.table, ...d.hands[0], ...d.hands[1], ...d.won[0], ...d.won[1]];
        expect(new Set(seen).size).toBe(40);
        expect(seen).toHaveLength(40);
        if (done.over) {
          expect(match.tally).not.toBeNull();
          expect(d.won[0].length + d.won[1].length).toBe(40);
          expect(match.points[0] - m.points[0]).toBe(match.tally?.points[0]);
        }
        m = match.winner === null ? nextDeal(match) : match;
      }
      expect(m.winner).not.toBeNull();
      expect(m.points[m.winner ?? 0]).toBeGreaterThan(m.points[m.winner === 0 ? 1 : 0]);
    }
  });
  it('goes the same way on both phones', () => {
    const [a, b] = [start(4242, 11), start(4242, 11)];
    expect(a).toEqual(b);
    expect(dealOut(9, 0)).toEqual(dealOut(9, 0));
    const m = movesOf(a.deal)[0];
    expect(step(a, m)).toEqual(step(b, m));
  });
});

describe('the cat', () => {
  const versus = (skill: number, seed: number) => {
    const rnd = random(seed);
    let m = start(seed * 31 + 5, 11);
    while (m.winner === null) {
      const all = movesOf(m.deal);
      const move = m.deal.turn === 1 ? think(m.deal, skill, rnd) : all[Math.floor(rnd() * all.length)];
      expect(legal(m.deal, move)).toBe(true);
      m = nextDeal(step(m, move).match);
    }
    return m.winner;
  };
  it('always plays by the rules and beats someone who plays at random', () => {
    let won = 0;
    for (let s = 0; s < 60; s++) won += versus(1, s) === 1 ? 1 : 0;
    expect(won).toBeGreaterThan(52);
  });
  it('is easier when it is only a kitten', () => {
    const meet = (seed: number) => {
      const rnd = random(seed);
      let m = start(seed * 13 + 1, 11);
      while (m.winner === null) m = nextDeal(step(m, think(m.deal, m.deal.turn === 1 ? 1 : 0, rnd)).match);
      return m.winner;
    };
    let sly = 0;
    for (let s = 0; s < 80; s++) sly += meet(s) === 1 ? 1 : 0;
    expect(sly).toBeGreaterThan(46);
  });
  it('takes the living seven when it can', () => {
    const d = deal({ table: cards('7d 2s Ks'), hands: [cards('5s 9s 7h'.replace('9s', 'Js')), cards('4d')] });
    expect(think(d, 1, random(1))).toEqual({ card: card('7h'), take: [LIVING] });
  });
  it('sees that a table of small cards is an invitation', () => {
    const unseen = cards('4h 5h 6h 7h Qh Jh Kh 4c 5c 6c');
    expect(danger(cards('2s 3s'), unseen, 3)).toBeGreaterThan(danger(cards('Ks Kd'), unseen, 3));
    expect(danger([], unseen, 3)).toBe(0);
  });
  it('sweeps the table when it can', () => {
    const d = deal({ table: cards('3s 4c'), hands: [cards('7h Ks 2d'), cards('4d')] });
    expect(think(d, 1, random(3)).card).toBe(card('7h'));
  });
});
