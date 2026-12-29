import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import type { Opts } from '../kitchen/Options';
import { daily } from '../match';
import { starsOf, times } from './best';
import { RANKS } from './rules';

/** The first tower that has not been left yet. */
export function firstRank(): Opts {
  const all = times();
  return { rank: (RANKS.find((r) => !starsOf(all, r.id)) ?? RANKS[RANKS.length - 1]).id };
}

/** How many locks, or the tower of the day. */
export function EscapeOptions({ value, onChange }: { value: Opts; onChange: (o: Opts) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [all] = useState(times);
  const box = (on: boolean) => ({ borderRadius: radius.md, borderWidth: 1.5, borderColor: on ? colors.love : colors.border, backgroundColor: on ? colors.surfaceAlt : colors.surface });
  return (
    <View style={{ gap: space[2] }}>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        {RANKS.map((r) => {
          const stars = starsOf(all, r.id);
          const on = !value.daily && value.rank === r.id;
          const name = t(`world.escape.rank.${r.id}`);
          const locks = t('world.escape.locks', { count: r.locks });
          return (
            <Tap
              key={r.id}
              accessibilityLabel={`${name}, ${locks}. ${t('world.stars', { count: stars })}`}
              accessibilityState={{ selected: on }}
              onPress={() => onChange({ rank: r.id })}
              testID={`rank-${r.id}`}
              style={{ ...box(on), flex: 1, paddingVertical: space[2], paddingHorizontal: 4, alignItems: 'center' }}
            >
              <Text variant="bodyStrong" numberOfLines={1}>
                {name}
              </Text>
              <Text variant="caption" tone="muted">
                {locks}
              </Text>
              <Text variant="caption" color={stars ? '#C98412' : colors.textMuted}>
                {'★'.repeat(stars) + '☆'.repeat(3 - stars)}
              </Text>
            </Tap>
          );
        })}
      </View>
      <Tap
        accessibilityLabel={t('world.escape.daily')}
        accessibilityState={{ selected: !!value.daily }}
        onPress={() => onChange({ rank: 'adventurer', daily: true, seed: daily('escape') })}
        testID="rank-daily"
        style={{ ...box(!!value.daily), paddingHorizontal: space[3], paddingVertical: space[2] }}
      >
        <Text variant="bodyStrong">🔥 {t('world.escape.daily')}</Text>
        <Text variant="caption" tone="muted">
          {t('world.escape.dailyAbout')}
        </Text>
      </Tap>
    </View>
  );
}
