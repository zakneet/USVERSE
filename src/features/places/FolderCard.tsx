import { Image } from 'expo-image';
import { Lock, MapPin } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { elevation, radius, space } from '@/design/tokens';
import { formatCalendarDate } from '@/i18n/format';
import type { MemoryFolder } from '@/lib/types';
import { useMediaUri } from './media';

export const FOLDER_TINTS = ['#EFEAFF', '#FFEDE5', '#E3F7EF', '#E6F0FF', '#FDE8EE', '#FFF4DA'];

/** A folder looks like a little polaroid stack: cover photo, emoji sticker, date stamp. */
export function FolderCard({ folder, count, cover, onPress, index = 0 }: { folder: MemoryFolder; count: number; cover?: string | null; onPress: () => void; index?: number }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { uri } = useMediaUri(cover);
  const tint = folder.tint ?? FOLDER_TINTS[index % FOLDER_TINTS.length];
  return (
    <Tap onPress={onPress} pressScale={0.97} accessibilityLabel={`${folder.title}, ${t('places.count', { count })}`} style={{ flex: 1 }}>
      <View style={[{ borderRadius: radius.lg, backgroundColor: colors.memoryPaper, padding: space[2], shadowColor: colors.shadow }, elevation.soft]}>
        <View style={{ aspectRatio: 1, borderRadius: radius.md, backgroundColor: tint, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          {uri ? <Image source={{ uri }} style={{ position: 'absolute', inset: 0 }} contentFit="cover" transition={250} /> : null}
          {!uri ? <Text style={{ fontSize: 44, lineHeight: 52 }}>{folder.emoji ?? '📍'}</Text> : null}
          {uri ? (
            <View style={{ position: 'absolute', top: 8, left: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFFEE', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 18, lineHeight: 22 }}>{folder.emoji ?? '📍'}</Text>
            </View>
          ) : null}
          {folder.is_private ? (
            <View style={{ position: 'absolute', top: 8, right: 8, padding: 6, borderRadius: 12, backgroundColor: '#22152ACC' }}>
              <Lock size={12} color="#FFF" />
            </View>
          ) : null}
        </View>
        <View style={{ paddingHorizontal: space[1], paddingTop: space[2], paddingBottom: space[1], gap: 2 }}>
          <Text variant="bodyStrong" color={colors.memoryInk} numberOfLines={1}>
            {folder.title}
          </Text>
          {folder.place_name ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <MapPin size={12} color={colors.textSubtle} />
              <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                {folder.place_name}
              </Text>
            </View>
          ) : null}
          <Text variant="caption" tone="subtle">
            {formatCalendarDate(folder.visited_on, i18n.language, 'medium')} · {t('places.count', { count })}
          </Text>
        </View>
      </View>
    </Tap>
  );
}
