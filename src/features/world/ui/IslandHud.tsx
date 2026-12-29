import { useRouter } from 'expo-router';
import { ArrowUp, ChevronLeft, CloudSun, Gamepad2, Heart, MapPin, PawPrint, Settings2, Smile, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, haptic, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { usePet } from '@/features/pet/api';
import type { Profile } from '@/lib/types';
import type { Air, Game } from '../hud';
import { ahead, PET_HOME, type Spot } from '../island/map';
import type { Act, Want } from '../island/walk';
import type { World } from '../world';
import { Corner, CornerRow } from './corner';
import { PLAYABLE } from './games';
import { CREAM, GOLD, Offer, Plate, Round, SHADE, useHud } from './glass';
import { NameTag, StickView } from './live';
import { AirSheet, GamesSheet, PadSheet, TravelSheet } from './menus';
import { MemoryCard } from './MemoryCard';
import { PetStudio, PetThought, PetWheel } from './PetMenu';
import { TurnButton } from './play';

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

/** The buttons of the island. What can be done here and now is said in words, at the thumb. */
export function IslandHud({ world, partner, onBack, onAir, startGames }: { world: World; partner: Profile | null; onBack: () => void; onAir: (a: Air) => void; startGames: boolean }) {
  const { t } = useTranslation();
  const { rtl } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const a = useHud(world, (h) => h.around);
  const here = useHud(world, (h) => h.here);
  const moved = useHud(world, (h) => h.moved);
  const by = useHud(world, (h) => h.by);
  const [menu, setMenu] = useState<'none' | 'games' | 'air' | 'travel' | 'pad'>(startGames ? 'games' : 'none');
  /** The door I came through: only its game is shown. */
  const [only, setOnly] = useState<Game | null>(null);
  const [wheel, setWheel] = useState<'none' | 'feel' | 'love' | 'pet'>('none');
  const [studio, setStudio] = useState(false);
  const pet = usePet();
  const gaze = useHud(world, (s) => s.gaze);
  const name = partner?.nickname || partner?.display_name || '';
  const keys = by === 'keys';
  const island = world.island!;
  const tall = height > width;

  const offer = (s: Spot): { emoji: string; label: string; go: () => void } | null => {
    const game = PLAYABLE.find((g) => g.game === s.kind);
    if (game) return { emoji: game.emoji, label: t(`world.game.${game.game}.name`), go: () => (setOnly(game.game), setMenu('games')) };
    switch (s.kind) {
      case 'house':
        return { emoji: '🏡', label: t('world.spot.house'), go: () => router.push('/house') };
      case 'letters':
        return { emoji: '💌', label: t('world.spot.letters'), go: () => router.push('/letters') };
      case 'tree':
        return { emoji: '🌸', label: t('world.spot.tree'), go: () => router.push('/story') };
      case 'memory': {
        const p = world.setup.places[s.index ?? -1];
        return p ? { emoji: p.emoji || '📍', label: p.title, go: () => island.gazeAt(s.index ?? null) } : null;
      }
      case 'pet':
        if (!pet.isSuccess) return null;
        return { emoji: '🐾', label: pet.data ? t('world.pet.dress', { name: pet.data.name }) : t('world.pet.adoptTitle'), go: () => setStudio(true) };
      case 'seat':
        return { emoji: s.id.startsWith('swing') ? '🎠' : '🪑', label: t(s.id.startsWith('swing') ? 'world.spot.swing' : 'world.spot.sit'), go: () => island.sit(s.id) };
      default:
        return null;
    }
  };
  const act = a.spot ? offer(a.spot) : null;

  const ask = (w: Want) => {
    setWheel('none');
    island.ask(w);
    if (here && w === 'hug' && a.far > 3) toast({ title: t('world.closer', { name }) });
  };
  /** To ours, or to the little house where one can be chosen. */
  const petting = () => {
    if (pet.data) return setWheel(wheel === 'pet' ? 'none' : 'pet');
    island.go({ ...ahead(PET_HOME, 2.6), yaw: PET_HOME.yaw + Math.PI });
    setStudio(true);
  };
  const paw = pet.isSuccess ? <Round icon={wheel === 'pet' ? X : PawPrint} label={pet.data?.name ?? t('world.pet.adoptTitle')} onPress={petting} testID="island-pet" /> : null;
  const asked = a.theyWant ? TENDER.find((x) => x.want === a.theyWant) : null;

  if (gaze !== null) return <MemoryCard world={world} index={gaze} />;
  if (studio) return <PetStudio world={world} onClose={() => setStudio(false)} />;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <PetThought world={world} />
      <NameTag world={world} name={name} />
      <StickView world={world} />

      {/* top */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[3], start: space[3], end: space[3], flexDirection: 'row', alignItems: 'flex-start', gap: space[2] }}>
        <View style={{ flexDirection: tall ? 'column' : 'row', gap: space[2] }}>
          <Round icon={ChevronLeft} mirror={rtl} label={t('common.back')} onPress={onBack} size={46} testID="island-back" />
          <TurnButton size={46} />
        </View>
        <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center' }}>
          <Plate testID="island-status" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 6 }}>
            {here ? <Avatar spec={partner?.avatar} accent={partner?.accent} size={24} seed={3} ring={false} /> : null}
            <Text variant="caption" weight="medium" color={CREAM}>
              {here ? t('world.here', { name }) : t('world.notHere', { name })}
            </Text>
          </Plate>
        </View>
        <View style={{ flexDirection: tall ? 'column' : 'row', gap: space[2] }}>
          <Round icon={Gamepad2} label={t('world.games')} onPress={() => (setOnly(null), setMenu('games'))} size={46} testID="island-games" />
          <Round icon={MapPin} label={t('world.travel')} onPress={() => setMenu('travel')} size={46} testID="island-travel" />
          <Round icon={CloudSun} label={t('world.air.title')} onPress={() => setMenu('air')} size={46} testID="island-air" />
          <Round icon={Settings2} label={t('world.pad.title')} onPress={() => setMenu('pad')} size={46} testID="island-pad" />
        </View>
      </View>

      {!moved && wheel === 'none' && !act ? (
        <Animated.View
          entering={FadeIn.delay(1200)}
          exiting={FadeOut}
          pointerEvents="none"
          style={{ position: 'absolute', bottom: insets.bottom + (tall ? 190 : 110), start: space[6], end: space[6], alignItems: 'center' }}
        >
          <Plate style={{ alignItems: 'center', gap: 4 }}>
            <Text variant="body" color={CREAM} align="center">
              {t(keys ? 'world.hintKeys' : 'world.hintTouch')}
            </Text>
          </Plate>
        </Animated.View>
      ) : null}

      {/* the thumb that does not steer */}
      <Corner world={world}>
        {asked ? (
          <Animated.View key={asked.want} entering={ZoomIn.springify().damping(14)}>
            <Offer tone="rose" emoji={asked.emoji} label={t(`world.they.${asked.want}`, { name })} onPress={() => ask(asked.want)} testID="island-answer" />
          </Animated.View>
        ) : a.theyReach ? (
          <Animated.View entering={ZoomIn.springify().damping(14)}>
            <Offer tone="rose" emoji="🤝" label={t('world.they.hand', { name })} onPress={() => island.hand()} testID="island-hand" />
          </Animated.View>
        ) : null}
        {a.seat ? <Offer emoji="🧍" label={t('world.stand')} hint={keys ? '␣' : undefined} onPress={() => island.walker.stand()} /> : null}
        {a.seat?.startsWith('log') ? <Offer emoji="🎸" label={t('world.guitar')} onPress={() => island.act('guitar')} /> : null}
        {act ? (
          <Animated.View key={a.spot!.id} entering={FadeInDown.duration(180)}>
            <Offer emoji={act.emoji} label={act.label} hint={keys ? 'E' : undefined} onPress={act.go} testID="island-action" />
          </Animated.View>
        ) : null}
        {wheel === 'pet' ? (
          <Animated.View entering={ZoomIn.duration(160)} exiting={FadeOut.duration(100)}>
            <PetWheel world={world} onClose={() => setWheel('none')} />
          </Animated.View>
        ) : wheel !== 'none' ? (
          <Animated.View entering={ZoomIn.duration(160)} exiting={FadeOut.duration(100)}>
            <Plate style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[2], maxWidth: 212, padding: space[3], borderRadius: 26 }}>
              {wheel === 'feel'
                ? FEELINGS.map((f) => (
                    <Round
                      key={f.act}
                      emoji={f.emoji}
                      label={t(`world.act.${f.act}`)}
                      on={a.act === f.act || undefined}
                      onPress={() => {
                        setWheel('none');
                        island.act(f.act);
                      }}
                      testID={`act-${f.act}`}
                    />
                  ))
                : TENDER.map((f) => <Round key={f.want} emoji={f.emoji} label={t(`world.want.${f.want}`)} on={a.want === f.want || undefined} onPress={() => ask(f.want)} testID={`want-${f.want}`} />)}
              {wheel === 'love' ? (
                <Round
                  emoji="🤝"
                  label={t('world.want.hand')}
                  on={a.hand || undefined}
                  onPress={() => {
                    setWheel('none');
                    island.hand();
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
          <Round icon={wheel === 'love' ? X : Heart} label={t('world.tender')} tone={here ? 'rose' : undefined} onPress={() => setWheel(wheel === 'love' ? 'none' : 'love')} testID="island-love" />
          <Round icon={ArrowUp} label={t('world.jump')} size={66} onHold={(d) => world.input.hold('jump', d)} hint={keys ? '␣' : undefined} testID="island-jump" />
        </CornerRow>
      </Corner>

      {a.want && !a.pair ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 76, start: 0, end: 0, alignItems: 'center' }}>
          <Text variant="body" color={GOLD} style={SHADE} align="center">
            {here ? t(`world.waiting.${a.want}`, { name }) : t('world.alone', { name })}
          </Text>
        </View>
      ) : null}

      <GamesSheet key={only ?? 'all'} world={world} only={only} open={menu === 'games'} onClose={() => setMenu('none')} partner={name} />
      <AirSheet world={world} open={menu === 'air'} onClose={() => setMenu('none')} onAir={onAir} />
      <PadSheet open={menu === 'pad'} onClose={() => setMenu('none')} />
      <TravelSheet world={world} open={menu === 'travel'} onClose={() => setMenu('none')} />
    </View>
  );
}
