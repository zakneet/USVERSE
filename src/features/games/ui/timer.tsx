import { Timer } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Button, haptic, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { gradients, space } from '@/design/tokens';
import { latest } from '../logic';
import { playCue } from '../sound';
import type { GameApi } from '../useGame';

const R = 52;
const AROUND = 2 * Math.PI * R;

/** A dare against the clock. It runs on both phones at once: whoever is ready starts it. */
export function DareTimer({ api, seconds }: { api: GameApi; seconds: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const start = latest<{ s: number }>(api.moves as never, s.round, 'timer');
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const seen = useRef<string | null>(null);

  useEffect(() => {
    if (!start || seen.current === start.id) return;
    seen.current = start.id;
    // A phone that comes back later does not replay an old countdown.
    if (Date.now() - Date.parse(start.created_at) > (seconds + 5) * 1000) return setLeft(0);
    const end = Date.now() + seconds * 1000;
    let shown = seconds + 1;
    const id = setInterval(() => {
      const ms = Math.max(0, end - Date.now());
      const n = Math.ceil(ms / 1000);
      if (n !== shown && n <= 3 && n > 0) haptic('light');
      shown = n;
      setLeft(ms / 1000);
      if (ms > 0) return;
      clearInterval(id);
      playCue('win');
      haptic('success');
    }, 100);
    return () => clearInterval(id);
  }, [start, seconds]);

  const running = left !== null && left > 0;
  return (
    <View style={{ alignItems: 'center', gap: space[2] }}>
      {left !== null ? (
        <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }} accessibilityLiveRegion="polite">
          <Svg width={120} height={120} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
            <Circle cx={60} cy={60} r={R} stroke={colors.border} strokeWidth={9} fill="none" />
            <Circle cx={60} cy={60} r={R} stroke={gradients.love[1]} strokeWidth={9} strokeLinecap="round" fill="none" strokeDasharray={`${AROUND}`} strokeDashoffset={AROUND * (1 - left / seconds)} />
          </Svg>
          <Text variant="hero">{Math.ceil(left)}</Text>
        </View>
      ) : null}
      {running ? null : (
        <Button
          label={t(left === null ? 'games.tod.timer' : 'games.tod.timerAgain', { n: seconds })}
          icon={Timer}
          variant="soft"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            await api.play('timer', { s: seconds });
            setBusy(false);
          }}
          testID="tod-timer"
        />
      )}
    </View>
  );
}
