import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Season, Weather } from './island/scenery';
import type { Spot } from './island/map';
import type { Act, Want } from './island/walk';

/** Games played inside the world. */
export type Game = 'kitchen' | 'race' | 'escape' | 'duel' | 'draw' | 'stars' | 'hunt' | 'chkobba';
export const GAMES: readonly Game[] = ['kitchen', 'race', 'escape', 'duel', 'draw', 'stars', 'hunt', 'chkobba'];
export type SkyChoice = 'golden' | 'real' | 'day' | 'dusk' | 'night';
export type Air = { sky: SkyChoice; season: Season | 'auto'; weather: Weather };

export type Around = {
  spot: Spot | null;
  pet: boolean;
  seat: string | null;
  act: Act | null;
  hand: boolean;
  holding: boolean;
  want: Want | null;
  pair: Want | null;
  /** What my partner is asking for. */
  theyWant: Want | null;
  theyReach: boolean;
  /** Metres to my partner; rounded, so that the picture on top changes rarely. */
  far: number;
};
export const NOWHERE: Around = { spot: null, pet: false, seat: null, act: null, hand: false, holding: false, want: null, pair: null, theyWant: null, theyReach: false, far: 99 };

export type Invite = { id: string; game: Game; by: 'me' | 'you'; opts: Record<string, unknown> };
export type Session = { id: string; game: Game; duo: boolean; seed: number; opts: Record<string, unknown> };

/** What the buttons and texts over the picture show. Changes a few times a second at most. */
export type Hud = {
  /** How much is loaded, from 0 to 1; null when one can play. */
  loading: number | null;
  failed: boolean;
  place: 'island' | 'kitchen' | 'escape' | 'home';
  /** The picture behind the first screens: still flying towards it, or there. Null while we walk about. */
  front: 'flying' | 'there' | null;
  /** A game to be asked for as soon as my partner is here. */
  wish: { game: Game; opts: Record<string, unknown> } | null;
  here: boolean;
  /** My partner is here, but walks about somewhere else. */
  elsewhere: 'island' | 'home' | null;
  direct: boolean;
  around: Around;
  /** The memory whose photo fills the picture. */
  gaze: number | null;
  air: Air;
  night: boolean;
  invite: Invite | null;
  session: Session | null;
  /** Waiting for my partner's phone to be ready. */
  waiting: boolean;
  /** Moved at least once: the hints can go. */
  moved: boolean;
  by: 'touch' | 'keys' | 'pad';
  /** Each game keeps its own numbers here. */
  game: unknown;
  /** How often the prize of this round was put back for another one. */
  swaps: number;
};

export const createHud = (): StoreApi<Hud> =>
  createStore<Hud>(() => ({
    loading: 0,
    failed: false,
    place: 'island',
    front: null,
    wish: null,
    here: false,
    elsewhere: null,
    direct: false,
    around: NOWHERE,
    gaze: null,
    air: { sky: 'golden', season: 'auto', weather: 'clear' },
    night: false,
    invite: null,
    session: null,
    waiting: false,
    moved: false,
    by: 'keys',
    game: null,
    swaps: 0,
  }));
