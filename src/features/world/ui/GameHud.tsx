import type { ComponentType } from 'react';
import type { Profile } from '@/lib/types';
import { CardsView } from '../chkobba/Hud';
import type { Game } from '../hud';
import { DrawView } from '../draw/Hud';
import { DuelView } from '../duel/Hud';
import { EscapeView } from '../escape/Hud';
import { KitchenView } from '../kitchen/Hud';
import { HuntView } from '../hunt/Hud';
import { RaceView } from '../race/Hud';
import { StarsView } from '../stars/Hud';
import type { World } from '../world';

export type GameHudProps = { world: World; me: Profile; partner: Profile | null; name: string };
/** Each game brings what is shown over its picture. */
export const HUDS: Partial<Record<Game, ComponentType<GameHudProps>>> = {
  kitchen: KitchenView,
  escape: EscapeView,
  race: RaceView,
  duel: DuelView,
  draw: DrawView,
  stars: StarsView,
  hunt: HuntView,
  chkobba: CardsView,
};
