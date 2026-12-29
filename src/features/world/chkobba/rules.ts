import { random } from '../island/map';

/**
 * Chkobba, as played in the cafés of Tunisia: forty cards, four on the table,
 * three in each hand. Pure numbers: both phones play the same game from the
 * same seed, and only the moves travel.
 */
export type Card = number;
export type Side = 0 | 1;
/** Diamonds come first: they are the "dinari" one collects. */
export const SUITS = ['diamond', 'heart', 'spade', 'club'] as const;
export const suitOf = (c: Card) => Math.floor(c / 10);
/** What it takes: ace to seven, then queen 8, jack 9 and king 10. */
export const worth = (c: Card) => (c % 10) + 1;
export const LETTERS = ['A', '2', '3', '4', '5', '6', '7', 'Q', 'J', 'K'] as const;
export const letterOf = (c: Card) => LETTERS[c % 10];
/** The seven of diamonds: "es-sab3a el-7ayya", the living seven. */
export const LIVING: Card = 6;
export const CARDS = 40;

export type Move = { card: Card; take: Card[] };
export type Deal = {
  deck: Card[];
  table: Card[];
  hands: [Card[], Card[]];
  won: [Card[], Card[]];
  /** Times each of us swept the table. */
  chkobba: [number, number];
  turn: Side;
  /** Who took last: the leftovers are theirs. */
  last: Side | null;
};
export type Pair = [number, number];
export type Tally = {
  cards: Pair;
  dinari: Pair;
  sevens: Pair;
  sixes: Pair;
  chkobba: Pair;
  /** Who gets each point; null when it is shared ("baji"). */
  karta: Side | null;
  dinar: Side | null;
  bermila: Side | null;
  living: Side | null;
  points: Pair;
};
export type Match = {
  seed: number;
  /** Points to reach; 0 is a single deal. */
  goal: number;
  /** Which deal is played. */
  n: number;
  points: Pair;
  deal: Deal;
  tally: Tally | null;
  winner: Side | null;
};
/** What a move did, for whoever draws it. */
export type Done = { by: Side; card: Card; take: Card[]; chkobba: boolean; dealt: boolean; swept: { to: Side; cards: Card[] } | null; over: boolean };

const other = (s: Side): Side => (s === 0 ? 1 : 0);
export { other as otherSide };

/** Forty cards in a new order. Three kings on the first table would spoil the deal: those are mixed again. */
export function shuffled(seed: number): Card[] {
  const rnd = random(seed >>> 0);
  for (;;) {
    const deck = Array.from({ length: CARDS }, (_, i) => i);
    for (let i = CARDS - 1; i > 0; i--) {
      const k = Math.floor(rnd() * (i + 1));
      [deck[i], deck[k]] = [deck[k], deck[i]];
    }
    if (deck.slice(0, 4).filter((c) => worth(c) === 10).length < 3) return deck;
  }
}

export function dealOut(seed: number, first: Side): Deal {
  const deck = shuffled(seed);
  const table = deck.splice(0, 4);
  const hands: Deal['hands'] = [[], []];
  hands[first] = deck.splice(0, 3);
  hands[other(first)] = deck.splice(0, 3);
  return { deck, table, hands, won: [[], []], chkobba: [0, 0], turn: first, last: null };
}

const seedOf = (seed: number, n: number) => (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
/** Who plays first changes with every deal. */
const firstOf = (seed: number, n: number): Side => ((seed + n) % 2 === 0 ? 0 : 1);

export const start = (seed: number, goal: number): Match => ({ seed, goal, n: 0, points: [0, 0], deal: dealOut(seedOf(seed, 0), firstOf(seed, 0)), tally: null, winner: null });

/** How good it is to own a card; what is worth counting decides. */
export const prize = (c: Card) => 1 + (suitOf(c) === 0 ? 1.5 : 0) + (worth(c) === 7 ? 4 : worth(c) === 6 ? 0.8 : 0) + (c === LIVING ? 6 : 0);
export const prizeOf = (cards: readonly Card[]) => cards.reduce((s, c) => s + prize(c), 0);

/** Everything a card may take, the best first. One equal card goes before any sum. */
export function takes(table: readonly Card[], card: Card): Card[][] {
  const w = worth(card);
  const same = table.filter((c) => worth(c) === w).map((c) => [c]);
  const out: Card[][] = same;
  if (!same.length) {
    const small = table.filter((c) => worth(c) < w);
    const go = (from: number, left: number, got: Card[]) => {
      if (left === 0) out.push(got);
      else for (let i = from; i < small.length; i++) if (worth(small[i]) <= left) go(i + 1, left - worth(small[i]), [...got, small[i]]);
    };
    go(0, w, []);
  }
  return out.sort((a, b) => prizeOf(b) - prizeOf(a));
}

const sameSet = (a: readonly Card[], b: readonly Card[]) => a.length === b.length && a.every((c) => b.includes(c));
/** Taking is a must when one can. */
export function legal(d: Deal, m: Move): boolean {
  if (!d.hands[d.turn].includes(m.card)) return false;
  const all = takes(d.table, m.card);
  return all.length ? all.some((t) => sameSet(t, m.take)) : m.take.length === 0;
}
export const movesOf = (d: Deal): Move[] =>
  d.hands[d.turn].flatMap((card) => {
    const all = takes(d.table, card);
    return all.length ? all.map((take) => ({ card, take })) : [{ card, take: [] }];
  });

/** Plays a card; the deal it is given stays as it was. */
export function play(d: Deal, m: Move): { deal: Deal; done: Done } {
  const by = d.turn;
  const deal: Deal = { ...d, deck: [...d.deck], table: [...d.table], hands: [[...d.hands[0]], [...d.hands[1]]], won: [[...d.won[0]], [...d.won[1]]], chkobba: [...d.chkobba], turn: other(by) };
  deal.hands[by] = deal.hands[by].filter((c) => c !== m.card);
  const empty = !deal.hands[0].length && !deal.hands[1].length;
  const over = empty && !deal.deck.length;
  let chkobba = false;
  if (m.take.length) {
    deal.table = deal.table.filter((c) => !m.take.includes(c));
    deal.won[by].push(m.card, ...m.take);
    deal.last = by;
    // Sweeping with the very last card does not count.
    chkobba = !deal.table.length && !over;
    if (chkobba) deal.chkobba[by]++;
  } else deal.table.push(m.card);
  let swept: Done['swept'] = null;
  if (over && deal.last !== null && deal.table.length) {
    swept = { to: deal.last, cards: deal.table };
    deal.won[deal.last].push(...deal.table);
    deal.table = [];
  }
  const dealt = empty && !over;
  if (dealt) {
    deal.hands[deal.turn] = deal.deck.splice(0, 3);
    deal.hands[by] = deal.deck.splice(0, 3);
  }
  return { deal, done: { by, card: m.card, take: m.take, chkobba, dealt, swept, over } };
}

const more = ([a, b]: Pair): Side | null => (a > b ? 0 : b > a ? 1 : null);
export function count(d: Deal): Tally {
  const n = (f: (c: Card) => boolean): Pair => [d.won[0].filter(f).length, d.won[1].filter(f).length];
  const cards = n(() => true);
  const dinari = n((c) => suitOf(c) === 0);
  const sevens = n((c) => worth(c) === 7);
  const sixes = n((c) => worth(c) === 6);
  const t = { karta: more(cards), dinar: more(dinari), bermila: more(sevens) ?? more(sixes), living: d.won[0].includes(LIVING) ? 0 : d.won[1].includes(LIVING) ? 1 : null } satisfies Partial<Tally>;
  const points: Pair = [d.chkobba[0], d.chkobba[1]];
  for (const w of Object.values(t)) if (w !== null) points[w]++;
  return { cards, dinari, sevens, sixes, chkobba: [...d.chkobba], ...t, points };
}

/** The whole match after one more move. */
export function step(m: Match, move: Move): { match: Match; done: Done } {
  const { deal, done } = play(m.deal, move);
  if (!done.over) return { match: { ...m, deal }, done };
  const tally = count(deal);
  const points: Pair = [m.points[0] + tally.points[0], m.points[1] + tally.points[1]];
  const enough = Math.max(...points) >= (m.goal || 1);
  return { match: { ...m, deal, points, tally, winner: enough ? more(points) : null }, done };
}
/** The deal after the count; nothing changes while one is still being played, or once somebody won. */
export function nextDeal(m: Match): Match {
  if (!m.tally || m.winner !== null) return m;
  const n = m.n + 1;
  return { ...m, n, tally: null, deal: dealOut(seedOf(m.seed, n), firstOf(m.seed, n)) };
}
