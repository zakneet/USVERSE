import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
