import type { MoodName } from './engine/sky';
import type { Air } from './hud';
import type { Season } from './island/scenery';

/** The season outside the window. */
export const seasonNow = (d = new Date()): Season => (['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'] as const)[d.getMonth()];
/** When the sun rises and sets, near enough: as in Tunis, for a clock on the time of its place. */
export function sun(d: Date): { rise: number; set: number } {
  const day = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 86400000;
  const k = Math.cos(((day + 10) / 365.25) * 2 * Math.PI);
  return { rise: 6.25 + 1.2 * k, set: 18.35 - 1.25 * k };
}
export function moodFor(air: Air, d = new Date()): MoodName {
  const h = d.getHours() + d.getMinutes() / 60;
  const { rise, set } = sun(d);
  const real: MoodName = h < rise - 0.7 || h >= set + 1.2 ? 'night' : h < rise + 1.2 ? 'golden' : h < set - 1.6 ? 'day' : h < set ? 'golden' : 'dusk';
  const m = air.sky === 'real' ? real : air.sky;
  // Clouds take the sun away, but not the night.
  return air.weather !== 'clear' && m !== 'night' && m !== 'dusk' ? 'grey' : m;
}
