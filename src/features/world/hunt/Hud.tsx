import { ArrowUp, Gift, Shovel } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Field, Sheet, Sticker, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { Corner, CornerRow } from '../ui/corner';
import { CREAM, GOLD, Plate, Round, SHADE, useHud } from '../ui/glass';
import type { GameHudProps } from '../ui/GameHud';
import { NameTag, StickView } from '../ui/live';
import { clock, Count, Leave, Result } from '../ui/play';
import { StakeCard } from '../ui/stake';
import type { HuntHud, HuntMode } from './level';
import { NOTE_MAX } from './rules';

/** From ice to fire. */
const HEAT = ['#7FC4FF', '#9FE3F2', '#FFE08A', '#FF9F4A', '#FF4D4D'] as const;
const FACE = ['🧊', '❄️', '🌤️', '🔥', '🌋'] as const;

function Heat({ warm, width }: { warm: number; width: number }) {
  const { t } = useTranslation();
  return (
    <Plate style={{ alignItems: 'center', gap: 6, borderRadius: 20, paddingHorizontal: space[4] }} testID="hunt-warm">
      <Animated.View key={warm} entering={ZoomIn.springify().damping(12)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Sticker emoji={FACE[warm]} size={30} />
        <Text variant="subhead" color={HEAT[warm]} style={SHADE} accessibilityLiveRegion="polite">
          {t(`world.treasure.warm.${warm}`)}
        </Text>
      </Animated.View>
      <View style={{ flexDirection: 'row', gap: 4, width }}>
        {HEAT.map((c, i) => (
          <View key={c} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i <= warm ? c : 'rgba(255,243,224,0.2)' }} />
        ))}
      </View>
    </Plate>
  );
}

export function HuntView({ world, name }: GameHudProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const g = useHud(world, (h) => h.game) as HuntHud | null;
  const by = useHud(world, (h) => h.by);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');
  if (!g) return <Count world={world} n={4} name={name} />;
  const mode = () => world.island?.mode as unknown as HuntMode | null;
  const tall = height > width;
  const hiding = g.phase === 'hide' && g.role === 'hide';
  const blind = g.phase === 'hide' && g.role === 'seek';
  const seeking = g.phase === 'seek' && g.role === 'seek';
  const { over } = g;
  const walking = hiding || g.phase === 'seek' || g.phase === 'show';
  const keys = by === 'keys';
  const secs = (s: number) => t('world.treasure.seconds', { count: s });
  const say = (body: string, emoji?: string) => (
    <Animated.View key={body} entering={FadeInDown.duration(220)} exiting={FadeOut.duration(120)}>
      <Plate style={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: Math.min(460, width - 32) }}>
        {emoji ? <Sticker emoji={emoji} size={26} /> : null}
        <Text variant="bodyStrong" color={CREAM} align="center" style={{ flexShrink: 1 }}>
          {body}
        </Text>
      </Plate>
    </Animated.View>
  );
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      {walking ? (
        <>
          <NameTag world={world} name={name} />
          <StickView world={world} />
        </>
      ) : null}

      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[2], start: space[3], end: space[3], gap: space[3] }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space[2], zIndex: 3 }}>
          <Leave world={world} />
          {over || g.phase === 'wait' ? null : (
            <Plate testID="hunt-state" style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 6, borderRadius: 20 }}>
              <View style={{ flexDirection: 'row', gap: 4 }} accessible accessibilityLabel={t('world.treasure.round', { n: g.r + 1, all: g.rounds })}>
                {Array.from({ length: g.rounds }, (_, i) => (
                  <View key={i} style={{ opacity: i <= g.r ? 1 : 0.35 }}>
                    <Sticker emoji="🎁" size={22} />
                  </View>
                ))}
              </View>
              {g.left > 0 ? (
                <Text variant="subhead" color={g.left <= 10 ? '#FF9BB0' : CREAM} style={{ fontVariant: ['tabular-nums'] }}>
                  {clock(g.left)}
                </Text>
              ) : null}
            </Plate>
          )}
          <View style={{ width: 44 }} />
        </View>
        <View pointerEvents="none" style={{ alignItems: 'center', gap: space[2] }}>
          {hiding ? say(t(g.digging ? 'world.treasure.digging' : 'world.treasure.hideNow'), '🎁') : null}
          {seeking ? <Heat warm={g.warm} width={Math.min(220, width - 120)} /> : null}
          {g.phase === 'seek' && !seeking ? say(t('world.treasure.theySeek', { name, count: g.far }), g.far < 4 ? '🔥' : '👀') : null}
          {seeking && g.hole && !g.digging ? <View key={g.hole.id}>{say(t(`world.treasure.dig.${g.hole.warm}`))}</View> : null}
        </View>
      </View>

      {blind ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, start: space[5], end: space[5], alignItems: 'center', justifyContent: 'center', gap: space[3] }}>
          <Animated.View entering={ZoomIn.springify().damping(12)}>
            <Sticker emoji="🙈" size={tall ? 96 : 68} />
          </Animated.View>
          <Text variant="title" color={CREAM} align="center" style={SHADE}>
            {t('world.treasure.closeEyes')}
          </Text>
          <Text variant="body" color={CREAM} align="center" style={SHADE}>
            {t('world.treasure.theyHide', { name })}
          </Text>
        </View>
      ) : null}
      {g.phase === 'wait' && g.count > 0 ? (
        <Animated.View exiting={FadeOut} pointerEvents="none" style={{ position: 'absolute', bottom: insets.bottom + (tall ? 200 : 14), start: space[5], end: space[5], alignItems: 'center' }}>
          {say(t(g.duo ? 'world.treasure.howDuo' : 'world.treasure.howSolo'))}
        </Animated.View>
      ) : null}
      <Count world={world} n={g.phase === 'wait' ? g.count : 0} name={name} />

      {g.phase === 'show' ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + (tall ? 96 : 62), start: space[4], end: space[4], alignItems: 'center', gap: space[3] }}>
          <Animated.View entering={ZoomIn.springify().damping(12)}>
            <Plate tone="gold" style={{ alignItems: 'center', gap: 6, maxWidth: 420, paddingHorizontal: space[5], paddingVertical: space[3], backgroundColor: 'rgba(34,18,30,0.86)' }}>
              <Text variant="subhead" color={GOLD} align="center">
                {g.role === 'seek'
                  ? g.found
                    ? t('world.treasure.youFound', { count: g.took })
                    : t('world.treasure.youMissed')
                  : g.found
                    ? t('world.treasure.theyFound', { name, count: g.took })
                    : t('world.treasure.theyMissed', { name })}
              </Text>
              {g.note ? (
                <Text variant="body" color={CREAM} align="center" testID="hunt-note">
                  « {g.note} »
                </Text>
              ) : null}
            </Plate>
          </Animated.View>
          {g.r + 1 < g.rounds && g.duo ? (
            <Animated.View entering={FadeIn.delay(1600)}>{say(g.role === 'seek' ? t('world.treasure.nowIHide') : t('world.treasure.nowTheyHide', { name }))}</Animated.View>
          ) : null}
        </View>
      ) : null}

      {hiding || g.phase === 'seek' ? (
        <Corner world={world}>
          <CornerRow world={world}>
            <Round icon={ArrowUp} label={t('world.jump')} size={60} onHold={(d) => world.input.hold('jump', d)} hint={keys ? '␣' : undefined} testID="island-jump" />
            {hiding ? (
              <Round icon={Gift} label={t('world.treasure.hideHere')} size={78} tone="gold" onPress={g.digging ? undefined : () => setWriting(true)} testID="hunt-hide" />
            ) : seeking ? (
              <Round
                icon={Shovel}
                label={t('world.treasure.digHere')}
                size={78}
                tone="gold"
                on={g.digging || undefined}
                onPress={() => mode()?.dig()}
                hint={keys ? 'E' : undefined}
                testID="hunt-dig"
              />
            ) : null}
          </CornerRow>
        </Corner>
      ) : null}

      <Sheet
        open={writing && hiding}
        onClose={() => setWriting(false)}
        title={t('world.treasure.noteTitle')}
        footer={
          <Button
            label={t('world.treasure.hideHere')}
            icon={Gift}
            onPress={() => {
              setWriting(false);
              mode()?.bury(note);
              setNote('');
            }}
            testID="hunt-bury"
          />
        }
      >
        <Field label={t('world.treasure.noteLabel', { name })} value={note} onChangeText={setNote} maxLength={NOTE_MAX} multiline hint={t('world.treasure.noteHint')} />
      </Sheet>

      {over ? (
        <Result
          title={over.who === 'solo' ? t('world.treasure.allFound') : t(`world.treasure.win.${over.who}`, { name })}
          stars={over.stars ?? undefined}
          lines={
            over.who === 'solo'
              ? [
                  { label: t('world.treasure.total'), value: secs(over.total) },
                  over.record ? { label: t('world.record'), value: '🎉', gold: true } : { label: t('world.best'), value: secs(over.best), gold: true },
                ]
              : [
                  { label: t('common.you'), value: g.mine === null ? '–' : secs(g.mine), gold: over.who === 'me' },
                  { label: name, value: g.theirs === null ? '–' : secs(g.theirs), gold: over.who === 'you' },
                ]
          }
          extra={over.who === 'me' || over.who === 'you' ? <StakeCard world={world} won={over.who === 'me'} name={name} /> : undefined}
          deeds={[
            { label: t('world.again'), variant: 'primary', onPress: () => world.match.again(), testID: 'hunt-again' },
            { label: t('world.island'), onPress: () => world.match.leave(), testID: 'hunt-home' },
          ]}
        />
      ) : null}
    </View>
  );
}
