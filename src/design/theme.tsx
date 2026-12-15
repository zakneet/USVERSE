import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'react-native';
import { isRTL } from '@/i18n';
import { accents, darkColors, lightColors, type AccentName, type ColorTokens } from './tokens';

export type SchemePref = 'system' | 'light' | 'dark';

type ThemeValue = {
  colors: ColorTokens;
  dark: boolean;
  pref: SchemePref;
  setPref: (p: SchemePref) => void;
  rtl: boolean;
  lang: string;
  /** Accent of the signed-in person (personal spaces). */
  accent: (typeof accents)[AccentName];
};

const ThemeContext = createContext<ThemeValue | null>(null);
const KEY = 'usverse.scheme';

export function ThemeProvider({ children, accent = 'lavender' }: { children: ReactNode; accent?: AccentName }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<SchemePref>('system');
  const { i18n } = useTranslation();

  useEffect(() => {
    void AsyncStorage.getItem(KEY).then((v) => {
      if (v === 'light' || v === 'dark' || v === 'system') setPrefState(v);
    });
  }, []);

  const setPref = useCallback((p: SchemePref) => {
    setPrefState(p);
    void AsyncStorage.setItem(KEY, p);
  }, []);

  const dark = pref === 'system' ? system === 'dark' : pref === 'dark';
  const value = useMemo<ThemeValue>(
    () => ({
      colors: dark ? darkColors : lightColors,
      dark,
      pref,
      setPref,
      rtl: isRTL(i18n.language),
      lang: i18n.language,
      accent: accents[accent] ?? accents.lavender,
    }),
    [dark, pref, setPref, i18n.language, accent],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme outside ThemeProvider');
  return ctx;
}

/** Accent tokens for any person (partner avatars, presence colours...). */
export const accentOf = (name: string | null | undefined) => accents[(name as AccentName) ?? 'lavender'] ?? accents.lavender;
