import { Lock, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Chip, Sticker, Tap, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { LEVELS, type Level } from '@/features/games/model';
import { LEVEL_STICKER, useBothYes, YesToHard } from '@/features/games/ui/levels';
import { random } from '../island/map';
import type { World } from '../world';
import { CREAM, GOLD, useHud } from './glass';

/** Prizes written for each level, in `world.stake.<level>`. */
export const STAKES = 14;
const isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level);
export const stakeOf = (opts: Record<string, unknown> | undefined): Level => (isLevel(opts?.stake) ? opts.stake : 'easy');

/** What one plays for: the loser owes the winner something sweet, tender or hot. */
export function StakePicker({ value, onChange }: { value: Level; onChange: (l: Level) => void }) {
  const { t } = useTranslation();
  const both = useBothYes();
  const [ask, setAsk] = useState(false);
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="label" tone="muted">
        {t('world.stake.title')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {LEVELS.map((l) => (
          <Chip
            key={l}
            emoji={LEVEL_STICKER[l]}
            label={t(`games.level.${l}`)}
            selected={value === l && (l !== 'hard' || both)}
            onPress={() => {
              setAsk(l === 'hard' && !both);
              if (l !== 'hard' || both) onChange(l);
            }}
          />
        ))}
      </View>
      {ask && !both ? <YesToHard /> : null}
    </View>
  );
}

/** The prize itself, the same on both phones; it may be put back for another one. */
export function StakeCard({ world, won, name }: { world: World; won: boolean; name: string }) {
  const { t } = useTranslation();
  const both = useBothYes();
  const session = useHud(world, (h) => h.session);
  const swaps = useHud(world, (h) => h.swaps);
  if (!session) return null;
  const asked = stakeOf(session.opts);
  const level = asked === 'hard' && !both ? 'medium' : asked;
  const first = Math.floor(random(session.seed ^ 0x2b7e)() * STAKES);
  // Steps of five visit all of them before one returns.
  const i = (first + swaps * 5) % STAKES;
  return (
    <View
      testID="stake"
      style={{
        borderRadius: 18,
        padding: space[3],
        gap: space[2],
        backgroundColor: level === 'hard' ? 'rgba(163,34,74,0.55)' : level === 'medium' ? 'rgba(217,87,127,0.38)' : 'rgba(255,243,224,0.1)',
        borderWidth: 1,
        borderColor: 'rgba(255,214,160,0.4)',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Sticker emoji={LEVEL_STICKER[level]} size={38} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="caption" color={GOLD}>
            {won ? t('world.stake.owed', { name }) : t('world.stake.owe', { name })}
          </Text>
          <Text variant="bodyStrong" color={CREAM}>
            {t(`world.stake.${level}.${i}`)}
          </Text>
        </View>
        <Tap
          accessibilityLabel={t('games.tod.swap')}
          onPress={() => world.swap()}
          testID="stake-swap"
          style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,243,224,0.14)' }}
        >
          <RefreshCw size={18} color={CREAM} />
        </Tap>
      </View>
    </View>
  );
}

/** The level one plays for, on the invitation. */
export function StakeLine({ level }: { level: Level }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Sticker emoji={LEVEL_STICKER[level]} size={22} />
      <Text variant="caption" color={CREAM}>
        {t('world.stake.for', { level: t(`games.level.${level}`) })}
      </Text>
      {level === 'hard' ? <Lock size={12} color={CREAM} /> : null}
    </View>
  );
}
