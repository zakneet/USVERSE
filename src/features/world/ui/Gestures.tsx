import { ArrowUp, Heart, Smile, X } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic, Text, toast } from '@/design/components';
import { space } from '@/design/tokens';
import type { Act, Want } from '../island/walk';
import type { Walkabout } from '../levels/walkabout';
import type { World } from '../world';
import { Corner, CornerRow } from './corner';
import { CREAM, GOLD, Offer, Plate, Round, useHud } from './glass';

const FEELINGS: { act: Act; emoji: string }[] = [
  { act: 'wave', emoji: '👋' },
  { act: 'dance', emoji: '💃' },
  { act: 'laugh', emoji: '😂' },
  { act: 'clap', emoji: '👏' },
  { act: 'cheer', emoji: '🥳' },
  { act: 'shy', emoji: '☺️' },
  { act: 'think', emoji: '🤔' },
  { act: 'surprise', emoji: '😮' },
  { act: 'lie', emoji: '🌌' },
];
const TENDER: { want: Want; emoji: string }[] = [
  { want: 'hug', emoji: '🤗' },
  { want: 'kiss', emoji: '💋' },
  { want: 'slow', emoji: '🌹' },
];

export type Chance = { id: string; emoji: string; label: string; go: () => void };

/**
 * The buttons for the thumb that does not steer: what one can do right here, in
 * words, and what one can feel, give and answer anywhere.
 */
export function Gestures({
  world,
  place,
  name,
  chances = [],
  hint,
  pet,
}: {
  world: World;
  place: Walkabout;
  name: string;
  chances?: Chance[];
  /** How to walk, for someone new here: it steps aside for anything else. */ hint?: string | null;
  /** Our animal's button, and what it opens. */ pet?: { button: (open: boolean, toggle: () => void) => ReactNode; wheel: (close: () => void) => ReactNode };
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const a = useHud(world, (h) => h.around);
  const together = useHud(world, (h) => h.here && !h.elsewhere);
  const by = useHud(world, (h) => h.by);
  const [wheel, setWheel] = useState<'none' | 'feel' | 'love' | 'pet'>('none');
  const keys = by === 'keys';
  const tall = height > width;
  const ask = (w: Want) => {
    setWheel('none');
    place.ask(w);
    if (together && w === 'hug' && a.far > 3) toast({ title: t('world.closer', { name }) });
  };
  const asked = a.theyWant ? TENDER.find((x) => x.want === a.theyWant) : null;
  const quiet = !asked && !a.theyReach && !a.want && !a.pair && !a.seat && !chances.length && wheel === 'none';
  const paw = pet?.button(wheel === 'pet', () => setWheel(wheel === 'pet' ? 'none' : 'pet')) ?? null;
  return (
    <>
      <Corner world={world}>
        {asked ? (
          <Animated.View key={asked.want} entering={ZoomIn.springify().damping(14)}>
            <Offer tone="rose" emoji={asked.emoji} label={t(`world.they.${asked.want}`, { name })} onPress={() => ask(asked.want)} testID="island-answer" />
          </Animated.View>
        ) : a.theyReach ? (
          <Animated.View entering={ZoomIn.springify().damping(14)}>
            <Offer tone="rose" emoji="🤝" label={t('world.they.hand', { name })} onPress={() => place.hand()} testID="island-hand" />
          </Animated.View>
        ) : null}
        {a.seat ? <Offer emoji="🧍" label={t('world.stand')} hint={keys ? '␣' : undefined} onPress={() => place.walker.stand()} testID="island-stand" /> : null}
        {a.seat?.startsWith('log') ? <Offer emoji="🎸" label={t('world.guitar')} onPress={() => place.act('guitar')} /> : null}
        {chances.map((c, i) => (
          <Animated.View key={c.id} entering={FadeInDown.duration(180)}>
            <Offer emoji={c.emoji} label={c.label} hint={keys && !i ? 'E' : undefined} onPress={c.go} testID={i ? `island-action-${i}` : 'island-action'} />
          </Animated.View>
        ))}
        {wheel === 'pet' ? (
          <Animated.View entering={ZoomIn.duration(160)} exiting={FadeOut.duration(100)}>
            {pet?.wheel(() => setWheel('none'))}
          </Animated.View>
        ) : wheel !== 'none' ? (
          <Animated.View entering={ZoomIn.duration(160)} exiting={FadeOut.duration(100)}>
            <Plate style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[2], maxWidth: tall ? 212 : 330, padding: space[3], borderRadius: 26 }}>
              {wheel === 'feel'
                ? FEELINGS.map((f) => (
                    <Round
                      key={f.act}
                      emoji={f.emoji}
                      label={t(`world.act.${f.act}`)}
                      on={a.act === f.act || undefined}
                      onPress={() => {
                        setWheel('none');
                        place.act(f.act);
                      }}
                      testID={`act-${f.act}`}
                    />
                  )).concat(place.where === 'island' ? <Round key="rocket" emoji="🎆" label={t('world.act.rocket')} onPress={() => world.island?.rocket()} testID="act-rocket" /> : [])
                : TENDER.map((f) => <Round key={f.want} emoji={f.emoji} label={t(`world.want.${f.want}`)} on={a.want === f.want || undefined} onPress={() => ask(f.want)} testID={`want-${f.want}`} />)}
              {wheel === 'love' ? (
                <Round
                  emoji="🤝"
                  label={t('world.want.hand')}
                  on={a.hand || undefined}
                  onPress={() => {
                    setWheel('none');
                    place.hand();
                    haptic('light');
                  }}
                  testID="want-hand"
                />
              ) : null}
            </Plate>
          </Animated.View>
        ) : null}
        {tall ? paw : null}
        <CornerRow world={world}>
          {tall ? null : paw}
          <Round icon={wheel === 'feel' ? X : Smile} label={t('world.feelings')} onPress={() => setWheel(wheel === 'feel' ? 'none' : 'feel')} testID="island-feel" />
          <Round icon={wheel === 'love' ? X : Heart} label={t('world.tender')} tone={together ? 'rose' : undefined} onPress={() => setWheel(wheel === 'love' ? 'none' : 'love')} testID="island-love" />
          <Round icon={ArrowUp} label={t('world.jump')} size={66} onHold={(d) => world.input.hold('jump', d)} hint={keys ? '␣' : undefined} testID="island-jump" />
        </CornerRow>
      </Corner>

      {a.want && !a.pair ? (
        <Animated.View
          entering={FadeIn}
          exiting={FadeOut}
          pointerEvents="none"
          style={{ position: 'absolute', top: insets.top + 64, start: tall ? 66 : space[6], end: tall ? 66 : space[6], alignItems: 'center' }}
        >
          <Plate tone="gold">
            <Text variant="caption" weight="medium" color={GOLD} align="center">
              {together ? t(`world.waiting.${a.want}`, { name }) : t('world.alone', { name })}
            </Text>
          </Plate>
        </Animated.View>
      ) : null}

      {hint && quiet ? (
        <Animated.View
          entering={FadeIn.delay(1200)}
          exiting={FadeOut}
          pointerEvents="none"
          style={{ position: 'absolute', bottom: insets.bottom + (tall ? 190 : 110), start: space[6], end: space[6], alignItems: 'center' }}
        >
          <Plate>
            <Text variant="body" color={CREAM} align="center">
              {hint}
            </Text>
          </Plate>
        </Animated.View>
      ) : null}
    </>
  );
}
