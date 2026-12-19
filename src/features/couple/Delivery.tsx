import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { create } from 'zustand';
import { Avatar, haptic, Sticker, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { elevation, radius, space } from '@/design/tokens';
import { usePartner } from '@/features/session/store';
import { supabase } from '@/lib/supabase';
import type { NudgeKind } from '@/lib/types';

export const NUDGE_EMOJI: Record<NudgeKind, string> = { hug: '🤗', kiss: '💋', thinking: '💭', proud: '🌟', miss: '🥺', flower: '🌷', laugh: '😂' };

/** A nudge, or a letter that has just arrived (opened on tap). */
type Delivery = { id: string; kind: NudgeKind | 'letter' };
type DeliveryState = { queue: Delivery[]; push: (d: Delivery) => void; pop: () => void };
export const useDeliveries = create<DeliveryState>((set, get) => ({
  queue: [],
  push: (d) => {
    if (get().queue.some((q) => q.id === d.id)) return;
    set({ queue: [...get().queue, d] });
  },
  pop: () => set({ queue: get().queue.slice(1) }),
}));

/**
 * Secret Delivery: a nudge is an event, not a notification. An envelope
 * floats in, unseals itself and reveals the gesture with the partner's face.
 */
export function DeliveryOverlay() {
  const current = useDeliveries((s) => s.queue[0]);
  const pop = useDeliveries((s) => s.pop);
  if (!current) return null;
  return <DeliveryCard key={current.id} delivery={current} onDone={pop} />;
}

function DeliveryCard({ delivery, onDone }: { delivery: Delivery; onDone: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const partner = usePartner();
  const router = useRouter();
  const reduced = useReducedMotion();
  const y = useSharedValue(reduced ? 0 : 420);
  const flap = useSharedValue(0);
  const card = useSharedValue(reduced ? 1 : 0);
  const emoji = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    haptic('success');
    if (!reduced) {
      y.value = withSpring(0, { damping: 14, stiffness: 120 });
      flap.value = withDelay(650, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
      card.value = withDelay(950, withSpring(1, { damping: 12, stiffness: 140 }));
      emoji.value = withDelay(1150, withSequence(withSpring(1.35, { damping: 6 }), withSpring(1)));
    }
    if (delivery.kind !== 'letter') void supabase.from('nudges').update({ seen_at: new Date().toISOString() }).eq('id', delivery.id);
    const timer = setTimeout(onDone, 6000);
    return () => clearTimeout(timer);
  }, [delivery.id, onDone, reduced, y, flap, card, emoji]);

  const envelope = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }, { rotate: `${(1 - flap.value) * -4}deg` }] }));
  const flapStyle = useAnimatedStyle(() => ({ transform: [{ perspective: 600 }, { rotateX: `${flap.value * 180}deg` }], zIndex: flap.value > 0.5 ? 0 : 3 }));
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -card.value * 90 }], opacity: Math.min(1, card.value * 1.4) }));
  const emojiStyle = useAnimatedStyle(() => ({ transform: [{ scale: emoji.value }] }));
  const label =
    delivery.kind === 'letter' ? t('letters.arrived', { name: partner?.display_name ?? '' }) : t('nudges.received', { name: partner?.display_name ?? '', what: t(`nudges.kind.${delivery.kind}`) });

  return (
    <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(250)} style={[StyleSheet.absoluteFill, { zIndex: 50 }]}>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' }]}
        onPress={() => {
          onDone();
          if (delivery.kind === 'letter') router.push(`/letters/${delivery.id}`);
        }}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Animated.View style={[{ width: 260, height: 180 }, envelope]}>
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 18,
                right: 18,
                top: 10,
                height: 190,
                borderRadius: radius.lg,
                backgroundColor: colors.memoryPaper,
                alignItems: 'center',
                padding: space[4],
                gap: space[2],
                zIndex: 2,
              },
              elevation.lifted,
              cardStyle,
            ]}
          >
            <Avatar spec={partner?.avatar} accent={partner?.accent} size={56} seed={3} />
            <Animated.View style={emojiStyle}>
              <Sticker emoji={delivery.kind === 'letter' ? '💌' : NUDGE_EMOJI[delivery.kind]} size={64} />
            </Animated.View>
            <Text variant="bodyStrong" align="center" color={colors.memoryInk}>
              {label}
            </Text>
          </Animated.View>
          <View style={{ position: 'absolute', bottom: 0, width: 260, height: 150, zIndex: 4 }}>
            <Svg width={260} height={150} viewBox="0 0 260 150">
              <Path d="M0 20 L130 92 L260 20 L260 150 L0 150 Z" fill="#E5718F" />
              <Path d="M0 150 L118 82 Q130 76 142 82 L260 150 Z" fill="#F08AA4" />
            </Svg>
          </View>
          <Animated.View style={[{ position: 'absolute', bottom: 70, width: 260, height: 80, transformOrigin: 'top' }, flapStyle]}>
            <Svg width={260} height={80} viewBox="0 0 260 80">
              <Path d="M0 0 L260 0 L142 72 Q130 80 118 72 Z" fill="#D45A7A" />
              <Path d="M130 38c-3.5-4.5-10-3.2-10 1.9 0 4.4 10 10 10 10s10-5.6 10-10c0-5.1-6.5-6.4-10-1.9z" fill="#FFF6EC" />
            </Svg>
          </Animated.View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
