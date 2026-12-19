import { Image } from 'expo-image';
import { Text, type StyleProp, type ViewStyle } from 'react-native';
import { STICKER_FILES, STICKER_OF } from '../stickers';

export const stickerFor = (emoji: string | null | undefined) => (emoji ? STICKER_FILES[STICKER_OF[emoji.replace(/\uFE0F/g, '')] ?? ''] : undefined);

/**
 * A cute 3D sticker (rendered in Blender) for an emoji, or the emoji itself when
 * there is no sticker for it (people can pick any emoji for a tracker).
 * Decorative unless a label is given.
 */
export function Sticker({ emoji, size = 32, label, style }: { emoji: string | null | undefined; size?: number; label?: string; style?: StyleProp<ViewStyle> }) {
  const src = stickerFor(emoji);
  const a11y = label ? { accessible: true, accessibilityLabel: label, accessibilityRole: 'image' as const } : { accessible: false, importantForAccessibility: 'no-hide-descendants' as const };
  if (src) return <Image source={src} style={[{ width: size, height: size }, style as object]} contentFit="contain" transition={0} {...a11y} />;
  return (
    <Text style={[{ fontSize: size * 0.8, lineHeight: size, width: size, textAlign: 'center' }, style as object]} {...a11y}>
      {emoji}
    </Text>
  );
}
