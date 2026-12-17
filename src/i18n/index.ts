import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { I18nManager, Platform } from 'react-native';
import { initReactI18next } from 'react-i18next';
import ar from './locales/ar.json';
import en from './locales/en.json';
import fr from './locales/fr.json';

/**
 * Languages. To add one (es, pt, de, it, ja, ko, ...): drop a JSON file with
 * the same keys next to en.json and register it here. The key-parity test
 * fails until every key is translated.
 */
export const LANGUAGES = {
  en: { name: 'English', dir: 'ltr' as const, resources: en },
  fr: { name: 'Français', dir: 'ltr' as const, resources: fr },
  ar: { name: 'العربية', dir: 'rtl' as const, resources: ar },
};
export type Lang = keyof typeof LANGUAGES;
export const LANG_CODES = Object.keys(LANGUAGES) as Lang[];
const STORAGE_KEY = 'usverse.lang';

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && v in LANGUAGES;
export const isRTL = (lang: string) => (isLang(lang) ? LANGUAGES[lang].dir === 'rtl' : false);

export function deviceLanguage(): Lang {
  for (const l of getLocales()) if (isLang(l.languageCode)) return l.languageCode;
  return 'en';
}

/** The device region's currency (ISO 4217), for budgets. */
export function deviceCurrency(): string {
  for (const l of getLocales()) if (l.currencyCode && /^[A-Z]{3}$/.test(l.currencyCode)) return l.currencyCode;
  return 'EUR';
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

void i18n
  .use(initReactI18next)
  .init({
    resources: Object.fromEntries(LANG_CODES.map((l) => [l, { translation: LANGUAGES[l].resources }])),
    lng: deviceLanguage(),
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
  });

function applyDirection(lang: Lang) {
  const rtl = isRTL(lang);
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
      document.documentElement.lang = lang;
    }
    return;
  }
  // Native: our root view already lays out with `direction`; this keeps
  // system UI (navigation gestures, keyboards) consistent from next launch.
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl);
}

export async function restoreLanguage() {
  const saved = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  const lang = isLang(saved) ? saved : deviceLanguage();
  await i18n.changeLanguage(lang);
  applyDirection(lang);
  return lang;
}

export async function setLanguage(lang: Lang) {
  await AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => undefined);
  await i18n.changeLanguage(lang);
  applyDirection(lang);
}

export default i18n;
