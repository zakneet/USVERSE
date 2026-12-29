import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { lastPicture, type Shape } from './still';

const FLOWN = 'usverse.front.flown';
/** Survives leaving the page: one flight a day, even if storing it fails. */
let last: string | null = null;
void AsyncStorage.getItem(FLOWN).then(
  (v) => (last ??= v),
  () => undefined,
);

/** The first page comes down from the clouds once a day: `key` is who, and which day. */
export function useFlight(key: string) {
  const [due, setDue] = useState(() => last !== key);
  const done = useCallback(() => {
    if (last !== key) {
      last = key;
      void AsyncStorage.setItem(FLOWN, key).catch(() => undefined);
    }
    setDue(false);
  }, [key]);
  return { due, done };
}

/** Our page as it last looked today, if this device has it. */
export function useLastPicture(key: string | null, shape: Shape) {
  const [found, setFound] = useState<{ of: string; url: string } | null>(null);
  const of = `${key} ${shape}`;
  useEffect(() => {
    if (!key) return;
    let url: string | null = null;
    let gone = false;
    void lastPicture(key, shape).then((u) => {
      if (gone) {
        if (u) URL.revokeObjectURL(u);
        return;
      }
      url = u;
      if (u) setFound({ of: `${key} ${shape}`, url: u });
    });
    return () => {
      gone = true;
      setFound(null);
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, shape]);
  return found?.of === of ? found.url : null;
}
