export const SKINS = ['#FCE3D3', '#F5CBB0', '#E2A882', '#C68863', '#8F5B3E', '#5E3A28'] as const;
export const HAIR_COLORS = ['#2B1D1A', '#5A3825', '#A0643C', '#E2B26B', '#D9D0E6', '#E8836B', '#7B61D9', '#2E5E8C'] as const;
export const IRISES = ['#3A2418', '#5F3E24', '#7A5230', '#6E8F5E', '#5B87A8', '#8A959E'] as const;
export const HAIR_STYLES = ['short', 'bob', 'long', 'curly', 'curls', 'bun', 'wavy', 'buzz', 'none'] as const;
export const EYES = ['round', 'happy', 'sleepy', 'wink'] as const;
export const ACCESSORIES = ['none', 'glasses', 'flower', 'beanie', 'earring', 'bow', 'freckles'] as const;
export const BEARDS = ['none', 'stubble', 'moustache', 'goatee', 'full'] as const;
export const OUTFITS = ['hoodie', 'sweater', 'dress'] as const;
/** What makes a face somebody's: each goes from -1 to 1, 0 being the drawn face. */
export const TRAITS = ['wide', 'long', 'jaw', 'eyes', 'gap', 'nose', 'noseLong', 'mouth', 'lips', 'brow'] as const;

export type Trait = (typeof TRAITS)[number];
export type Face = Record<Trait, number>;
export type AvatarSpec = {
  skin: number;
  hair: (typeof HAIR_STYLES)[number];
  hairColor: number;
  eyes: (typeof EYES)[number];
  accessory: (typeof ACCESSORIES)[number];
  blush: boolean;
  beard: (typeof BEARDS)[number];
  /** Colour of the eyes; null lets the skin decide, as before faces could be shaped. */
  iris: number | null;
  /** Between two of the skins, when a photo said so. */
  tone: number | null;
  /** The very colour of the hair, when a photo said so. */
  dye: string | null;
  /** Clothes; null goes with the avatar style. */
  outfit: (typeof OUTFITS)[number] | null;
  face: Face;
  /** How it came to be; null has not been asked yet. */
  made: 'photo' | 'kept' | null;
};

export const plainFace = (): Face => Object.fromEntries(TRAITS.map((t) => [t, 0])) as Face;

export const defaultAvatar = (seed = 0): AvatarSpec => ({
  skin: seed % SKINS.length,
  hair: (['short', 'bob', 'long', 'curly', 'bun', 'wavy'] as const)[(seed * 3) % 6],
  hairColor: (seed * 5) % HAIR_COLORS.length,
  eyes: 'happy',
  accessory: 'none',
  blush: true,
  beard: 'none',
  iris: null,
  tone: null,
  dye: null,
  outfit: null,
  face: plainFace(),
  made: null,
});

const index = (v: unknown, n: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n;
const step = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(-1, Math.min(1, v)) * 20) / 20 : 0);

/** Whatever was saved, by any version of the app, becomes a whole avatar. */
export function normalizeAvatar(a: Partial<AvatarSpec> | null | undefined, seed = 0): AvatarSpec {
  const d = defaultAvatar(seed);
  const skin = index(a?.skin, SKINS.length) ? a.skin : d.skin;
  const face = plainFace();
  for (const t of TRAITS) face[t] = step(a?.face?.[t]);
  return {
    skin,
    hair: a?.hair && HAIR_STYLES.includes(a.hair) ? a.hair : d.hair,
    hairColor: index(a?.hairColor, HAIR_COLORS.length) ? a.hairColor : d.hairColor,
    eyes: a?.eyes && EYES.includes(a.eyes) ? a.eyes : d.eyes,
    accessory: a?.accessory && ACCESSORIES.includes(a.accessory) ? a.accessory : d.accessory,
    blush: typeof a?.blush === 'boolean' ? a.blush : d.blush,
    beard: a?.beard && BEARDS.includes(a.beard) ? a.beard : 'none',
    iris: index(a?.iris, IRISES.length) ? a.iris : null,
    // A fine tone only makes sense next to the skin it refines.
    tone: typeof a?.tone === 'number' && Math.abs(a.tone - skin) <= 0.51 && a.tone >= 0 && a.tone <= SKINS.length - 1 ? a.tone : null,
    dye: typeof a?.dye === 'string' && /^#[0-9a-f]{6}$/i.test(a.dye) ? a.dye : null,
    outfit: a?.outfit && OUTFITS.includes(a.outfit) ? a.outfit : null,
    face,
    made: a?.made === 'photo' || a?.made === 'kept' ? a.made : null,
  };
}

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c: number[]) =>
  `#${c
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
export const blend = (a: string, b: string, t: number) => {
  const [p, q] = [parts(a), parts(b)];
  return toHex(p.map((v, i) => v + (q[i] - v) * t));
};

/** The flat colours of an avatar, for drawings of it. */
export const skinOf = (a: AvatarSpec) => {
  if (a.tone === null) return SKINS[a.skin] as string;
  const i = Math.min(SKINS.length - 2, Math.floor(a.tone));
  return blend(SKINS[i], SKINS[i + 1], a.tone - i);
};
export const hairOf = (a: AvatarSpec) => a.dye ?? HAIR_COLORS[a.hairColor];
