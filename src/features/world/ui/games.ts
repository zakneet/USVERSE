import type { ComponentType } from 'react';
import { CardsOptions, firstGoal } from '../chkobba/Options';
import { GAME_FACE } from '../covers';
import type { Game } from '../hud';
import { DrawOptions } from '../draw/Options';
import { EscapeOptions, firstRank } from '../escape/Options';
import { RaceOptions } from '../race/Options';
import { firstWay } from '../race/setup';
import { firstShift, KitchenOptions, type Opts } from '../kitchen/Options';

export type Playable = {
  game: Game;
  emoji: string;
  solo: boolean;
  /** What travels with the invitation, and how it is chosen. */
  opts?: () => Opts;
  Options?: ComponentType<{ value: Opts; onChange: (o: Opts) => void }>;
  /** The loser owes the winner something. */
  stake?: boolean;
};
/** What can be played, in the order shown. */
export const PLAYABLE: Playable[] = [
  { game: 'kitchen', emoji: GAME_FACE.kitchen, solo: true, opts: firstShift, Options: KitchenOptions },
  { game: 'escape', emoji: GAME_FACE.escape, solo: true, opts: firstRank, Options: EscapeOptions },
  { game: 'chkobba', emoji: GAME_FACE.chkobba, solo: true, opts: firstGoal, Options: CardsOptions, stake: true },
  { game: 'race', emoji: GAME_FACE.race, solo: true, opts: firstWay, Options: RaceOptions, stake: true },
  { game: 'duel', emoji: GAME_FACE.duel, solo: true, stake: true },
  { game: 'draw', emoji: GAME_FACE.draw, solo: true, opts: () => ({ way: 'guess', level: 'easy' }), Options: DrawOptions },
  { game: 'stars', emoji: GAME_FACE.stars, solo: true },
  { game: 'hunt', emoji: GAME_FACE.hunt, solo: true, stake: true },
];
