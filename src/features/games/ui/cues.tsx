import { Heart } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { haptic } from '@/design/components';
import { palette } from '@/design/tokens';
import { playCue } from '../sound';
import type { GameApi } from '../useGame';

const COLORS = [palette.rose500, palette.berry500, palette.peach500, palette.lavender400, palette.rose300];

/**
 * Sounds, haptics and hearts for what the partner does: a soft pop when they play,
 * a sparkle when sealed answers open, a little melody when the game ends.
 * Returns a number that grows each time hearts should burst.
 */
export function useGameCues(api: GameApi) {
  const [burst, setBurst] = useState(0);
  const prev = useRef<{ id: string; partner: number; visible: Set<string>; status: string } | null>(null);
  const s = api.session;
  const partnerId = api.partner?.id;
  const visibleKeys = api.moves.filter((m) => m.player === partnerId).map((m) => `${m.round}:${m.slot}:${m.seq}`);
  const pending = api.answered.filter((a) => a.player === partnerId).length;
  const signature = `${visibleKeys.length}:${pending}:${s?.status}`;

  useEffect(() => {
    if (!s || !partnerId) return;
    const now = { id: s.id, partner: visibleKeys.length + pending, visible: new Set(visibleKeys), status: s.status };
    const before = prev.current;
    prev.current = now;
    if (!before || before.id !== s.id) return;
    if (before.status === 'active' && s.status === 'finished') {
      playCue('win');
      haptic('success');
      setBurst((b) => b + 1);
      return;
    }
    const fresh = api.moves.filter((m) => m.player === partnerId && !before.visible.has(`${m.round}:${m.slot}:${m.seq}`));
    const revealed = fresh.some((m) => api.moves.some((x) => x.player !== partnerId && x.round === m.round && x.slot === m.slot));
    if (revealed) {
      playCue('reveal');
      haptic('medium');
      setBurst((b) => b + 1);
    } else if (now.partner > before.partner) {
      playCue('pop');
      haptic('light');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, s?.id]);

  return burst;
}

/** A small burst of floating hearts; nothing moves with reduced motion. */
export function HeartBurst({ trigger }: { trigger: number }) {
  const reduced = useReducedMotion();
  if (!trigger || reduced) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }} key={trigger}>
      {Array.from({ length: 14 }, (_, i) => (
        <FloatingHeart key={i} i={i} />
      ))}
    </View>
  );
}

function FloatingHeart({ i }: { i: number }) {
  const p = useSharedValue(0);
  // spread is deterministic so both renders agree; it only needs to look scattered
  const x = ((i * 53) % 100) / 100 - 0.5;
  const size = 16 + ((i * 7) % 18);
  const drift = (((i * 31) % 40) - 20) * 1.5;
  useEffect(() => {
    p.value = withDelay((i % 7) * 70, withTiming(1, { duration: 1500 + ((i * 97) % 700), easing: Easing.out(Easing.cubic) }));
  }, [i, p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.7 ? Math.min(1, p.value * 5) : (1 - p.value) / 0.3,
    transform: [{ translateY: -p.value * 520 }, { translateX: x * 300 + drift * p.value }, { scale: 0.6 + p.value * 0.6 }, { rotate: `${drift * p.value}deg` }],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', bottom: 40 }, style]}>
      <Heart size={size} color={COLORS[i % COLORS.length]} fill={COLORS[i % COLORS.length]} strokeWidth={1.5} />
    </Animated.View>
  );
}
