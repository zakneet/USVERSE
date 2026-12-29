import { seasonNow } from './clock';
import type { Game } from './hud';

/** Pictures taken inside our world, for the screens that lead into it. Part of the first download: nothing of the engine here. */
export const GAME_COVER: Record<Game, number> = {
  kitchen: require('../../../assets/world/covers/kitchen.webp'),
  escape: require('../../../assets/world/covers/escape.webp'),
  race: require('../../../assets/world/covers/race.webp'),
  duel: require('../../../assets/world/covers/duel.webp'),
  draw: require('../../../assets/world/covers/draw.webp'),
  stars: require('../../../assets/world/covers/stars.webp'),
  hunt: require('../../../assets/world/covers/hunt.webp'),
  chkobba: require('../../../assets/world/covers/chkobba.webp'),
};

/** The sticker of each game, in the order we show them. */
export const GAME_FACE: Record<Game, string> = { chkobba: '🃏', kitchen: '🍕', escape: '🗝️', race: '✈️', duel: '⚡', draw: '🎨', stars: '🌠', hunt: '🎁' };

const ISLAND = {
  green: {
    day: require('../../../assets/world/covers/island_day.webp'),
    golden: require('../../../assets/world/covers/island_golden.webp'),
    night: require('../../../assets/world/covers/island_night.webp'),
  },
  snow: {
    day: require('../../../assets/world/covers/snow_day.webp'),
    golden: require('../../../assets/world/covers/snow_golden.webp'),
    night: require('../../../assets/world/covers/snow_night.webp'),
  },
} as const;

/** Our island as it looks at this hour and in this season. */
export function islandCover(hour: number, date = new Date()): number {
  const light = hour < 6 || hour >= 20 ? 'night' : hour < 9 || hour >= 16 ? 'golden' : 'day';
  return ISLAND[seasonNow(date) === 'winter' ? 'snow' : 'green'][light];
}
