import { useRouter } from 'expo-router';
import { List, Map as MapIcon, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Button, EmptyState, ErrorState, OrbitLoader, Screen, Segmented, Surface, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { useFolders, useItemCounts } from '@/features/couple/api';
import { FolderCard } from '@/features/places/FolderCard';
import { LoveMap } from '@/features/places/LoveMap';
import { formatCalendarDate } from '@/i18n/format';
import { errorKey } from '@/lib/errors';

export default function Places() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const folders = useFolders();
  const counts = useItemCounts();
  const [view, setView] = useState<'list' | 'map'>('list');
  const [selected, setSelected] = useState<string | null>(null);
  const cols = width > 900 ? 4 : width > 600 ? 3 : 2;

  const byYear = useMemo(() => {
    const groups = new Map<string, NonNullable<typeof folders.data>>();
    for (const f of folders.data ?? []) {
      const y = f.visited_on.slice(0, 4);
      groups.set(y, [...(groups.get(y) ?? []), f]);
    }
    return [...groups.entries()];
  }, [folders.data]);
  const pinnedCount = (folders.data ?? []).filter((f) => f.latitude != null).length;
  const sel = folders.data?.find((f) => f.id === selected);

  return (
    <Screen
      eyebrow={t('places.eyebrow')}
      title={t('places.title')}
      right={<Button label={t('places.new')} icon={Plus} size="sm" onPress={() => router.push('/folder/new')} testID="new-folder" />}
    >
      <Text tone="muted">{t('places.subtitle')}</Text>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'list', label: t('places.listView'), icon: List },
          { value: 'map', label: t('places.mapView', { count: pinnedCount }), icon: MapIcon },
        ]}
      />
      {folders.isLoading ? (
        <OrbitLoader label={t('common.loading')} />
      ) : folders.error ? (
        <ErrorState message={t(errorKey(folders.error))} retryLabel={t('common.retry')} onRetry={() => folders.refetch()} />
      ) : !folders.data?.length ? (
        <EmptyState art="map" title={t('places.emptyTitle')} body={t('places.emptyBody')} action={t('places.new')} onAction={() => router.push('/folder/new')} />
      ) : view === 'map' ? (
        <Animated.View entering={FadeIn} style={{ gap: space[3] }}>
          <LoveMap folders={folders.data} selectedId={selected} onSelect={setSelected} height={Math.min(height * 0.55, 520)} />
          {pinnedCount === 0 ? (
            <Text variant="caption" tone="subtle" align="center">
              {t('places.noPins')}
            </Text>
          ) : null}
          {sel ? (
            <Tap onPress={() => router.push(`/folder/${sel.id}`)} pressScale={0.98}>
              <Surface style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                <Text style={{ fontSize: 30, lineHeight: 36 }}>{sel.emoji ?? '📍'}</Text>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{sel.title}</Text>
                  <Text variant="caption" tone="muted">
                    {[sel.place_name, formatCalendarDate(sel.visited_on, i18n.language, 'medium')].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text variant="label" color={colors.love}>
                  {t('common.open')}
                </Text>
              </Surface>
            </Tap>
          ) : null}
        </Animated.View>
      ) : (
        byYear.map(([year, list]) => (
          <View key={year} style={{ gap: space[3] }}>
            <Text variant="headline">{year}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
              {list.map((f, i) => (
                <View key={f.id} style={{ width: `${100 / cols - 3}%`, flexGrow: 1, maxWidth: `${100 / cols}%` }}>
                  <FolderCard
                    folder={f}
                    index={i}
                    count={counts.data?.get(f.id)?.total ?? 0}
                    cover={counts.data?.get(f.id)?.cover}
                    onPress={() => router.push(`/folder/${f.id}`)}
                  />
                </View>
              ))}
            </View>
          </View>
        ))
      )}
    </Screen>
  );
}
