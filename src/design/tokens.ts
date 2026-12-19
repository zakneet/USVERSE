/**
 * USVERSE design tokens.
 * Primitive → semantic → space. Components only consume semantic tokens.
 * 4px spacing base, Major Third (1.25) type scale.
 */

// ───────────────────────────────── primitives
export const palette = {
  plum950: '#160E1A',
  plum900: '#22152A',
  plum800: '#2E1E37',
  plum700: '#45304F',
  plum600: '#5E4669',
  plum500: '#7A6283',
  plum300: '#B7A7BC',
  plum200: '#D9CEDB',

  cream50: '#FFFBF6',
  cream100: '#FFF6EC',
  cream200: '#FBEBDA',
  cream300: '#F3DDC6',

  lavender100: '#EFEAFF',
  lavender200: '#DDD3FF',
  lavender400: '#B9A7F5',
  lavender600: '#7B61D9',
  lavender700: '#5F46B8',

  peach100: '#FFEDE5',
  peach300: '#FFC6B0',
  peach500: '#FF9F80',
  peach700: '#A13F26',

  rose100: '#FDE8EE',
  rose300: '#F6B5C7',
  rose500: '#E5718F',

  berry500: '#B4386A',
  berry600: '#962B57',
  berry700: '#7A2147',

  mint100: '#E3F7EF',
  mint300: '#A8E6CE',
  mint600: '#2E9C78',
  mint700: '#217A5D',

  sky100: '#E6F0FF',
  sky300: '#B3CCFF',
  sky600: '#3F6FD8',

  honey300: '#FFD98A',
  honey600: '#B8860B',

  stone50: '#F7F5F2',
  stone100: '#EDE9E4',
  stone300: '#CFC8BF',
  stone500: '#8C847A',
  stone700: '#4A453F',
  stone900: '#1F1C19',

  white: '#FFFFFF',
  black: '#000000',
} as const;

// ───────────────────────────────── personal accents (each partner picks one)
export const accents = {
  lavender: { base: palette.lavender600, soft: palette.lavender100, mid: palette.lavender400, ink: palette.lavender700 },
  peach: { base: palette.peach500, soft: palette.peach100, mid: palette.peach300, ink: palette.peach700 },
  rose: { base: palette.rose500, soft: palette.rose100, mid: palette.rose300, ink: palette.berry600 },
  berry: { base: palette.berry500, soft: palette.rose100, mid: palette.rose300, ink: palette.berry700 },
  mint: { base: palette.mint600, soft: palette.mint100, mid: palette.mint300, ink: palette.mint700 },
  sky: { base: palette.sky600, soft: palette.sky100, mid: palette.sky300, ink: '#2B54AE' },
  honey: { base: palette.honey600, soft: '#FFF4DA', mid: palette.honey300, ink: '#7A5A08' },
} as const;
export type AccentName = keyof typeof accents;
export const accentNames = Object.keys(accents) as AccentName[];

// ───────────────────────────────── semantic themes
export const lightColors = {
  bg: palette.cream50,
  bgElevated: palette.white,
  surface: palette.white,
  surfaceAlt: palette.cream100,
  surfaceSunken: palette.cream200,
  border: '#EEDFD0',
  borderStrong: palette.cream300,
  text: palette.plum900,
  textMuted: palette.plum600,
  textSubtle: palette.plum500,
  textInverse: palette.cream50,
  primary: palette.plum900,
  onPrimary: palette.cream50,
  focus: palette.lavender600,
  love: palette.berry500,
  success: palette.mint700,
  warning: palette.honey600,
  danger: '#C0362C',
  dangerSoft: '#FCE6E3',
  overlay: 'rgba(34, 21, 42, 0.42)',
  shadow: '#5A2D4A',
  // Space identities
  usFrom: palette.lavender200,
  usTo: palette.peach300,
  memoryPaper: '#FFF8EE',
  memoryInk: '#3B2A22',
  studioBg: palette.stone50,
  studioPanel: palette.white,
  studioInk: palette.stone900,
  studioLine: palette.stone300,
  gamePop: palette.mint300,
  glass: 'rgba(255, 255, 255, 0.8)',
  glassBorder: 'rgba(255, 255, 255, 0.95)',
};

export type ColorTokens = { [K in keyof typeof lightColors]: string };

export const darkColors: ColorTokens = {
  bg: palette.plum950,
  bgElevated: palette.plum900,
  surface: palette.plum900,
  surfaceAlt: palette.plum800,
  surfaceSunken: '#120B16',
  border: '#3A2943',
  borderStrong: palette.plum700,
  text: palette.cream100,
  textMuted: palette.plum200,
  textSubtle: palette.plum300,
  textInverse: palette.plum900,
  primary: palette.cream100,
  onPrimary: palette.plum900,
  focus: palette.lavender400,
  love: palette.rose300,
  success: palette.mint300,
  warning: palette.honey300,
  danger: '#FF8A7E',
  dangerSoft: '#3B1D1F',
  overlay: 'rgba(6, 3, 8, 0.6)',
  shadow: '#000000',
  usFrom: '#3E2E66',
  usTo: '#6B3A45',
  memoryPaper: '#2A2024',
  memoryInk: '#F6E9DA',
  studioBg: '#17151A',
  studioPanel: '#221F26',
  studioInk: '#F3EFEA',
  studioLine: '#3A353F',
  gamePop: palette.mint600,
  glass: 'rgba(40, 25, 50, 0.72)',
  glassBorder: 'rgba(255, 255, 255, 0.08)',
};

/** The signature gradient: lavender into berry, for the active tab and main buttons (white text on it). */
export const gradients = { love: ['#7B61D9', '#C2416F'] as const, loveDark: ['#8B71E0', '#C2416F'] as const };

// ───────────────────────────────── typography
export const fonts = {
  display: 'Fraunces_600SemiBold',
  displayItalic: 'Fraunces_400Regular_Italic',
  body: 'DMSans_400Regular',
  bodyMedium: 'DMSans_500Medium',
  bodyBold: 'DMSans_700Bold',
  arabic: 'IBMPlexSansArabic_400Regular',
  arabicMedium: 'IBMPlexSansArabic_500Medium',
  arabicBold: 'IBMPlexSansArabic_700Bold',
} as const;

/** Major Third scale on a 16px base. lineHeight on a 4px rhythm. */
export const type = {
  hero: { size: 39, line: 44, family: 'display' as const, tracking: -0.6 },
  title: { size: 31, line: 36, family: 'display' as const, tracking: -0.4 },
  headline: { size: 25, line: 30, family: 'display' as const, tracking: -0.2 },
  subhead: { size: 20, line: 26, family: 'bodyBold' as const, tracking: -0.1 },
  body: { size: 16, line: 24, family: 'body' as const, tracking: 0 },
  bodyStrong: { size: 16, line: 24, family: 'bodyMedium' as const, tracking: 0 },
  label: { size: 14, line: 20, family: 'bodyMedium' as const, tracking: 0.1 },
  caption: { size: 13, line: 18, family: 'body' as const, tracking: 0.1 },
  overline: { size: 12, line: 16, family: 'bodyBold' as const, tracking: 1.2 },
  quote: { size: 20, line: 28, family: 'displayItalic' as const, tracking: 0 },
};
export type TypeVariant = keyof typeof type;

// ───────────────────────────────── spacing, radii, elevation, motion
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;
export const radius = { xs: 8, sm: 12, md: 18, lg: 26, xl: 34, pill: 999 } as const;

export const elevation = {
  flat: { shadowOpacity: 0, elevation: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 } },
  soft: { shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  lifted: { shadowOpacity: 0.14, shadowRadius: 28, shadowOffset: { width: 0, height: 14 }, elevation: 8 },
  floating: { shadowOpacity: 0.2, shadowRadius: 40, shadowOffset: { width: 0, height: 20 }, elevation: 14 },
} as const;

export const motion = {
  quick: 140,
  base: 240,
  slow: 420,
  spring: { damping: 18, stiffness: 220, mass: 0.9 },
  gentle: { damping: 22, stiffness: 120, mass: 1 },
  bouncy: { damping: 11, stiffness: 180, mass: 0.8 },
} as const;

export const hitSlop = { top: 8, bottom: 8, left: 8, right: 8 };
export const minTouch = 44;
