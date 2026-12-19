import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { SectionTitle, Sticker, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { formatNumber, todayIn } from '@/i18n/format';
import { useMediaUri } from '@/features/places/media';
import { useSession } from '@/features/session/store';
import { useStorySource } from '@/features/story/api';
import { ourNumbers } from '@/features/story/model';
import { supabase } from '@/lib/supabase';
import type { Letter } from './model';

const NUMBER_STICKER = { days: '💞', places: '📍', letters: '💌', parallel: '🌗', dates: '🥂', games: '🎲', dreams: '🌠', songs: '🎶' } as const;

function usePhotos(ids: string[]) {
  return useQuery({
    queryKey: ['surprisePhotos', ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('memory_items').select('id, storage_path').in('id', ids);
      if (error) throw error;
      const byId = new Map((data as { id: string; storage_path: string }[]).map((p) => [p.id, p.storage_path]));
      // Keep the order the writer chose; photos deleted since then are simply left out.
      return ids.map((id) => byId.get(id)).filter((p): p is string => !!p);
    },
  });
}

function Polaroid({ path, index, wide }: { path: string; index: number; wide: boolean }) {
  const { uri } = useMediaUri(path);
  const tilt = [-3, 2.5, -1.5, 3, -2.5, 1.5][index % 6];
  return (
    <Animated.View
      entering={ZoomIn.delay(150 + index * 90)
        .springify()
        .damping(14)}
      style={{
        width: wide ? '100%' : '47%',
        padding: 8,
        paddingBottom: 22,
        backgroundColor: '#FFFFFF',
        borderRadius: 6,
        transform: [{ rotate: `${tilt}deg` }],
        shadowColor: '#2B1B33',
        shadowOpacity: 0.16,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 4,
      }}
    >
      <View style={{ aspectRatio: wide ? 4 / 3 : 1, backgroundColor: '#F3EEE8', borderRadius: 2, overflow: 'hidden' }}>
        {uri ? <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" transition={200} /> : null}
      </View>
    </Animated.View>
  );
}

/** What a surprise opens onto: the chosen photos as a collage, then the couple's numbers, counted today. */
export function SurpriseReveal({ letter }: { letter: Letter }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile);
  const photos = usePhotos(letter.photos);
  const story = useStorySource();
  const numbers = story.data ? ourNumbers(story.data, todayIn(me?.timezone ?? 'UTC')) : [];
  const list = photos.data ?? [];

  return (
    <View style={{ gap: space[5] }}>
      {list.length ? (
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space[4], paddingHorizontal: 4, paddingVertical: space[2] }}
          accessibilityLabel={t('letters.collage', { count: list.length })}
        >
          {list.map((p, i) => (
            <Polaroid key={p} path={p} index={i} wide={list.length === 1 || (list.length % 2 === 1 && i === 0)} />
          ))}
        </View>
      ) : null}
      {numbers.length ? (
        <Animated.View entering={FadeInDown.delay(250)}>
          <SectionTitle title={t('letters.numbersTitle')} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
            {numbers.map((n, i) => (
              <Animated.View
                key={n.key}
                entering={ZoomIn.delay(300 + i * 80)}
                style={{ width: '47%', flexGrow: 1, padding: space[4], gap: 4, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
              >
                <Sticker emoji={NUMBER_STICKER[n.key]} size={32} />
                <Text variant="headline">{formatNumber(n.value, i18n.language)}</Text>
                <Text variant="caption" tone="muted">
                  {t(`letters.numbers.${n.key}`, { count: n.value })}
                </Text>
              </Animated.View>
            ))}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}
