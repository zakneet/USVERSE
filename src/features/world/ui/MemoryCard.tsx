import { useRouter } from 'expo-router';
import { Images, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { formatCalendarDate } from '@/i18n/format';
import type { World } from '../world';
import { CREAM, GOLD, Plate, Round } from './glass';

/** Under a photo we stepped up to: when and where it was, and the way to the others. */
export function MemoryCard({ world, index }: { world: World; index: number }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const p = world.setup.places[index];
  if (!p) return null;
  const about = [p.day ? formatCalendarDate(p.day, i18n.language, 'long') : null, p.where].filter(Boolean).join(' · ');
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'flex-end' }}>
      <Animated.View entering={FadeInDown.delay(260).duration(300)} exiting={FadeOut.duration(120)} style={{ marginBottom: insets.bottom + space[4], width: Math.min(440, width - 2 * space[4]) }}>
        <Plate style={{ borderRadius: 26, padding: space[4], gap: space[3], backgroundColor: 'rgba(34,18,30,0.82)' }} testID="memory-card">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="subhead" color={CREAM} numberOfLines={2}>
                {p.title}
              </Text>
              {about ? (
                <Text variant="caption" color={GOLD}>
                  {about}
                </Text>
              ) : null}
            </View>
            <Round icon={X} label={t('common.close')} size={44} onPress={() => world.island?.gazeAt(null)} testID="memory-close" />
          </View>
          <Button label={p.photos ? t('world.memory.open', { count: p.photos }) : t('world.memory.add')} icon={Images} onPress={() => router.push(`/folder/${p.id}`)} testID="memory-open" />
        </Plate>
      </Animated.View>
    </View>
  );
}
