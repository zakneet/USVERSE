import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutUp, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { create } from 'zustand';
import { useTheme } from '../theme';
import { elevation, radius, space } from '../tokens';
import { Button } from './Button';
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
export function EmptyState({ title, body, action, onAction, art = 'stars' }: { title: string; body?: string; action?: string; onAction?: () => void; art?: 'stars' | 'map' | 'house' | 'film' }) {
  const { colors, accent } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space[8], paddingHorizontal: space[6], gap: space[3] }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Svg width={140} height={110} viewBox="0 0 140 110">
          <Ellipse cx={70} cy={98} rx={46} ry={7} fill={colors.surfaceSunken} />
          {art === 'map' ? (
            <>
              <Path d="M22 30l30-10 36 10 30-10v62l-30 10-36-10-30 10z" fill={colors.surface} stroke={colors.borderStrong} strokeWidth={2} />
              <Path d="M52 20v62M88 30v62" stroke={colors.border} strokeWidth={2} />
              <Path d="M70 36c-8 0-13 6-13 12 0 9 13 20 13 20s13-11 13-20c0-6-5-12-13-12z" fill={colors.love} />
              <Circle cx={70} cy={48} r={4.5} fill="#FFFFFF" />
              <Path d="M30 70c10-6 18 4 28-2" stroke={accent.base} strokeWidth={2.5} strokeDasharray="4 5" fill="none" />
            </>
          ) : art === 'house' ? (
            <>
              <Path d="M30 52L70 22l40 30v40H30z" fill={colors.surface} stroke={colors.borderStrong} strokeWidth={2} />
              <Path d="M22 56L70 18l48 38" stroke={accent.base} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path d="M60 92V68h20v24" fill={accent.soft} stroke={colors.borderStrong} strokeWidth={2} />
              <Path d="M70 48c-3-4-9-3-9 2 0 4 9 9 9 9s9-5 9-9c0-5-6-6-9-2z" fill={colors.love} />
            </>
          ) : art === 'film' ? (
            <>
              <Path d="M28 28h84v58H28z" fill={colors.memoryPaper} stroke={colors.borderStrong} strokeWidth={2} transform="rotate(-6 70 57)" />
              <Path d="M36 34h68v40H36z" fill={accent.soft} transform="rotate(-6 70 57)" />
              <Circle cx={56} cy={48} r={6} fill="#FFD98A" />
              <Path d="M40 72l18-16 14 10 10-6 20 14z" fill={accent.mid} transform="rotate(-6 70 57)" />
            </>
          ) : (
            <>
              <Circle cx={70} cy={54} r={26} fill={accent.soft} />
              <Ellipse cx={70} cy={54} rx={44} ry={12} stroke={accent.base} strokeWidth={2.5} fill="none" transform="rotate(-14 70 54)" />
              <Path d="M112 18l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill={colors.love} />
              <Path d="M24 26l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill={accent.base} />
            </>
          )}
        </Svg>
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
