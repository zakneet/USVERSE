import { Image } from 'expo-image';
import { Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { useSharedPhotos, type SharedPhoto } from '@/features/couple/api';
import { useMediaUri } from '@/features/places/media';

export const MAX_SURPRISE_PHOTOS = 12;

function Thumb({ photo, index, onPress }: { photo: SharedPhoto; index: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { uri } = useMediaUri(photo.storage_path);
  const picked = index >= 0;
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: picked }}
      accessibilityLabel={t('letters.photoOf', { place: photo.folder.title })}
      style={{ width: '31.5%', aspectRatio: 1, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceAlt, borderWidth: picked ? 3 : 0, borderColor: colors.love }}
    >
      {uri ? <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" transition={150} /> : null}
      {picked ? (
        <View style={{ position: 'absolute', top: 6, end: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.love, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={16} color="#FFFFFF" strokeWidth={3} />
        </View>
      ) : null}
    </Tap>
  );
}

/** Chooses up to twelve photos the two of you already share, in the order they are tapped. */
export function PhotoPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const photos = useSharedPhotos();
  const list = photos.data ?? [];
  if (!photos.isPending && list.length === 0) {
    return (
      <Text variant="caption" tone="subtle">
        {t('letters.noPhotos')}
      </Text>
    );
  }
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="caption" tone="subtle">
        {t('letters.photosPicked', { count: value.length, max: MAX_SURPRISE_PHOTOS })}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {list.slice(0, 60).map((p) => {
          const index = value.indexOf(p.id);
          return (
            <Thumb
              key={p.id}
              photo={p}
              index={index}
              onPress={() => (index >= 0 ? onChange(value.filter((id) => id !== p.id)) : value.length < MAX_SURPRISE_PHOTOS ? onChange([...value, p.id]) : undefined)}
            />
          );
        })}
      </View>
    </View>
  );
}
