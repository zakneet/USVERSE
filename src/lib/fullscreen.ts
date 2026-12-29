import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { usePad } from './pad';

/**
 * Filling the whole phone, and lying down. Android's browsers do both when asked;
 * an iPhone turns by itself and fills the screen once the app is on the home screen.
 */
type Turn = { lock?: (to: string) => Promise<void>; unlock?: () => void };
const doc = () => (Platform.OS === 'web' && typeof document !== 'undefined' ? document : null);
const turn = () => (doc() ? (globalThis.screen?.orientation as unknown as Turn | undefined) : undefined);

export const isTouch = () => !!doc() && matchMedia('(pointer: coarse)').matches;
export const canFill = () => !!doc()?.fullscreenEnabled;
export const canTurn = () => canFill() && isTouch() && !!turn()?.lock;
export const isFull = () => !!doc()?.fullscreenElement;

/** Must follow a touch: browsers only allow it then. */
export async function fill(on: boolean, lying = false): Promise<boolean> {
  const d = doc();
  if (!d || !canFill()) return false;
  try {
    if (on) {
      if (!d.fullscreenElement) await d.documentElement.requestFullscreen({ navigationUI: 'hide' });
      if (lying) await turn()?.lock?.('landscape');
    } else {
      turn()?.unlock?.();
      if (d.fullscreenElement) await d.exitFullscreen();
    }
    return true;
  } catch {
    return false;
  }
}

const watch = (f: () => void) => {
  const d = doc();
  d?.addEventListener('fullscreenchange', f);
  return () => d?.removeEventListener('fullscreenchange', f);
};
export const useFull = () => useSyncExternalStore(watch, isFull, () => false);

/** Fills the phone with the first touch once it lies down. Whoever leaves the full screen by hand is left alone. */
export function useAutoFill() {
  useEffect(() => {
    const d = doc();
    if (!d || !isTouch() || !canFill()) return;
    let left = false;
    const touch = () => {
      if (!left && usePad.getState().fill && !isFull() && window.innerWidth > window.innerHeight) void fill(true);
    };
    const change = () => {
      if (!isFull()) left = true;
    };
    d.addEventListener('pointerup', touch, true);
    d.addEventListener('fullscreenchange', change);
    return () => {
      d.removeEventListener('pointerup', touch, true);
      d.removeEventListener('fullscreenchange', change);
      if (isFull()) void fill(false);
    };
  }, []);
}
