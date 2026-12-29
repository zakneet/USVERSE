import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/design/components';
import { space } from '@/design/tokens';
import type { CoupleEvent } from '@/lib/types';
import { evening, special, type Special, toMidnight } from '../special';
import type { World } from '../world';
import { CREAM, GOLD, Plate, SHADE } from './glass';
import { clock } from './play';

/** Special evenings: a greeting, fireworks that go on by themselves, and the last hour of the year counted down. */
export function Festive({ world, since, events }: { world: World; since: string | null; events: CoupleEvent[] }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [now, setNow] = useState(() => world.date());
  const [greeting, setGreeting] = useState<Special | null>(null);
  const today = special(now, since, events);
  const id = today?.id;
  const was = useRef<Special['id'] | undefined>(undefined);
  const dark = evening(now);

  useEffect(() => {
    const timer = setInterval(() => setNow(world.date()), 250);
    return () => clearInterval(timer);
  }, [world]);

  const latest = useRef(today);
  latest.current = today;
  useEffect(() => {
    const f = world.island?.fireworks;
    const day = latest.current;
    if (!day || !f) return;
    const midnight = was.current === 'eve' && id === 'newyear';
    was.current = id;
    f.hearts = day.hearts;
    setGreeting(day);
    if (midnight) {
      f.show('finale');
      world.sound.play('youyou', { gain: 0.4 });
      world.sound.play('applause', { gain: 0.4, delay: 0.4 });
      navigator.vibrate?.([60, 60, 60, 60, 260]);
    } else f.show(dark ? 'evening' : 'none');
    const gone = setTimeout(() => setGreeting(null), midnight ? 14_000 : 6500);
    return () => clearTimeout(gone);
  }, [world, id, dark]);

  const left = toMidnight(now);
  const big = left !== null && left <= 10.5 ? Math.max(1, Math.round(left)) : null;
  useEffect(() => {
    if (big) world.sound.play('tick', { gain: 0.8 });
  }, [world, big]);
  const wide = width > height;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center' }}>
      {left !== null && !big ? (
        <View style={{ position: 'absolute', top: insets.top + (wide ? 58 : 64) }}>
          <Plate tone="gold" testID="midnight">
            <Text variant="bodyStrong" color={GOLD} style={{ fontVariant: ['tabular-nums'] }}>
              {t('world.special.midnight', { time: clock(left) })}
            </Text>
          </Plate>
        </View>
      ) : null}
      {big ? (
        <Animated.View key={big} entering={ZoomIn.duration(220)} exiting={FadeOut.duration(110)} style={{ position: 'absolute', top: height * (wide ? 0.18 : 0.26) }}>
          <Text variant="hero" color={GOLD} align="center" style={{ ...SHADE, fontSize: wide ? 130 : 170, lineHeight: wide ? 150 : 196 }}>
            {big}
          </Text>
        </Animated.View>
      ) : null}
      {greeting && !big ? (
        <Animated.View
          entering={FadeIn.duration(900)}
          exiting={FadeOut.duration(900)}
          accessibilityLiveRegion="polite"
          testID="greeting"
          style={{ position: 'absolute', top: wide ? height * 0.3 : Math.max(height * 0.22, insets.top + 226), paddingHorizontal: space[5], alignItems: 'center', gap: 4 }}
        >
          <Text variant="hero" color={GOLD} align="center" style={SHADE}>
            {greeting.id === 'event' ? greeting.title : greeting.id === 'anniversary' ? t('world.special.anniversary', { count: greeting.n }) : t(`world.special.${greeting.id}`, { n: greeting.n })}
          </Text>
          <Text variant="bodyStrong" color={CREAM} align="center" style={SHADE}>
            {t(`world.special.${greeting.id}Sub`)}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}
