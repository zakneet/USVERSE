import { View } from 'react-native';
import { useTheme } from '@/design/theme';
import { accents, radius } from '@/design/tokens';
import type { FutureCategory } from './model';

export const CATEGORY_TINT: Record<FutureCategory, (typeof accents)[keyof typeof accents]> = {
  travel: accents.sky,
  home: accents.peach,
  adventure: accents.honey,
  growth: accents.mint,
  creative: accents.lavender,
  celebration: accents.rose,
  other: accents.berry,
};

/** A thin progress bar; decorative, the caller gives the numbers in text. */
export function ProgressBar({ ratio, color }: { ratio: number; color: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceSunken, overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`, height: '100%', backgroundColor: color, borderRadius: radius.pill }} />
    </View>
  );
}
