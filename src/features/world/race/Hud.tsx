import { RefreshCw } from 'lucide-react-native';
import { type ComponentRef, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sticker, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { Corner, CornerRow } from '../ui/corner';
import { CREAM, GOLD, Plate, Round, SHADE, useHud } from '../ui/glass';
import type { GameHudProps } from '../ui/GameHud';
import { StickView, useFrames } from '../ui/live';
import { Count, Leave, Result } from '../ui/play';
import { StakeCard } from '../ui/stake';
import { CHARGE } from './fly';
import type { RaceHud } from './level';
import { EMOJI, LAPS } from './race';
import { afterThis, flown } from './setup';

/** The colours of the planes. */
const PAINT = { rose: '#E5395F', teal: '#1FA6A0', mustard: '#E9A52B' } as const;

/** The clock runs by itself, outside React. */
function Clock({ world, start, stop }: { world: GameHudProps['world']; start: number | null; stop: number | null }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  useFrames(() => {
    const el = (box.current as unknown as { firstElementChild: { textContent: string } | null } | null)?.firstElementChild;
    if (!el) return;
    const said = flown(stop ?? (start === null ? 0 : Math.max(0, world.link.now() - start)));
    if (el.textContent !== said) el.textContent = said;
  });
  return (
    <View ref={box}>
      <Text variant="subhead" color={CREAM} style={{ fontVariant: ['tabular-nums'], minWidth: 66, textAlign: 'center' }}>
        {flown(0)}
      </Text>
    </View>
  );
}

/** Where both of us are on the way home. */
function Way({ g, width }: { g: RaceHud; width: number }) {
  const dot = (at: number, color: string, big: boolean) => (
    <View
      style={{
        position: 'absolute',
        start: at * (width - 18),
        top: big ? -1 : 1,
        width: big ? 18 : 14,
        height: big ? 18 : 14,
        borderRadius: 9,
        backgroundColor: color,
        borderWidth: 2,
        borderColor: CREAM,
      }}
    />
  );
  return (
    <View importantForAccessibility="no-hide-descendants" aria-hidden style={{ width, height: 16, justifyContent: 'center' }}>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {Array.from({ length: LAPS }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: g.mine * LAPS >= i + 1 ? GOLD : 'rgba(255,243,224,0.42)' }} />
        ))}
      </View>
      {g.theirs === null ? null : dot(g.theirs, g.rival === 'mochi' ? PAINT.mustard : g.rose ? PAINT.teal : PAINT.rose, false)}
      {dot(g.mine, g.rose ? PAINT.rose : PAINT.teal, true)}
    </View>
  );
}

export function RaceView({ world, name: partner }: GameHudProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const g = useHud(world, (h) => h.game) as RaceHud | null;
  const by = useHud(world, (h) => h.by);
  const session = useHud(world, (h) => h.session);
  const tall = height > width;
  const keys = by === 'keys';
  const touch = by === 'touch';
  if (!g) return <Count world={world} n={4} name={partner} />;
  const name = g.rival === 'mochi' ? t('world.race.mochi') : partner;
  const { done } = g;
  const full = Math.floor(g.hearts / CHARGE);
  const next = afterThis(g.pick);
  const said = g.flash ? t(`world.race.flash.${g.flash.kind}`, { name, count: g.flash.n ?? 0 }) : null;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <StickView world={world} />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[2], start: space[3], end: space[3], gap: space[2] }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space[2], zIndex: 3 }}>
          <Leave world={world} />
          {done ? null : (
            <Plate style={{ alignItems: 'center', gap: 5, paddingVertical: 5, borderRadius: 20 }} testID="race-state">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                {g.place ? (
                  <Animated.View key={g.place} entering={ZoomIn.springify().damping(11)} accessible accessibilityLabel={t(`world.race.place.${g.place}`, { name })}>
                    <Sticker emoji={g.place === 1 ? '🥇' : '🥈'} size={28} />
                  </Animated.View>
                ) : null}
                <Clock world={world} start={g.start} stop={g.count > 0 ? 0 : g.time} />
                <Text variant="bodyStrong" color={GOLD} accessibilityLabel={t('world.race.lap', { n: g.lap, all: LAPS })} style={{ fontVariant: ['tabular-nums'] }}>
                  🏁 {g.lap}/{LAPS}
                </Text>
              </View>
              <Way g={g} width={Math.min(230, width - 130)} />
            </Plate>
          )}
          <View style={{ width: 44 }} />
        </View>
        {g.chased && !done ? (
          <Animated.View entering={ZoomIn.springify().damping(12)} exiting={FadeOut} pointerEvents="none" style={{ alignItems: 'center' }}>
            <Plate tone="rose" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(150,36,60,0.88)' }}>
              <Sticker emoji="💋" size={24} />
              <Text variant="bodyStrong" color={CREAM}>
                {t('world.race.chased')}
              </Text>
            </Plate>
          </Animated.View>
        ) : null}
        {said && !done ? (
          <Animated.View key={g.flash!.id} entering={ZoomIn.springify().damping(12)} exiting={FadeOut.duration(260)} pointerEvents="none" style={{ alignItems: 'center' }}>
            <Text variant="title" color={GOLD} align="center" style={SHADE}>
              {said}
            </Text>
          </Animated.View>
        ) : null}
      </View>

      {g.hint && !done ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', bottom: insets.bottom + (tall ? 172 : 18), start: tall ? space[4] : keys ? 200 : 254, end: tall ? space[4] : keys ? 200 : 254, alignItems: 'center' }}
        >
          <Animated.View key={g.hint} entering={FadeInDown.duration(200)}>
            <Plate>
              <Text variant="body" color={CREAM} align="center">
                {t(`world.race.hint.${g.hint}${(g.hint === 'steer' || g.hint === 'roll') && keys ? 'Keys' : ''}`)}
              </Text>
            </Plate>
          </Animated.View>
        </View>
      ) : null}

      {done || g.time !== null ? null : (
        <Corner world={world}>
          <CornerRow world={world}>
            {touch ? <Round icon={RefreshCw} size={50} label={t('world.race.roll')} onHold={(d) => world.input.hold('work', d)} testID="race-roll" /> : null}
            <View style={{ opacity: g.item ? 1 : 0.5 }}>
              <Animated.View key={g.item ?? 'none'} entering={ZoomIn.springify().damping(11)}>
                <Round
                  emoji={g.item ? EMOJI[g.item] : '🎁'}
                  size={66}
                  tone={g.item ? 'rose' : undefined}
                  label={t(`world.race.item.${g.item ?? 'none'}`)}
                  onHold={(d) => world.input.hold('use', d)}
                  hint={keys ? 'E' : undefined}
                  testID="race-item"
                />
              </Animated.View>
            </View>
            <View style={{ alignItems: 'center', gap: 7 }}>
              <View accessible accessibilityLabel={t('world.race.hearts', { count: g.hearts })} style={{ flexDirection: 'row', gap: 4 }}>
                {[0, 1, 2].map((i) => (
                  <View key={i} style={{ width: 26, height: 9, borderRadius: 5, overflow: 'hidden', backgroundColor: 'rgba(28,16,26,0.55)', borderWidth: 1, borderColor: 'rgba(255,214,160,0.5)' }}>
                    <View style={{ width: `${Math.max(0, Math.min(1, g.hearts / CHARGE - i)) * 100}%`, height: 9, backgroundColor: full > i ? '#FF5C82' : '#F2A0B4' }} />
                  </View>
                ))}
              </View>
              <View style={{ opacity: full ? 1 : 0.6 }}>
                <Round
                  emoji="🚀"
                  size={84}
                  tone={full ? 'gold' : undefined}
                  label={t('world.race.turbo')}
                  onHold={(d) => world.input.hold('jump', d)}
                  hint={keys ? '␣' : undefined}
                  testID="race-turbo"
                />
              </View>
            </View>
          </CornerRow>
        </Corner>
      )}

      <Count world={world} n={g.count} name={partner} />
      {done ? (
        <Result
          aside
          title={done.place === 1 ? t('world.race.won') : done.place === 2 ? t('world.race.lost', { name }) : t('world.race.flown')}
          stars={done.stars}
          lines={[
            { label: t('world.race.mine'), value: flown(done.time), gold: true },
            ...(done.place ? [{ label: name, value: done.theirs === null ? t('world.race.stillFlying') : flown(done.theirs) }] : []),
            { label: done.record ? t('world.record') : t('world.best'), value: flown(done.best), gold: done.record },
          ]}
          extra={done.place && g.rival === 'you' ? <StakeCard world={world} won={done.place === 1} name={partner} /> : null}
          deeds={[
            ...(next && done.stars > 1 ? [{ label: t('world.race.next'), variant: 'primary' as const, onPress: () => world.match.again(undefined, { ...next }), testID: 'race-next' }] : []),
            {
              label: t('world.again'),
              variant: next && done.stars > 1 ? ('secondary' as const) : ('primary' as const),
              onPress: () => world.match.again(g.pick.course === 'daily' ? session?.seed : undefined),
              testID: 'race-again',
            },
            { label: t('world.island'), onPress: () => world.match.leave(), testID: 'race-home' },
          ]}
        />
      ) : null}
    </View>
  );
}
