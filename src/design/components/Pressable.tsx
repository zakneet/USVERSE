import * as Haptics from 'expo-haptics';
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { motion } from '../tokens';

const APressable = Animated.createAnimatedComponent(Pressable);

export type TapProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  haptic?: 'light' | 'medium' | 'select' | 'none';
  pressScale?: number;
  /** Fade the control while disabled (default). Turn off for tiles that must stay readable, such as a game board. */
  dimWhenDisabled?: boolean;
};

export function haptic(kind: 'light' | 'medium' | 'select' | 'success' | 'warning' = 'light') {
  if (Platform.OS === 'web') return;
  if (kind === 'select') void Haptics.selectionAsync();
  else if (kind === 'success') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  else if (kind === 'warning') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  else void Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
}

/** Pressable with a tactile spring and optional haptic tick. */
export function Tap({ style, haptic: h = 'light', pressScale = 0.96, onPressIn, onPressOut, onPress, disabled, dimWhenDisabled = true, ...rest }: TapProps) {
  const reduced = useReducedMotion();
  const s = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <APressable
      accessibilityRole="button"
      disabled={disabled}
      {...rest}
      onPressIn={(e) => {
        if (!reduced) s.value = withSpring(pressScale, motion.spring);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.value = withSpring(1, motion.spring);
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (h !== 'none') haptic(h);
        onPress?.(e);
      }}
      style={[style, animated, disabled && dimWhenDisabled ? { opacity: 0.45 } : null]}
    />
  );
}
