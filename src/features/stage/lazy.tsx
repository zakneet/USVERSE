import { type ComponentType, lazy, Suspense } from 'react';
import { View } from 'react-native';
import { OrbitLoader } from '@/design/components';
import { useTheme } from '@/design/theme';

function Waiting() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
      <OrbitLoader />
    </View>
  );
}

/** A 3D screen whose engine is downloaded the first time it opens. */
export function stage(name: 'HouseEditor' | 'IslandScreen') {
  const Screen = lazy(async () => ({ default: (await import('./screens'))[name] as ComponentType }));
  return function Stage() {
    return (
      <Suspense fallback={<Waiting />}>
        <Screen />
      </Suspense>
    );
  };
}
