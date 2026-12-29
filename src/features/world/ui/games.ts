import type { ComponentType } from 'react';
import type { Game } from '../hud';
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
};
/** What can be played, in the order shown. */
export const PLAYABLE: Playable[] = [
  { game: 'kitchen', emoji: '🍕', solo: true, opts: firstShift, Options: KitchenOptions },
  { game: 'race', emoji: '✈️', solo: true, opts: firstWay, Options: RaceOptions },
];
