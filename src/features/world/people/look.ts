import { ACCESSORIES, type AvatarSpec, type Face, hairOf, IRISES, normalizeAvatar } from '@/design/components/avatar-spec';
import { accents, type AccentName } from '@/design/tokens';

/** How an avatar becomes a person of the world: which pieces, which colours. */
export type Figure = 'm' | 'n' | 'f';
export type Outfit = 'sweater' | 'hoodie' | 'dress';
export type Who = { avatar: Partial<AvatarSpec> | null | undefined; accent: AccentName | null | undefined; presentation?: 'girl' | 'boy' | 'neutral' | null; seed: number };

type Rgb = [number, number, number];
export type Look = {
  outfit: string;
  hair: string | null;
  accessory: string | null;
  head: string;
  figure: Figure;
  eyes: AvatarSpec['eyes'];
  blush: number;
  face: Face;
  beard: string | null;
  stubble: number;
  slots: Rgb[];
  key: string;
};

/** Skin as light finds it (linear); the avatar's flat colours are lighter than any real skin. */
const SKIN: readonly Rgb[] = [
  [0.52, 0.315, 0.225],
  [0.45, 0.248, 0.162],
  [0.34, 0.172, 0.1],
  [0.235, 0.112, 0.062],
  [0.145, 0.07, 0.041],
  [0.075, 0.036, 0.022],
];
/** The eyes that go with a skin when nobody chose any. */
const IRIS_OF: readonly string[] = ['#5B87A8', '#6E8F5E', '#7A5230', '#5F3E24', '#4A2E1C', '#3A2418'];

export const linear = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
};
const mul = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function lookOf({ avatar, accent, presentation, seed }: Who): Look {
  const a = normalizeAvatar(avatar, seed);
  const c = accents[accent ?? 'lavender'] ?? accents.lavender;
  const figure: Figure = presentation === 'girl' ? 'f' : presentation === 'boy' ? 'm' : 'n';
  const outfit: Outfit = a.outfit ?? (presentation === 'girl' ? 'dress' : presentation === 'boy' ? 'hoodie' : 'sweater');
  // Under a beanie, tall hair would poke through.
  const hair = a.accessory === 'beanie' && (a.hair === 'bun' || a.hair === 'curly' || a.hair === 'curls' || a.hair === 'short') ? 'buzz' : a.hair;
  const tone = a.tone ?? a.skin;
  const low = Math.min(SKIN.length - 2, Math.floor(tone));
  const skin = mix(SKIN[low], SKIN[low + 1], tone - low);
  const main = linear(c.base);
  const strands = linear(hairOf(a));
  const slots: Rgb[] = [
    [1, 1, 1],
    skin,
    mul(strands, 1.05),
    mul(mix(main, [0.45, 0.4, 0.4], 0.08), 1.15),
    mul(main, 0.62),
    mix([0.86, 0.78, 0.68], main, 0.08),
    mix(skin, [0.55, 0.14, 0.14], 0.5),
    mul(strands, !a.dye && a.hairColor === 4 ? 0.5 : 0.7),
    linear(a.iris === null ? IRIS_OF[a.skin] : IRISES[a.iris]),
  ];
  // Printed cloth: the same colour, with dots or stripes drawn by the shader.
  slots.push(slots[3], slots[3]);
  // A beard: the hair's colour without its shine.
  slots.push(mul(strands, 0.62));
  return {
    outfit: `${outfit}_${figure}`,
    hair: hair === 'none' ? null : `hair_${hair}`,
    accessory: a.accessory === 'none' || !ACCESSORIES.includes(a.accessory) ? null : `acc_${a.accessory}`,
    head: `head_${figure}`,
    figure,
    eyes: a.eyes,
    blush: a.blush ? 1 : 0.3,
    face: a.face,
    beard: a.beard === 'none' || a.beard === 'stubble' ? null : `beard_${a.beard}`,
    stubble: a.beard === 'none' ? 0 : a.beard === 'stubble' ? 0.5 : a.beard === 'full' ? 0.35 : 0.22,
    slots,
    key: JSON.stringify([{ ...a, made: null }, accent, figure, outfit]),
  };
}
