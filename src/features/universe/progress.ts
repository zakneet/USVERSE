import type { Biome } from '@/lib/types';

/**
 * Universe growth. Sparks come from shared actions (server-side triggers):
 * new memory folders, memories, house building sessions, gentle nudges.
 * The curve is gentle: something new blooms every week or so for an active couple.
 * Progress only ever grows — missing a day never takes anything away.
 */
export const SPARKS_PER_LEVEL = 5;

export function levelFor(sparks: number) {
  return Math.floor(Math.sqrt(Math.max(0, sparks) / SPARKS_PER_LEVEL)) + 1;
}

export function sparksForLevel(level: number) {
  return SPARKS_PER_LEVEL * (level - 1) ** 2;
}

export function progressFor(sparks: number) {
  const level = levelFor(sparks);
  const from = sparksForLevel(level);
  const to = sparksForLevel(level + 1);
  return { level, from, to, ratio: (sparks - from) / (to - from), remaining: to - sparks };
}

/** What blooms in the universe, by level. */
export const UNLOCKS = [
  { level: 1, key: 'cottage' },
  { level: 2, key: 'tree' },
  { level: 3, key: 'flowers' },
  { level: 4, key: 'pond' },
  { level: 5, key: 'lanterns' },
  { level: 6, key: 'lampions' },
  { level: 7, key: 'mochi' },
  { level: 8, key: 'rainbow' },
  { level: 10, key: 'islet' },
] as const;
export type UnlockKey = (typeof UNLOCKS)[number]['key'];

export const unlocked = (level: number) => new Set<UnlockKey>(UNLOCKS.filter((u) => u.level <= level).map((u) => u.key));
export const nextUnlock = (level: number) => UNLOCKS.find((u) => u.level > level) ?? null;

export const BIOMES: Biome[] = ['floating-island', 'dream-garden', 'space-planet', 'beach', 'magic-forest'];

export const BIOME_SKY: Record<Biome, { sky: [string, string]; ground: string; groundDark: string; rock: string; star: string }> = {
  'floating-island': { sky: ['#CFC2FF', '#FFD3C2'], ground: '#9ED9B5', groundDark: '#6DBB8E', rock: '#B79C9C', star: '#FFFFFF' },
  'dream-garden': { sky: ['#C9F0DE', '#FFF1D6'], ground: '#B5E3A1', groundDark: '#86C66F', rock: '#C9A98F', star: '#FFFFFF' },
  'space-planet': { sky: ['#1B1033', '#3E2E66'], ground: '#B9A7F5', groundDark: '#8C74E0', rock: '#5E4669', star: '#FFE9A8' },
  beach: { sky: ['#AFD6FF', '#FFE0C2'], ground: '#F6DDAE', groundDark: '#E8C384', rock: '#C9A57D', star: '#FFFFFF' },
  'magic-forest': { sky: ['#1E3B44', '#6B5BA8'], ground: '#5FB58F', groundDark: '#3F8E6C', rock: '#4A3F55', star: '#D7FFEF' },
};
