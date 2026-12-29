import type { MoodName } from './engine/sky';
import type { Air } from './hud';
import type { Season } from './island/scenery';

/** The season outside the window. */
export const seasonNow = (d = new Date()): Season => (['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'] as const)[d.getMonth()];
export function moodFor(air: Air, d = new Date()): MoodName {
  const h = d.getHours() + d.getMinutes() / 60;
  const real: MoodName = h < 5.5 || h >= 20.5 ? 'night' : h < 8 ? 'golden' : h < 16.5 ? 'day' : h < 19 ? 'golden' : 'dusk';
  const m = air.sky === 'real' ? real : air.sky;
  // Clouds take the sun away, but not the night.
  return air.weather !== 'clear' && m !== 'night' && m !== 'dusk' ? 'grey' : m;
}
