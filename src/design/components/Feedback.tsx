import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutUp, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse } from 'react-native-svg';
import { create } from 'zustand';
import { useTheme } from '../theme';
import { elevation, radius, space } from '../tokens';
import { Button } from './Button';
import { FloatingSticker } from './Sticker';
import { Text } from './Text';

/** The USVERSE loader: two little planets orbiting each other. */
export function OrbitLoader({ size = 56, label }: { size?: number; label?: string }) {
  const { colors, accent } = useTheme();
  const reduced = useReducedMotion();
  const r = useSharedValue(0);
  useEffect(() => {
    if (!reduced) r.value = withRepeat(withTiming(360, { duration: 1800, easing: Easing.linear }), -1);
  }, [r, reduced]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value}deg` }] }));
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ alignItems: 'center', gap: space[3] }}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} viewBox="0 0 60 60" style={{ position: 'absolute' }}>
          <Ellipse cx={30} cy={30} rx={24} ry={24} stroke={colors.border} strokeWidth={1.5} fill="none" strokeDasharray="3 5" />
        </Svg>
        <Animated.View style={[{ position: 'absolute', width: size, height: size }, spin]}>
          <Svg width={size} height={size} viewBox="0 0 60 60">
            <Circle cx={30} cy={6} r={6} fill={accent.base} />
            <Circle cx={30} cy={54} r={6} fill={colors.love} />
          </Svg>
        </Animated.View>
      </View>
      {label ? (
        <Text variant="label" tone="muted" align="center">
          {label}
        </Text>
      ) : null}
    </View>
  );
}

/** Illustrated empty state — never a blank screen. */
const ART_STICKER = { stars: '✨', map: '🗺️', house: '🏡', film: '🎁' } as const;

export function EmptyState({
  title,
  body,
  action,
  onAction,
  art = 'stars',
  sticker,
}: {
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
  art?: keyof typeof ART_STICKER;
  /** Any emoji with a 3D sticker; wins over `art`. */
  sticker?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space[8], paddingHorizontal: space[6], gap: space[3] }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={{ alignItems: 'center' }}>
        <FloatingSticker emoji={sticker ?? ART_STICKER[art]} size={112} />
        <View style={{ width: 84, height: 12, borderRadius: 6, backgroundColor: colors.shadow, opacity: 0.08, marginTop: space[1] }} />
      </View>
      <Text variant="headline" align="center">
        {title}
      </Text>
      {body ? (
        <Text tone="muted" align="center" style={{ maxWidth: 340 }}>
          {body}
        </Text>
      ) : null}
      {action ? <Button label={action} onPress={onAction} style={{ marginTop: space[2] }} /> : null}
    </View>
  );
}

export function ErrorState({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry?: () => void }) {
  return (
    <View style={{ alignItems: 'center', padding: space[6], gap: space[3] }} accessibilityLiveRegion="polite">
      <Text tone="danger" align="center">
        {message}
      </Text>
      {onRetry ? <Button label={retryLabel} variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

// ───────────────────────────────── toasts
type Toast = { id: number; title: string; body?: string; tone?: 'default' | 'love' | 'warning' | 'danger'; icon?: ReactNode };
type ToastState = { toasts: Toast[]; show: (t: Omit<Toast, 'id'>) => void; dismiss: (id: number) => void };
let seq = 0;
export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  show: (t) => {
    const id = ++seq;
    set({ toasts: [...get().toasts.slice(-2), { ...t, id }] });
    setTimeout(() => get().dismiss(id), 4200);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
}));
export const toast = (t: Omit<Toast, 'id'>) => useToasts.getState().show(t);

export function ToastHost() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toasts = useToasts((s) => s.toasts);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[2], left: space[4], right: space[4], gap: space[2], alignItems: 'center' }}>
      {toasts.map((t) => (
        <Animated.View
          key={t.id}
          entering={FadeInDown.springify().damping(16)}
          exiting={FadeOutUp.duration(200)}
          accessibilityLiveRegion="polite"
          style={[
            {
              flexDirection: 'row',
              alignItems: 'center',
              gap: space[3],
              maxWidth: 520,
              width: '100%',
              paddingVertical: space[3],
              paddingHorizontal: space[4],
              borderRadius: radius.lg,
              backgroundColor: t.tone === 'love' ? colors.love : t.tone === 'danger' ? colors.danger : colors.primary,
              shadowColor: colors.shadow,
            },
            elevation.lifted,
          ]}
        >
          {t.icon}
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" color={t.tone === 'love' || t.tone === 'danger' ? '#FFFFFF' : colors.onPrimary}>
              {t.title}
            </Text>
            {t.body ? (
              <Text variant="caption" color={t.tone === 'love' || t.tone === 'danger' ? '#FFFFFFDD' : colors.onPrimary} style={{ opacity: 0.85 }}>
                {t.body}
              </Text>
            ) : null}
          </View>
        </Animated.View>
      ))}
    </View>
  );
}
