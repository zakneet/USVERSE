import type { ComponentType } from 'react';
import { CardsOptions, firstGoal } from '../chkobba/Options';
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
  { game: 'kitchen', emoji: '🍕', solo: true, opts: firstShift, Options: KitchenOptions },
  { game: 'escape', emoji: '🗝️', solo: true, opts: firstRank, Options: EscapeOptions },
  { game: 'chkobba', emoji: '🃏', solo: true, opts: firstGoal, Options: CardsOptions, stake: true },
  { game: 'race', emoji: '✈️', solo: true, opts: firstWay, Options: RaceOptions, stake: true },
  { game: 'duel', emoji: '⚡', solo: true, stake: true },
  { game: 'draw', emoji: '🎨', solo: true, opts: () => ({ way: 'guess', level: 'easy' }), Options: DrawOptions },
  { game: 'stars', emoji: '🌠', solo: true },
  { game: 'hunt', emoji: '🎁', solo: true, stake: true },
];
