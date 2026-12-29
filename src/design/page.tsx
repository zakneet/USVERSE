import { createContext, type ReactNode, useContext } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from './theme';
import { space } from './tokens';

/** A phone on its side: too low for a menu bar and a title above the content. */
export function useLying() {
  const { width, height } = useWindowDimensions();
  return width > height && height < 540;
}

/** Room taken at the start edge by the menu, once it stands there on a lying phone. */
export const Rail = createContext(0);
export const PAGE = 760;

/** How wide a page's content is, inside its margins. */
export function useContentWidth() {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const rail = useContext(Rail);
  return Math.min(width - left - right - rail, PAGE) - space[5] * 2;
}

/** What lies under a first page that fills the screen: the same margins as any other page. */
export function PageBody({ children }: { children: ReactNode }) {
  const { rtl } = useTheme();
  const insets = useSafeAreaInsets();
  const rail = useContext(Rail);
  return (
    <View
      style={{
        width: '100%',
        maxWidth: PAGE + rail + insets.left + insets.right,
        alignSelf: 'center',
        paddingTop: space[6],
        paddingBottom: insets.bottom + (rail ? space[8] : space[16] * 2),
        paddingStart: space[5] + rail + (rtl ? insets.right : insets.left),
        paddingEnd: space[5] + (rtl ? insets.left : insets.right),
        gap: space[6],
      }}
    >
      {children}
    </View>
  );
}
