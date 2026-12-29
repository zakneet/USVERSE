import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Chip, Sticker, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { times } from './best';
import { flown, keyOf, type Pick, pickOf, starsFor } from './setup';
import { COURSES } from './track';

const FACE = { tour: '🌅', roofs: '🏡', needles: '🌆' } as const;

/** Which way to fly: three courses, both ways round, and the one of the day. */
export function RaceOptions({ value, onChange }: { value: Record<string, unknown>; onChange: (o: Record<string, unknown>) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [all] = useState(times);
  const pick = pickOf(value);
  const best = (p: Pick) => all[keyOf(p)] ?? null;
  const box = (on: boolean) => ({ borderRadius: radius.md, borderWidth: 1.5, borderColor: on ? colors.love : colors.border, backgroundColor: on ? colors.surfaceAlt : colors.surface });
  const today = best({ course: 'daily', back: false });
  return (
    <View style={{ gap: space[2] }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {COURSES.map((c) => {
          const time = best({ course: c.id, back: pick.back });
          const stars = starsFor(c, time);
          const on = pick.course === c.id;
          return (
            <Tap
              key={c.id}
              accessibilityLabel={`${t(`world.race.course.${c.id}`)}. ${t('world.stars', { count: stars })}`}
              accessibilityState={{ selected: on }}
              onPress={() => onChange({ course: c.id, back: pick.back })}
              testID={`course-${c.id}`}
              style={{ ...box(on), flexBasis: 92, flexGrow: 1, paddingVertical: space[2], paddingHorizontal: 4, alignItems: 'center', gap: 2 }}
            >
              <Sticker emoji={FACE[c.id]} size={30} />
              <Text variant="label" align="center">
                {t(`world.race.course.${c.id}`)}
              </Text>
              <Text variant="caption" color={stars ? '#C98412' : colors.textMuted}>
                {'★'.repeat(stars) + '☆'.repeat(3 - stars)}
              </Text>
              <Text variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
                {time === null ? '–' : flown(time)}
              </Text>
            </Tap>
          );
        })}
      </View>
      {pick.course === 'daily' ? null : (
        <View style={{ flexDirection: 'row' }}>
          <Chip label={`🔄 ${t('world.race.back')}`} selected={pick.back} onPress={() => onChange({ course: pick.course, back: !pick.back })} />
        </View>
      )}
      <Tap
        accessibilityLabel={t('world.race.daily')}
        accessibilityState={{ selected: pick.course === 'daily' }}
        onPress={() => onChange({ course: 'daily' })}
        testID="course-daily"
        style={{ ...box(pick.course === 'daily'), paddingHorizontal: space[3], paddingVertical: space[2] }}
      >
        <Text variant="bodyStrong">🔥 {t('world.race.daily')}</Text>
        <Text variant="caption" tone="muted">
          {t('world.race.dailyAbout')}
          {today === null ? '' : ` · ${flown(today)}`}
        </Text>
      </Tap>
    </View>
  );
}
