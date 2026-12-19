import { useRouter } from 'expo-router';
import { Languages } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop, Button, Chip, FloatingSticker, Sheet, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { Universe } from '@/features/universe/Universe';
import { LANG_CODES, LANGUAGES, setLanguage } from '@/i18n';

export default function Welcome() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [langOpen, setLangOpen] = useState(false);
  const w = Math.min(width - space[5] * 2, 520);
  const h = Math.min(height * 0.48, w * 1.05);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + space[3], paddingBottom: insets.bottom + space[5] }}>
      <Backdrop />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space[5] }}>
        <Text variant="subhead" style={{ letterSpacing: 3 }}>
          {t('brand.name')}
        </Text>
        <Chip label={LANGUAGES[i18n.language as keyof typeof LANGUAGES]?.name ?? 'English'} icon={Languages} onPress={() => setLangOpen(true)} />
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[6], paddingHorizontal: space[5] }}>
        <Animated.View entering={FadeInUp.duration(700)}>
          <Universe width={w} height={h} level={8} label={t('welcome.universeLabel')} />
          <View pointerEvents="none" style={{ position: 'absolute', top: -18, start: -6 }}>
            <FloatingSticker emoji="💞" size={64} />
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', top: h * 0.3, end: -10 }}>
            <FloatingSticker emoji="✨" size={48} delay={500} />
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', bottom: -16, end: w * 0.18 }}>
            <FloatingSticker emoji="💌" size={56} delay={900} />
          </View>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(200).duration(600)} style={{ gap: space[2], maxWidth: 520, width: '100%' }}>
          <Text variant="hero" align="center">
            {t('welcome.title')}
          </Text>
          <Text tone="muted" align="center">
            {t('welcome.subtitle')}
          </Text>
        </Animated.View>
      </View>
      <Animated.View entering={FadeInDown.delay(400).duration(600)} style={{ gap: space[3], paddingHorizontal: space[5], width: '100%', maxWidth: 520, alignSelf: 'center' }}>
        <Button label={t('welcome.start')} size="lg" full onPress={() => router.push('/(auth)/sign-up')} testID="start" />
        <Button label={t('welcome.haveAccount')} variant="ghost" full onPress={() => router.push('/(auth)/sign-in')} testID="go-sign-in" />
      </Animated.View>
      <Sheet open={langOpen} onClose={() => setLangOpen(false)} title={t('settings.language')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {LANG_CODES.map((l) => (
            <Chip
              key={l}
              label={LANGUAGES[l].name}
              selected={i18n.language === l}
              onPress={() => {
                void setLanguage(l);
                setLangOpen(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </View>
  );
}
