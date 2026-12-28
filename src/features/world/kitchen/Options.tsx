import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { daily } from '../match';
import { bests, starsOf } from './best';
import { SHIFTS } from './shifts';

export type Opts = Record<string, unknown>;
/** The first evening without three stars that is already open. */
export function firstShift(): Opts {
  const all = bests();
  const i = SHIFTS.findIndex((s) => !starsOf(all, s.id));
  return { shift: SHIFTS[i < 0 ? SHIFTS.length - 1 : i].id };
}

/** Which evening to cook: each opens with a star in the one before. */
export function KitchenOptions({ value, onChange }: { value: Opts; onChange: (o: Opts) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [all] = useState(bests);
  const special = value.shift === 'daily';
  const box = (on: boolean) => ({ borderRadius: radius.md, borderWidth: 1.5, borderColor: on ? colors.love : colors.border, backgroundColor: on ? colors.surfaceAlt : colors.surface });
  return (
    <View style={{ gap: space[2] }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {SHIFTS.map((s, i) => {
          const open = i === 0 || starsOf(all, SHIFTS[i - 1].id) > 0;
          const stars = starsOf(all, s.id);
          const label = t('world.kitchen.shift', { n: i + 1 });
          return (
            <Tap
              key={s.id}
              disabled={!open}
              accessibilityLabel={`${label}. ${open ? t('world.stars', { count: stars }) : t('world.kitchen.locked', { n: i })}`}
              accessibilityState={{ selected: value.shift === s.id, disabled: !open }}
              onPress={() => onChange({ shift: s.id })}
              testID={`shift-${s.id}`}
              style={{ ...box(value.shift === s.id), width: 62, paddingVertical: 6, alignItems: 'center', opacity: open ? 1 : 0.45 }}
            >
              <Text variant="bodyStrong">{open ? String(i + 1) : '🔒'}</Text>
              <Text variant="caption" color={stars ? '#C98412' : colors.textMuted}>
                {'★'.repeat(stars) + '☆'.repeat(3 - stars)}
              </Text>
            </Tap>
          );
        })}
      </View>
      <Tap
        accessibilityLabel={t('world.kitchen.daily')}
        accessibilityState={{ selected: special }}
        onPress={() => onChange({ shift: 'daily', seed: daily('kitchen') })}
        testID="shift-daily"
        style={{ ...box(special), paddingHorizontal: space[3], paddingVertical: space[2] }}
      >
        <Text variant="bodyStrong">🔥 {t('world.kitchen.daily')}</Text>
        <Text variant="caption" tone="muted">
          {t('world.kitchen.dailyAbout')}
        </Text>
      </Tap>
    </View>
  );
}
