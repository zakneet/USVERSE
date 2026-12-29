import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Chip } from '@/design/components';
import { space } from '@/design/tokens';

export const GOALS = [0, 11, 21] as const;
export const firstGoal = () => ({ goal: 11 });

/** One deal for a coffee, or the whole evening. */
export function CardsOptions({ value, onChange }: { value: Record<string, unknown>; onChange: (o: Record<string, unknown>) => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
      {GOALS.map((g) => (
        <Chip key={g} emoji={g === 0 ? '☕' : g === 11 ? '🃏' : '🌙'} label={t(`world.chkobba.goal.${g}`)} selected={value.goal === g} onPress={() => onChange({ ...value, goal: g })} />
      ))}
    </View>
  );
}
