import type { ReactNode } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { usePad } from '@/lib/pad';
import type { World } from '../world';
import { useHud } from './glass';

/** Which side the buttons are on: across from the stick on a phone, at the right with a keyboard. Real left and right, in every language. */
export function useCorner(world: World) {
  const { rtl } = useTheme();
  const insets = useSafeAreaInsets();
  const by = useHud(world, (h) => h.by);
  const hand = usePad((p) => p.hand);
  const left = by === 'touch' && hand === 'right';
  const same = left === rtl;
  return {
    left,
    touch: by === 'touch',
    /** The last child of a row is the one closest to the edge. */
    row: same ? ('row' as const) : ('row-reverse' as const),
    align: same ? ('flex-end' as const) : ('flex-start' as const),
    // rtl: physical (thumbs do not change sides with the language)
    edge: left ? { left: insets.left + space[4] } : { right: insets.right + space[4] },
    bottom: insets.bottom,
  };
}

/** The corner of the thumb that does not steer: what one can do lives here. */
export function Corner({ world, children, lift = space[5], style }: { world: World; children: ReactNode; lift?: number; style?: StyleProp<ViewStyle> }) {
  const c = useCorner(world);
  return (
    <View pointerEvents="box-none" style={[{ position: 'absolute', bottom: c.bottom + lift, alignItems: c.align, gap: space[3] }, c.edge, style]}>
      {children}
    </View>
  );
}
export function CornerRow({ world, children, gap = space[3], align = 'flex-end' }: { world: World; children: ReactNode; gap?: number; align?: 'flex-end' | 'center' }) {
  const { row } = useCorner(world);
  return (
    <View pointerEvents="box-none" style={{ flexDirection: row, alignItems: align, gap }}>
      {children}
    </View>
  );
}
