export const SKINS = ['#FCE3D3', '#F5CBB0', '#E2A882', '#C68863', '#8F5B3E', '#5E3A28'] as const;
export const HAIR_COLORS = ['#2B1D1A', '#5A3825', '#A0643C', '#E2B26B', '#D9D0E6', '#E8836B', '#7B61D9', '#2E5E8C'] as const;
export const HAIR_STYLES = ['short', 'bob', 'long', 'curly', 'bun', 'wavy', 'buzz', 'none'] as const;
export const EYES = ['round', 'happy', 'sleepy', 'wink'] as const;
export const ACCESSORIES = ['none', 'glasses', 'flower', 'beanie', 'earring', 'bow', 'freckles'] as const;

export type AvatarSpec = {
  skin: number;
  hair: (typeof HAIR_STYLES)[number];
  hairColor: number;
  eyes: (typeof EYES)[number];
  accessory: (typeof ACCESSORIES)[number];
  blush: boolean;
};

export const defaultAvatar = (seed = 0): AvatarSpec => ({
  skin: seed % SKINS.length,
  hair: HAIR_STYLES[(seed * 3) % 6],
  hairColor: (seed * 5) % HAIR_COLORS.length,
  eyes: 'happy',
  accessory: 'none',
  blush: true,
});

export function normalizeAvatar(a: Partial<AvatarSpec> | null | undefined, seed = 0): AvatarSpec {
  const d = defaultAvatar(seed);
  return {
    skin: typeof a?.skin === 'number' && a.skin >= 0 && a.skin < SKINS.length ? a.skin : d.skin,
    hair: a?.hair && HAIR_STYLES.includes(a.hair) ? a.hair : d.hair,
    hairColor: typeof a?.hairColor === 'number' && a.hairColor >= 0 && a.hairColor < HAIR_COLORS.length ? a.hairColor : d.hairColor,
    eyes: a?.eyes && EYES.includes(a.eyes) ? a.eyes : d.eyes,
    accessory: a?.accessory && ACCESSORIES.includes(a.accessory) ? a.accessory : d.accessory,
    blush: typeof a?.blush === 'boolean' ? a.blush : d.blush,
  };
}
