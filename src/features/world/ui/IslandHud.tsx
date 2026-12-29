import { useRouter } from 'expo-router';
import { ChevronLeft, CloudSun, Gamepad2, MapPin, PawPrint, Settings2, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { usePet } from '@/features/pet/api';
import { errorKey } from '@/lib/errors';
import type { Profile } from '@/lib/types';
import { openHome, useHomes } from '../home/api';
import { type Air, type Game, GAMES } from '../hud';
import { ahead, PET_HOME, type Spot } from '../island/map';
import type { World } from '../world';
import { type Chance, Gestures } from './Gestures';
import { PLAYABLE } from './games';
import { CREAM, Offer, Plate, Round, useHud } from './glass';
import { NameTag, StickView } from './live';
import { AirSheet, GamesSheet, PadSheet, TravelSheet } from './menus';
import { MemoryCard } from './MemoryCard';
import { PetStudio, PetThought, PetWheel } from './PetMenu';
import { TurnButton } from './play';

/** The buttons of the island. What can be done here and now is said in words, at the thumb. */
export function IslandHud({
  world,
  partner,
  onBack,
  onAir,
  play,
}: {
  world: World;
  partner: Profile | null;
  onBack: () => void;
  onAir: (a: Air) => void;
  /** What to open with: a game, or all of them. */ play?: string;
}) {
  const { t } = useTranslation();
  const { rtl } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const a = useHud(world, (h) => h.around);
  const here = useHud(world, (h) => h.here);
  const moved = useHud(world, (h) => h.moved);
  const by = useHud(world, (h) => h.by);
  const [menu, setMenu] = useState<'none' | 'games' | 'air' | 'travel' | 'pad'>(play ? 'games' : 'none');
  /** The door I came through: only its game is shown. */
  const [only, setOnly] = useState<Game | null>(() => GAMES.find((g) => g === play) ?? null);
  const [studio, setStudio] = useState(false);
  const pet = usePet();
  const homes = useHomes();
  const house = homes.data?.[0];
  const enter = () => house && void world.visit(() => openHome(world, house.id)).catch((e: unknown) => toast({ title: t(errorKey(e)), tone: 'danger' }));
  const elsewhere = useHud(world, (s) => s.elsewhere);
  const gaze = useHud(world, (s) => s.gaze);
  const name = partner?.nickname || partner?.display_name || '';
  const keys = by === 'keys';
  const island = world.island!;
  const tall = height > width;

  const offer = (s: Spot): Omit<Chance, 'id'> | null => {
    const game = PLAYABLE.find((g) => g.game === s.kind);
    if (game) return { emoji: game.emoji, label: t(`world.game.${game.game}.name`), go: () => (setOnly(game.game), setMenu('games')) };
    switch (s.kind) {
      case 'house':
        return house ? { emoji: '🚪', label: t('world.home.enter', { house: house.name }), go: enter } : { emoji: '🏡', label: t('world.spot.house'), go: () => router.push('/house') };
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
        return { emoji: pet.data?.kind === 'dog' ? '🐶' : '🐱', label: pet.data ? t('world.pet.dress', { name: pet.data.name }) : t('world.pet.adoptTitle'), go: () => setStudio(true) };
      case 'seat':
        return { emoji: s.id.startsWith('swing') ? '🎠' : '🪑', label: t(s.id.startsWith('swing') ? 'world.spot.swing' : 'world.spot.sit'), go: () => island.sit(s.id) };
      default:
        return null;
    }
  };
  const now = a.spot ? offer(a.spot) : null;
  const act = now ? { ...now, id: a.spot!.id } : null;
  const chances: Chance[] = act ? [act] : [];
  if (a.spot?.kind === 'house' && house)
    chances.push({ id: 'decorate', emoji: '🛋️', label: t('world.home.decorate'), go: () => router.push(homes.data!.length > 1 ? '/house' : `/house/${house.id}`) });

  /** To ours, or to the little house where one can be chosen. */
  const petting = (toggle: () => void) => {
    if (pet.data) return toggle();
    island.go({ ...ahead(PET_HOME, 2.6), yaw: PET_HOME.yaw + Math.PI });
    setStudio(true);
  };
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
              {elsewhere === 'home' ? t('world.home.inside', { name }) : here ? t('world.here', { name }) : t('world.notHere', { name })}
            </Text>
          </Plate>
          {elsewhere === 'home' && house ? (
            <View style={{ marginTop: space[2] }}>
              <Offer tone="rose" emoji="🚪" label={t('world.home.join', { name })} onPress={enter} testID="home-join" />
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: tall ? 'column' : 'row', gap: space[2] }}>
          <Round icon={Gamepad2} label={t('world.games')} onPress={() => (setOnly(null), setMenu('games'))} size={46} testID="island-games" />
          <Round icon={MapPin} label={t('world.travel')} onPress={() => setMenu('travel')} size={46} testID="island-travel" />
          <Round icon={CloudSun} label={t('world.air.title')} onPress={() => setMenu('air')} size={46} testID="island-air" />
          <Round icon={Settings2} label={t('world.pad.title')} onPress={() => setMenu('pad')} size={46} testID="island-pad" />
        </View>
      </View>

      {!moved && !act ? (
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

      <Gestures
        world={world}
        place={island}
        name={name}
        chances={chances}
        pet={
          pet.isSuccess
            ? {
                button: (open, toggle) => <Round icon={open ? X : PawPrint} label={pet.data?.name ?? t('world.pet.adoptTitle')} onPress={() => petting(toggle)} testID="island-pet" />,
                wheel: (close) => <PetWheel world={world} onClose={close} />,
              }
            : undefined
        }
      />

      <GamesSheet key={only ?? 'all'} world={world} only={only} open={menu === 'games'} onClose={() => setMenu('none')} partner={name} />
      <AirSheet world={world} open={menu === 'air'} onClose={() => setMenu('none')} onAir={onAir} />
      <PadSheet open={menu === 'pad'} onClose={() => setMenu('none')} />
      <TravelSheet world={world} open={menu === 'travel'} onClose={() => setMenu('none')} />
    </View>
  );
}
