import { Download, X } from 'lucide-react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Button, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { elevation, radius, space } from '@/design/tokens';
import { errorKey } from '@/lib/errors';
import { shareUri } from '@/lib/shareFile';
import { usePhoto } from '../../scene/photo';

/**
 * Covers the 3D view while a realistic photo develops (touches would move the
 * camera and restart it), then shows the photo with Save and Close.
 */
export function PhotoOverlay({ active, fileName }: { active: boolean; fileName: string }) {
  const { t } = useTranslation();
  const { colors, accent } = useTheme();
  const { status, progress, url, close } = usePhoto();

  // Leaving the 3D view stops the photo.
  useEffect(() => {
    if (!active && usePhoto.getState().status !== 'idle') usePhoto.getState().close();
  }, [active]);
  useEffect(() => {
    if (status !== 'failed') return;
    toast({ title: t('house.photo.failed'), tone: 'danger' });
    close();
  }, [status, close, t]);
  // Don't keep a finished photo around after leaving the house.
  useEffect(() => () => usePhoto.getState().close(), []);

  if (status === 'rendering') {
    const percent = Math.round(progress * 100);
    return (
      <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, justifyContent: 'flex-end', alignItems: 'center', padding: space[4] }} accessibilityViewIsModal>
        <Animated.View
          entering={FadeInDown}
          style={[{ width: '100%', maxWidth: 420, gap: space[2], padding: space[4], borderRadius: radius.lg, backgroundColor: colors.studioPanel }, elevation.floating]}
          accessibilityLiveRegion="polite"
        >
          <Text variant="label">{t('house.photo.rendering', { percent })}</Text>
          <View
            style={{ height: 6, borderRadius: radius.pill, backgroundColor: colors.studioLine, overflow: 'hidden' }}
            accessibilityRole="progressbar"
            accessibilityLabel={t('house.photo.title')}
            accessibilityValue={{ min: 0, max: 100, now: percent }}
          >
            <View style={{ width: `${percent}%`, height: '100%', borderRadius: radius.pill, backgroundColor: accent.base }} />
          </View>
          <Text variant="caption" tone="muted">
            {t('house.photo.keepOpen')}
          </Text>
          <Button label={t('common.cancel')} icon={X} size="sm" variant="secondary" onPress={close} testID="photo-cancel" />
        </Animated.View>
      </View>
    );
  }

  if (status === 'done' && url) {
    return (
      <Animated.View
        entering={FadeIn}
        style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: 'rgba(20,14,26,0.94)', padding: space[4], gap: space[3], justifyContent: 'center' }}
        accessibilityViewIsModal
      >
        <Image source={{ uri: url }} resizeMode="contain" style={{ flex: 1, borderRadius: radius.md }} accessibilityLabel={t('house.photo.result')} testID="photo-result" />
        <View style={{ flexDirection: 'row', gap: space[2], justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button
            label={t('house.photo.save')}
            icon={Download}
            onPress={() => {
              shareUri(url, `${fileName}.jpg`, 'image/jpeg', t('house.photo.title')).catch((e) => toast({ title: t(errorKey(e)), tone: 'danger' }));
            }}
            testID="photo-save"
          />
          <Button label={t('common.close')} icon={X} variant="secondary" onPress={close} testID="photo-close" />
        </View>
      </Animated.View>
    );
  }
  return null;
}
