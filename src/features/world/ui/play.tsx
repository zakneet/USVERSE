import { ChevronLeft, Maximize, Minimize, RotateCwSquare, Star } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { canFill, fill, isTouch, useFull } from '@/lib/fullscreen';
import type { World } from '../world';
import { CREAM, GOLD, Plate, Round, SHADE, useHud } from './glass';

/** Lies the phone down and fills it, or says how. Only where there is something to gain. */
export function TurnButton({ size = 44 }: { size?: number }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const full = useFull();
  const tall = height > width;
  if (!isTouch() || (!canFill() && !tall)) return null;
  const go = () => {
    if (full) return void fill(false);
    if (canFill()) return void fill(true, tall);
    toast({ title: t('world.turn.how') });
  };
  return <Round icon={full ? Minimize : tall ? RotateCwSquare : Maximize} label={t(full ? 'world.turn.leave' : tall ? 'world.turn.lie' : 'world.turn.fill')} onPress={go} size={size} testID="turn" />;
}

/** Leaving a game takes two touches: for two, it ends for both. */
export function Leave({ world }: { world: World }) {
  const { t } = useTranslation();
  const { rtl } = useTheme();
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!ask) return;
    const id = setTimeout(() => setAsk(false), 5000);
    return () => clearTimeout(id);
  }, [ask]);
  return (
    <View style={{ gap: space[2], alignItems: 'flex-start' }}>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Round icon={ChevronLeft} mirror={rtl} label={t('world.stop')} onPress={() => setAsk(!ask)} size={44} testID="game-leave" />
        <TurnButton />
      </View>
      {ask ? (
        <Animated.View entering={ZoomIn.duration(140)} style={{ position: 'absolute', top: 52, start: 0, zIndex: 5 }}>
          <Plate style={{ gap: space[2], width: 190, borderRadius: 20, padding: space[3], backgroundColor: 'rgba(28,16,26,0.9)' }}>
            <Text variant="bodyStrong" color={CREAM}>
              {t('world.stop')}
            </Text>
            <Button size="sm" label={t('world.island')} onPress={() => world.match.leave()} testID="game-stop" />
            <Button size="sm" variant="secondary" label={t('world.goOn')} onPress={() => setAsk(false)} />
          </Plate>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Three, two, one, or who we are waiting for. */
export function Count({ world, n, name }: { world: World; n: number; name: string }) {
  const { t } = useTranslation();
  const waiting = useHud(world, (h) => h.waiting);
  if (n <= 0) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'center' }}>
      {n > 3 ? (
        <Animated.View entering={FadeIn.delay(300)} exiting={FadeOut}>
          <Plate>
            <Text variant="bodyStrong" color={CREAM}>
              {waiting ? t('world.waitFor', { name }) : t('world.getReady')}
            </Text>
          </Plate>
        </Animated.View>
      ) : (
        <Animated.View key={n} entering={ZoomIn.duration(220)} exiting={FadeOut.duration(160)}>
          <Text variant="hero" color={GOLD} style={{ ...SHADE, fontSize: 120, lineHeight: 140 }}>
            {n}
          </Text>
        </Animated.View>
      )}
    </View>
  );
}

export type Deed = { label: string; onPress: () => void; variant?: 'primary' | 'secondary'; testID?: string };
/** How it went, and what next. */
export function Result({
  title,
  stars,
  lines = [],
  deeds,
  aside,
  extra,
  children,
}: {
  title: string;
  /** Leaves room for what is to be seen behind it: above on an upright screen, on the left on a wide one. */
  aside?: boolean;
  stars?: number;
  lines?: { label: string; value: string; gold?: boolean }[];
  deeds: Deed[];
  /** Under the lines. */
  extra?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const flat = height < 480;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        start: 0,
        end: 0,
        alignItems: 'center',
        justifyContent: aside && height > width ? 'flex-end' : 'center',
        paddingTop: insets.top,
        paddingBottom: insets.bottom + (aside && height > width ? space[5] : 0),
        paddingLeft: aside && width > height ? width * 0.42 : 0, // rtl: physical (the camera leaves the left side free)
      }}
    >
      <Animated.View entering={FadeInDown.duration(320)}>
        <Plate
          tone="gold"
          testID="game-result"
          style={{
            width: Math.min((aside && width > height ? width * 0.56 : width) - 32, flat ? 520 : 340),
            paddingHorizontal: flat ? space[4] : space[5],
            paddingVertical: flat ? space[3] : space[5],
            gap: flat ? space[2] : space[3],
            borderRadius: 28,
            backgroundColor: 'rgba(34,18,30,0.93)',
          }}
        >
          {stars === undefined ? null : (
            <View accessibilityLabel={t('world.stars', { count: stars })} style={{ flexDirection: 'row', justifyContent: 'center', gap: space[2] }}>
              {[0, 1, 2].map((i) => (
                <Animated.View
                  key={i}
                  entering={
                    i < stars
                      ? ZoomIn.delay(250 + i * 430)
                          .springify()
                          .damping(9)
                      : undefined
                  }
                >
                  <Star size={flat ? 38 : 52} color={i < stars ? '#FFB93C' : 'rgba(255,243,224,0.28)'} fill={i < stars ? '#FFCB74' : 'transparent'} strokeWidth={1.6} />
                </Animated.View>
              ))}
            </View>
          )}
          <Text variant="title" color={CREAM} align="center">
            {title}
          </Text>
          {children}
          {lines.length ? (
            <View style={{ gap: 4 }}>
              {lines.map((x) => (
                <View key={x.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[3] }}>
                  <Text variant="body" color="rgba(255,243,224,0.78)">
                    {x.label}
                  </Text>
                  <Text variant="bodyStrong" color={x.gold ? GOLD : CREAM}>
                    {x.value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          {extra}
          <View style={{ flexDirection: flat ? 'row' : 'column', gap: space[2], marginTop: space[1] }}>
            {deeds.map((d) => (
              <View key={d.label} style={{ flex: flat ? 1 : undefined }}>
                <Button size="sm" variant={d.variant ?? 'secondary'} label={d.label} onPress={d.onPress} testID={d.testID} />
              </View>
            ))}
          </View>
        </Plate>
      </Animated.View>
    </View>
  );
}

/** Whole seconds as a clock. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
