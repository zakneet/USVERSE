/** The little place a memory gets on the island, from its sticker and its name. */
export const THEMES = ['pizza', 'sea', 'wild', 'cafe', 'fair', 'trip', 'rose'] as const;
export type Theme = (typeof THEMES)[number];

const SIGNS: [Theme, string, RegExp][] = [
  ['pizza', '🍝🍕🍽🍔🌮🍣🥘🍗🥙🍟🌯🥗', /pizz|restau|resto|trattoria|burger|dinner|dîner|sushi|fast.?food|بيتزا|مطعم|عشاء|غداء/i],
  ['cafe', '☕🍰🍦🍵🧁🍩🥐🍨🥤', /caf[eé]|coffee|salon de th|glace|ice.?cream|gelat|crêpe|قهوة|مقهى|كافي/i],
  ['sea', '🏖🌅🐚🛶🌊🏝⛱🐠🐟🚤⛵', /beach|plage|\bmer\b|\bsea\b|marsa|hammamet|k[eé]libia|djerba|bizerte|ka?ntaoui|شاطئ|البحر|المرسى|الحمامات|جربة|بنزرت|قليبية/i],
  ['wild', '🏔🌲🏕🌙🌳🥾⛰🌵🐪🌌', /forest|for[eê]t|montagne|mountain|camp|rando|hike|draham|zaghouan|tozeur|douz|sahara|غابة|جبل|تخييم|عين دراهم|زغوان|توزر|صحراء/i],
  ['fair', '🎡🎶🎂🎬🎢🎪🎉🎤🎳🎭🎈🎸🎮', /cin[eé]ma|concert|festival|f[eê]te|birthday|anniversaire|party|parc d|luna|bowling|سينما|حفل|عيد ميلاد|مهرجان/i],
  ['trip', '✈🏙🚗🚆🧳🗼🚢🗺🚌🛫🏛', /voyage|trip|travel|hotel|hôtel|city|ville|a[eé]roport|airport|m[eé]dina|sidi bou|carthage|سفر|رحلة|فندق|المدينة|سيدي بو|قرطاج/i],
  ['rose', '🏡🌸💍❤💕🌹🏠💐💞💘', /maison|home|garden|jardin|دار|حديقة/i],
];

export function themeOf(emoji: string, title: string): Theme {
  // A pizza is a pizza, whatever the sticker says.
  if (SIGNS[0][2].test(title)) return 'pizza';
  const e = emoji.replace(/\uFE0F/g, '');
  const by = e && SIGNS.find(([, s]) => [...s].includes(e));
  if (by) return by[0];
  return SIGNS.find(([, , r]) => r.test(title))?.[0] ?? 'rose';
}
