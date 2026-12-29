import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, FadeOutUp, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowUp } from 'lucide-react-native';
import { Sticker, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { formatNumber } from '@/i18n/format';
import { Corner, CornerRow } from '../ui/corner';
import { CREAM, GOLD, Plate, Round, SHADE, useHud } from '../ui/glass';
import type { GameHudProps } from '../ui/GameHud';
import { NameTag, StickView } from '../ui/live';
import { clock, Count, Leave, Result } from '../ui/play';
import type { StarsHud } from './level';
import { COLORS } from './shapes';

const FACE = { star: '⭐', gold: '🌟', heart: '💗', comet: '☄️' } as const;

export function StarsView({ world, name }: GameHudProps) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const g = useHud(world, (h) => h.game) as StarsHud | null;
  const by = useHud(world, (h) => h.by);
  if (!g) return <Count world={world} n={4} name={name} />;
  const n = (v: number) => formatNumber(v, i18n.language);
  const { over } = g;
  const tall = height > width;
  const playing = g.count === 0 && !over && g.left > 0;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      {over ? null : (
        <>
          <NameTag world={world} name={name} />
          <StickView world={world} />
        </>
      )}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[2], start: space[3], end: space[3], gap: space[2] }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space[2], zIndex: 3 }}>
          <Leave world={world} />
          {over ? null : (
            <Plate testID="stars-state" style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 6, borderRadius: 20 }}>
              <Text variant="subhead" color={g.left <= 10 ? '#FF9BB0' : CREAM} style={{ fontVariant: ['tabular-nums'] }} accessibilityLabel={t('world.starfall.left', { count: g.left })}>
                {clock(g.left)}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Sticker emoji="⭐" size={22} />
                <Text variant="subhead" color={GOLD} style={{ fontVariant: ['tabular-nums'] }} testID="stars-score">
                  {n(g.score)}
                </Text>
              </View>
              {g.times > 1 ? (
                <Animated.View key={g.times} entering={ZoomIn.springify().damping(9)}>
                  <Text variant="bodyStrong" color="#8EFFD8">
                    ×{n(g.times)}
                  </Text>
                </Animated.View>
              ) : null}
            </Plate>
          )}
          <View style={{ width: 44 }} />
        </View>
        {playing && g.chain > 1 ? (
          <View pointerEvents="none" style={{ alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {[0, 1, 2, 3, 4].map((i) => (
                <View key={i} style={{ width: 18, height: 5, borderRadius: 3, backgroundColor: i < g.chain % 5 || (g.chain % 5 === 0 && g.chain > 0) ? GOLD : 'rgba(255,243,224,0.25)' }} />
              ))}
            </View>
          </View>
        ) : null}
      </View>

      {playing && g.flash ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: height * (tall ? 0.25 : 0.24), start: 0, end: 0, alignItems: 'center' }}>
          <Animated.View key={g.flash.id} entering={ZoomIn.springify().damping(11)} exiting={FadeOutUp.duration(260)} style={{ alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Sticker emoji={FACE[g.flash.kind]} size={30} />
              <Text variant="title" color={COLORS[g.flash.kind]} style={SHADE}>
                +{n(g.flash.n)}
              </Text>
            </View>
            {g.flash.flight || g.flash.kind === 'heart' || g.flash.kind === 'comet' ? (
              <Text variant="bodyStrong" color={CREAM} style={SHADE} align="center">
                {t(`world.starfall.flash.${g.flash.kind === 'heart' ? 'heart' : g.flash.kind === 'comet' && g.flash.mine ? 'comet' : 'flight'}`)}
              </Text>
            ) : null}
          </Animated.View>
        </View>
      ) : null}

      {g.count > 0 || (playing && g.score === 0) ? (
        <Animated.View exiting={FadeOut} pointerEvents="none" style={{ position: 'absolute', bottom: insets.bottom + (tall ? 200 : 14), start: space[5], end: space[5], alignItems: 'center' }}>
          <Plate style={{ maxWidth: Math.min(420, width - (tall ? 40 : 420)) }}>
            <Text variant="body" color={CREAM} align="center">
              {t(g.duo ? 'world.starfall.howDuo' : 'world.starfall.howSolo')}
            </Text>
          </Plate>
        </Animated.View>
      ) : null}
      <Count world={world} n={g.count} name={name} />

      {playing ? (
        <Corner world={world}>
          {g.fast ? (
            <Animated.View entering={FadeInDown.duration(160)} exiting={FadeOut}>
              <Plate style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <Sticker emoji="☄️" size={22} />
                <Text variant="bodyStrong" color="#8EFFD8">
                  {t('world.starfall.fast')}
                </Text>
              </Plate>
            </Animated.View>
          ) : null}
          <CornerRow world={world}>
            <Round icon={ArrowUp} label={t('world.jump')} size={74} onHold={(d) => world.input.hold('jump', d)} hint={by === 'keys' ? '␣' : undefined} testID="island-jump" />
          </CornerRow>
        </Corner>
      ) : null}

      {over ? (
        <Result
          title={t('world.starfall.points', { count: over.score })}
          stars={over.stars}
          lines={[
            { label: t('world.starfall.caught'), value: n(over.caught) },
            { label: t('world.starfall.inFlight'), value: n(over.flight) },
            ...(g.duo ? [{ label: t('world.starfall.hearts'), value: n(over.hearts) }] : []),
            { label: t('world.starfall.chain'), value: n(over.chain) },
            over.record ? { label: t('world.record'), value: '🎉', gold: true } : { label: t('world.best'), value: n(over.best), gold: true },
          ]}
          deeds={[
            { label: t('world.again'), variant: 'primary', onPress: () => world.match.again(), testID: 'stars-again' },
            { label: t('world.island'), onPress: () => world.match.leave(), testID: 'stars-home' },
          ]}
        />
      ) : null}
    </View>
  );
}
