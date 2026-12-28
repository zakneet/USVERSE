import '@/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OrbitLoader, ToastHost } from '@/design/components';
import { ThemeProvider, useTheme } from '@/design/theme';
import { CoupleLive } from '@/features/couple/CoupleLive';
import { purgeMyOrphanedMedia } from '@/features/places/media';
import { useSession } from '@/features/session/store';
import { loadFonts } from '@/design/fonts';
import i18n, { restoreLanguage } from '@/i18n';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2, refetchOnWindowFocus: false } } });

export default function RootLayout() {
  // The web shows text at once and swaps the font in; phones keep the splash screen until fonts are ready.
  const [fontsReady, setFontsReady] = useState(Platform.OS === 'web');
  const [langReady, setLangReady] = useState(false);
  const init = useSession((s) => s.init);
  const accent = useSession((s) => s.profile?.accent);

  useEffect(() => {
    void restoreLanguage()
      .catch(() => undefined)
      .then(() => {
        setLangReady(true);
        return loadFonts(i18n.language);
      })
      .catch(() => undefined)
      .finally(() => setFontsReady(true));
    // Choosing Arabic later brings its fonts.
    const onLanguage = (lang: string) => void loadFonts(lang).catch(() => undefined);
    i18n.on('languageChanged', onLanguage);
    void init();
    return () => i18n.off('languageChanged', onLanguage);
  }, [init]);

  const ready = fontsReady && langReady;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider accent={accent}>
            <Root />
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const { colors, dark, rtl } = useTheme();
  const status = useSession((s) => s.status);
  const userId = useSession((s) => s.session?.user.id);
  const linked = status === 'ready' || status === 'needsPair';
  useEffect(() => {
    // Each device tidies up its own uploads that lost their memory row.
    if (linked && userId) void purgeMyOrphanedMedia().catch(() => undefined);
  }, [linked, userId]);
  useEffect(() => {
    // The page behind the app shows under the browser bars and the phone's gesture area: keep it in the theme's colour.
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.backgroundColor = colors.bg;
    document.body.style.backgroundColor = colors.bg;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', colors.bg));
  }, [colors.bg]);
  const top = useSegments()[0] as string | undefined;
  const onboarding = status === 'needsProfile' || status === 'needsPair';
  useEffect(() => {
    // Opening the app mid-onboarding starts on the home route, which the guards hide: send them to their step.
    if (onboarding && top !== '(onboarding)' && top !== 'settings') router.replace('/(onboarding)');
  }, [onboarding, top]);
  if (status === 'booting') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <OrbitLoader />
      </View>
    );
  }
  return (
    // `dir` tells React Native Web how to resolve start/end styles; native platforms use the style.
    <View {...({ dir: rtl ? 'rtl' : 'ltr' } as object)} style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr', backgroundColor: colors.bg }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade_from_bottom' }}>
        <Stack.Protected guard={status === 'unconfigured' || status === 'error'}>
          <Stack.Screen name="setup" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'signedOut'}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'needsProfile' || status === 'needsPair'}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'ready'}>
          <Stack.Screen name="(app)" />
          <Stack.Screen name="folder/[id]" />
          <Stack.Screen name="folder/new" options={{ presentation: 'modal' }} />
          <Stack.Screen name="house/[id]" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="game/[id]" />
          <Stack.Screen name="island" options={{ animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="letters/index" />
          <Stack.Screen name="letters/[id]" />
          <Stack.Screen name="letters/write" options={{ presentation: 'modal' }} />
          <Stack.Screen name="parallel" />
          <Stack.Screen name="dates/index" />
          <Stack.Screen name="dates/plan" options={{ presentation: 'modal' }} />
          <Stack.Screen name="future/index" />
          <Stack.Screen name="future/[id]" />
          <Stack.Screen name="future/edit" options={{ presentation: 'modal' }} />
          <Stack.Screen name="story" />
          <Stack.Screen name="songs" />
          <Stack.Screen name="love" />
          <Stack.Screen name="games/cards" />
          <Stack.Screen name="games/history" />
          <Stack.Screen name="checkin" options={{ presentation: 'modal' }} />
          <Stack.Screen name="settings/reminders" />
          <Stack.Screen name="settings/notifications" />
          <Stack.Screen name="settings/profile" />
          <Stack.Screen name="settings/notes" />
        </Stack.Protected>
        <Stack.Protected guard={linked}>
          <Stack.Screen name="settings/privacy" />
        </Stack.Protected>
      </Stack>
      {status === 'ready' ? <CoupleLive /> : null}
      <ToastHost />
    </View>
  );
}
