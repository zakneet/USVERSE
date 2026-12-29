import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Chip, Sticker, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { LEVELS } from '@/features/games/model';
import { LEVEL_STICKER, useBothYes, YesToHard } from '@/features/games/ui/levels';
import { levelIn, type Way, wayOf, WAYS } from './rules';

const FACE: Record<Way, string> = { free: '🎨', guess: '🔎', halves: '🧩' };

/** Paint freely, guess what the other one draws, or draw a half each. */
export function DrawOptions({ value, onChange }: { value: Record<string, unknown>; onChange: (o: Record<string, unknown>) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const both = useBothYes();
  const [ask, setAsk] = useState(false);
  const way = wayOf(value);
  const level = levelIn(value);
  return (
    <View style={{ gap: space[2] }}>
      {WAYS.map((w) => (
        <Tap
          key={w}
          accessibilityLabel={`${t(`world.draw.way.${w}.name`)}. ${t(`world.draw.way.${w}.about`)}`}
          accessibilityState={{ selected: way === w }}
          onPress={() => onChange({ ...value, way: w })}
          testID={`way-${w}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[3],
            paddingHorizontal: space[3],
            paddingVertical: space[2],
            borderRadius: radius.md,
            borderWidth: 1.5,
            borderColor: way === w ? colors.love : colors.border,
            backgroundColor: way === w ? colors.surfaceAlt : colors.surface,
          }}
        >
          <Sticker emoji={FACE[w]} size={30} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{t(`world.draw.way.${w}.name`)}</Text>
            <Text variant="caption" tone="muted">
              {t(`world.draw.way.${w}.about`)}
            </Text>
          </View>
        </Tap>
      ))}
      {way === 'guess' ? (
        <View style={{ gap: space[2] }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            {LEVELS.map((l) => (
              <Chip
                key={l}
                emoji={LEVEL_STICKER[l]}
                label={t(`games.level.${l}`)}
                selected={level === l && (l !== 'hard' || both)}
                onPress={() => {
                  setAsk(l === 'hard' && !both);
                  if (l !== 'hard' || both) onChange({ ...value, level: l });
                }}
              />
            ))}
          </View>
          {ask && !both ? <YesToHard /> : null}
        </View>
      ) : null}
    </View>
  );
}
