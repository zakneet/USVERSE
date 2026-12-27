import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { Fraunces_400Regular_Italic } from '@expo-google-fonts/fraunces/400Regular_Italic';
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold';
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic/700Bold';
import { FontDisplay, loadAsync, type FontSource } from 'expo-font';

const LATIN = { DMSans_400Regular, DMSans_500Medium, DMSans_700Bold, Fraunces_400Regular_Italic, Fraunces_600SemiBold };
const ARABIC = { IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_700Bold };

/** Loads only the fonts a language is written with (the Arabic ones weigh as much as all the others together). */
export function loadFonts(lang: string) {
  const set = lang === 'ar' ? ARABIC : LATIN;
  return loadAsync(Object.fromEntries(Object.entries(set).map(([name, uri]) => [name, { uri, display: FontDisplay.SWAP } as FontSource])));
}
