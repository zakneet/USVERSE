import { useRouter } from 'expo-router';
import { CloudSun, DoorOpen, Settings2, Sofa } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import type { Profile } from '@/lib/types';
import { useHomes } from '../home/api';
import type { HomeRoom, HomeState } from '../home/level';
import type { Air } from '../hud';
import type { World } from '../world';
import { type Chance, Gestures } from './Gestures';
import { CREAM, GOLD, Plate, Round, useHud } from './glass';
import { NameTag, StickView } from './live';
import { AirSheet, PadSheet } from './menus';
import { TurnButton } from './play';

/** The buttons inside our own house. */
export function HomeHud({ world, partner, onAir }: { world: World; partner: Profile | null; onAir: (a: Air) => void }) {
  const { t } = useTranslation();
  const { rtl } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const a = useHud(world, (h) => h.around);
  const here = useHud(world, (h) => h.here);
  const elsewhere = useHud(world, (h) => h.elsewhere);
  const state = useHud(world, (h) => h.game) as HomeState | null;
  const [menu, setMenu] = useState<'none' | 'air' | 'pad'>('none');
  const homes = useHomes().data ?? [];
  const name = partner?.nickname || partner?.display_name || '';
  const room = world.level as HomeRoom;
  const tall = height > width;
  const decorate = () => {
    const to = homes.length === 1 ? (`/house/${homes[0].id}` as const) : '/house';
    void world.outside().then(() => router.push(to));
  };

  const chances: Chance[] = [];
  const { spot } = a;
  if (spot?.kind === 'seat') {
    const lie = room.plan.seats.find((s) => s.id === spot.id)?.lie;
    chances.push({ id: spot.id, emoji: lie ? '🛏️' : '🛋️', label: t(lie ? 'world.home.lie' : 'world.spot.sit'), go: () => room.sit(spot.id) });
  } else if (spot?.kind === 'stairs') {
    const up = spot.id.startsWith('up');
    chances.push({ id: spot.id, emoji: up ? '⬆️' : '⬇️', label: t(up ? 'world.home.up' : 'world.home.down'), go: () => room.climb(spot.index!) });
  }

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <NameTag world={world} name={name} />
      <StickView world={world} />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[3], start: space[3], end: space[3], flexDirection: 'row', alignItems: 'flex-start', gap: space[2] }}>
        <View style={{ flexDirection: tall ? 'column' : 'row', gap: space[2] }}>
          <Round icon={DoorOpen} mirror={rtl} label={t('world.home.outside')} onPress={() => void world.outside()} size={46} testID="home-outside" />
          <TurnButton size={46} />
        </View>
        <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center' }}>
          <Plate testID="home-status" style={{ alignItems: 'center', gap: 3, paddingVertical: 6 }}>
            <Text variant="caption" weight="bold" color={GOLD}>
              {state?.room ?? t('world.home.garden')}
              {state?.level ? ` · ${state.level}` : ''}
            </Text>
            {here ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Avatar spec={partner?.avatar} accent={partner?.accent} size={20} seed={3} ring={false} />
                <Text variant="caption" color={CREAM}>
                  {elsewhere ? t('world.home.away', { name }) : t('world.home.with', { name })}
                </Text>
              </View>
            ) : null}
          </Plate>
        </View>
        <View style={{ flexDirection: tall ? 'column' : 'row', gap: space[2] }}>
          <Round icon={Sofa} label={t('world.home.decorate')} onPress={decorate} size={46} testID="home-decorate" />
          <Round icon={CloudSun} label={t('world.air.title')} onPress={() => setMenu('air')} size={46} testID="island-air" />
          <Round icon={Settings2} label={t('world.pad.title')} onPress={() => setMenu('pad')} size={46} testID="island-pad" />
        </View>
      </View>
      <Gestures world={world} place={room} name={name} chances={chances} />
      <AirSheet world={world} open={menu === 'air'} onClose={() => setMenu('none')} onAir={onAir} />
      <PadSheet open={menu === 'pad'} onClose={() => setMenu('none')} />
    </View>
  );
}
