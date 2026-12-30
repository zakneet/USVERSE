import { type ComponentType, lazy, Suspense } from 'react';
import { View } from 'react-native';
import { OrbitLoader } from '@/design/components';
import { useTheme } from '@/design/theme';
import type { BackdropProps } from '@/features/world/front/backdrop';
import type { StandProps } from '@/features/world/front/stand';
import type { Game } from '@/features/world/hud';

function Waiting() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
      <OrbitLoader />
    </View>
  );
}

/** The living world behind a page: the page itself never waits for it. */
const Behind = lazy(async () => ({ default: (await import('./screens')).WorldBackdrop }));
export const WorldBehind = (props: BackdropProps) => (
  <Suspense fallback={null}>
    <Behind {...props} />
  </Suspense>
);

/** An avatar as it stands in our world. */
const Stand = lazy(async () => ({ default: (await import('./screens')).AvatarStand }));
export const AvatarIn3D = (props: StandProps) => (
  <Suspense fallback={null}>
    <Stand {...props} />
  </Suspense>
);

/** How to start one of our 3D games: it knows their rules, which come with the engine. */
const Start = lazy(async () => ({ default: (await import('./screens')).StartSheet }));
export const StartGame = (props: { game: Game; open: boolean; onClose: () => void }) => (
  <Suspense fallback={null}>
    <Start {...props} />
  </Suspense>
);

/** A 3D screen whose engine is downloaded the first time it opens. */
export function stage(name: 'HouseEditor' | 'WorldScreen') {
  const Screen = lazy(async () => ({ default: (await import('./screens'))[name] as ComponentType }));
  return function Stage() {
    return (
      <Suspense fallback={<Waiting />}>
        <Screen />
      </Suspense>
    );
  };
}
