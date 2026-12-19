import { Image } from 'expo-image';
import { useEffect } from 'react';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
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

/** A sticker that bobs gently, for empty states and headers; still with reduced motion. */
export function FloatingSticker({ emoji, size = 96, label, delay = 0 }: { emoji: string; size?: number; label?: string; delay?: number }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    const id = setTimeout(() => {
      y.value = withRepeat(withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }), -1, true);
    }, delay);
    return () => clearTimeout(id);
  }, [reduced, delay, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -y.value * size * 0.06 }, { rotate: `${(y.value - 0.5) * 6}deg` }] }));
  return (
    <Animated.View style={style}>
      <Sticker emoji={emoji} size={size} label={label} />
    </Animated.View>
  );
}
