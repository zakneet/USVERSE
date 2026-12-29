import { Eraser, Lock, Undo2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Svg, { Path, Rect } from 'react-native-svg';
import { Button, IconButton, Tap, Text } from '@/design/components';
import { useLying } from '@/design/page';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { phaseOf, revealed, simplifyStroke, strokePath, type Doodle } from '../logic';
import { card, cardText, type GameMove } from '../model';
import type { GameApi } from '../useGame';
import { Split, useBoardWidth } from './frame';
import { NextButton, PromptCard, RevealPair, WaitingCard } from './kit';

const INKS = ['#2B1A22', '#E5718F', '#7B61D9', '#3E9C7A', '#3D6FD9', '#F2A33A'];
const GRID = 1000;
/** Doodles are always drawn on light paper so they look the same on both phones, whatever the theme. */
const PAPER = '#FFF8EE';

/** Renders a doodle at any size from its 0…1000 grid. */
export function DoodleView({ doodle, size }: { doodle: Doodle; size: number }) {
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`}>
      <Rect x={0} y={0} width={GRID} height={GRID} fill={PAPER} rx={40} />
      {doodle.strokes.map((s, i) => (
        <Path key={i} d={strokePath(s)} stroke={doodle.colors[i] ?? INKS[0]} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      ))}
    </Svg>
  );
}

/** On phone browsers a finger on the pad draws instead of scrolling the page. */
const NO_SCROLL = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' } as object) : null;

function DrawPad({ size, value, onChange, ink }: { size: number; value: Doodle; onChange: (d: Doodle) => void; ink: string }) {
  const { colors } = useTheme();
  const [live, setLive] = useState<number[] | null>(null);
  const pts = useRef<number[]>([]);
  const clamp = (v: number) => Math.max(0, Math.min(GRID, Math.round((v / size) * GRID)));
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    maxPointers: 1,
    onBegin: (e) => {
      pts.current = [clamp(e.x), clamp(e.y)];
      setLive(pts.current);
    },
    onUpdate: (e) => {
      const x = clamp(e.x);
      const y = clamp(e.y);
      const p = pts.current;
      if (p[p.length - 2] === x && p[p.length - 1] === y) return;
      pts.current = [...p, x, y];
      setLive(pts.current);
    },
    onFinalize: () => {
      const s = simplifyStroke(pts.current);
      pts.current = [];
      setLive(null);
      if (s.length >= 2 && value.strokes.length < 300) onChange({ strokes: [...value.strokes, s], colors: [...value.colors, ink] });
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View testID="doodle-pad" style={[{ width: size, height: size, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }, NO_SCROLL]}>
        <DoodleView doodle={value} size={size} />
        {live ? (
          <Svg width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`} style={{ position: 'absolute' }} pointerEvents="none">
            <Path d={strokePath(live)} stroke={ink} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        ) : null}
      </View>
    </GestureDetector>
  );
}

export function DoodleGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const c = card(s, 'doodle');
  const phase = phaseOf(s, api.answered, api.me.id, 'drawing');
  const [doodle, setDoodle] = useState<Doodle>({ strokes: [], colors: [] });
  const [ink, setInk] = useState(INKS[0]);
  const [busy, setBusy] = useState(false);
  const size = useBoardWidth();
  const lying = useLying();
  const p = phase === 'reveal' ? revealed<Doodle>(api.moves as GameMove<Doodle>[], s.round, 'drawing', api.me.id) : null;
  const half = lying ? 200 : (size - space[3]) / 2 - space[4] * 2;
  const tools =
    phase === 'answer' ? (
      <View style={{ gap: space[3], alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: lying ? 4 : space[2] }}>
          {INKS.map((k) => (
            <Tap
              key={k}
              onPress={() => setInk(k)}
              accessibilityLabel={t('games.doodle.color')}
              accessibilityState={{ selected: ink === k }}
              style={{ width: lying ? 30 : 34, height: lying ? 30 : 34, borderRadius: 17, backgroundColor: k, borderWidth: ink === k ? 3 : 0, borderColor: colors.text }}
            />
          ))}
          <IconButton
            icon={Undo2}
            label={t('games.doodle.undo')}
            tone="plain"
            disabled={!doodle.strokes.length}
            onPress={() => setDoodle({ strokes: doodle.strokes.slice(0, -1), colors: doodle.colors.slice(0, -1) })}
          />
          <IconButton icon={Eraser} label={t('games.doodle.clear')} tone="plain" disabled={!doodle.strokes.length} onPress={() => setDoodle({ strokes: [], colors: [] })} />
        </View>
        <Button
          label={t('games.lockIn')}
          icon={Lock}
          full
          disabled={!doodle.strokes.length}
          loading={busy}
          testID="game-submit"
          onPress={async () => {
            setBusy(true);
            await api.seal('drawing', doodle);
            setBusy(false);
          }}
        />
        <Text variant="caption" tone="subtle" align="center">
          {t('games.doodle.note')}
        </Text>
      </View>
    ) : p ? (
      <NextButton api={api} />
    ) : null;
  return (
    <Split board={phase === 'answer' ? size : undefined} top={<PromptCard game={s.game} mood={s.mood} eyebrow={t('games.doodle.draw')} text={cardText(t, s, 'doodle', c)} />} bottom={tools}>
      {phase === 'answer' ? (
        <DrawPad size={size} value={doodle} onChange={setDoodle} ink={ink} />
      ) : phase === 'waiting' ? (
        <WaitingCard api={api} />
      ) : p ? (
        <RevealPair api={api} mine={<DoodleView doodle={p.mine} size={half} />} theirs={<DoodleView doodle={p.theirs} size={half} />} />
      ) : null}
    </Split>
  );
}
