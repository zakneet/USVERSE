import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { EmptyState } from '@/design/components';
import { useTheme } from '@/design/theme';

/** The 3D world is drawn by the browser; the phone apps say so instead of showing an empty screen. */
export function WorldScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
      <EmptyState sticker="🏝️" title={t('world.webTitle')} body={t('world.webBody')} action={t('common.back')} onAction={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </View>
  );
}
