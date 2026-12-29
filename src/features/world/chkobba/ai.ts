import { type Card, CARDS, type Deal, type Move, movesOf, otherSide, prize, prizeOf, type Side, takes, worth } from './rules';

const SWEEP = 11;

/** What the other one may take from this table, as seen by someone who only knows the cards that were shown. */
export function danger(table: readonly Card[], unseen: readonly Card[], theirHand: number, sweeps = true): number {
  if (!table.length || !theirHand || !unseen.length) return 0;
  const left = new Array<number>(11).fill(0);
  for (const c of unseen) left[worth(c)]++;
  const all: { p: number; loss: number }[] = [];
  for (let w = 1; w <= 10; w++) {
    if (!left[w]) continue;
    const best = takes(table, w - 1)[0];
    if (!best) continue;
    all.push({ p: 1 - (1 - left[w] / unseen.length) ** theirHand, loss: prizeOf(best) + 1 + (sweeps && best.length === table.length ? SWEEP : 0) });
  }
  // They play their best card: the second best only counts when the best is not in their hand.
  all.sort((a, b) => b.loss - a.loss);
  let [sum, none] = [0, 1];
  for (const { p, loss } of all) {
    sum += none * p * loss;
    none *= 1 - p;
  }
  return sum;
}

/**
 * How the cat plays. It never looks into the other hand. Skill 0 is a kitten that
 * grabs what it sees, 1 remembers every card.
 */
export function think(d: Deal, skill: number, rnd: () => number): Move {
  const me: Side = d.turn;
  const known = new Set([...d.table, ...d.hands[me], ...d.won[0], ...d.won[1]]);
  const unseen = Array.from({ length: CARDS }, (_, i) => i).filter((c) => !known.has(c));
  const theirs = d.hands[otherSide(me)].length;
  let best: { move: Move; score: number } | null = null;
  for (const move of movesOf(d)) {
    const left = d.table.filter((c) => !move.take.includes(c));
    const final = !d.deck.length && !theirs && d.hands[me].length === 1;
    let score = move.take.length ? prizeOf(move.take) + prize(move.card) : -prize(move.card) * 0.35;
    if (move.take.length && !left.length && !final) score += SWEEP;
    const after = move.take.length ? left : [...left, move.card];
    score -= danger(after, unseen, theirs) * (0.25 + 0.55 * skill);
    score += (rnd() - 0.5) * (1 - skill) * 9;
    if (!best || score > best.score) best = { move, score };
  }
  // There is always something to play: hands are never empty on one's turn.
  return best!.move;
}
