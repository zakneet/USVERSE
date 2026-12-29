import { useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, type ScrollViewInstance, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/design/components';
import { PageBody } from '@/design/page';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { Front } from '@/features/home/Front';
import { CloseToHeart, ComingUp, IslandLevel, LettersCard, LoveRow, MomentCard, ParallelDayCard, PlanTogether, StoryCard, WeatherPair, YourTurn } from '@/features/home/sections';
import { useSession } from '@/features/session/store';
import { formatCalendarDate, hourIn, partOfDay, todayIn } from '@/i18n/format';

/** Our island fills the first page; what is new today lies one swipe below. */
export default function Home() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const qc = useQueryClient();
  const me = useSession((s) => s.profile)!;
  const reload = useSession((s) => s.reload);
  const [refreshing, setRefreshing] = useState(false);
  const [inSight, setInSight] = useState(true);
  const page = useRef<ScrollViewInstance>(null);

  async function refresh() {
    setRefreshing(true);
    await Promise.all([reload(), qc.invalidateQueries()]);
    setRefreshing(false);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        ref={page}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={100}
        onScroll={(e) => setInSight(e.nativeEvent.contentOffset.y < height * 0.6)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.love} />}
      >
        <Front width={width} height={height} focused={focused} inSight={inSight} onMore={() => page.current?.scrollTo({ y: height - insets.top - space[4], animated: !reduced })} />
        <PageBody>
          <View>
            <Text variant="title" accessibilityRole="header">
              {t(`home.greeting.${partOfDay(hourIn(me.timezone))}`, { name: me.nickname || me.display_name })}
            </Text>
            <Text variant="caption" tone="muted">
              {formatCalendarDate(todayIn(me.timezone), i18n.language, 'long')}
            </Text>
          </View>
          <MomentCard />
          <YourTurn />
          <LoveRow />
          <ParallelDayCard />
          <LettersCard />
          <WeatherPair />
          <CloseToHeart />
          <PlanTogether />
          <ComingUp />
          <StoryCard />
          <IslandLevel />
        </PageBody>
      </ScrollView>
    </View>
  );
}
