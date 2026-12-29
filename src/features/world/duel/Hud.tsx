import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react-native';
import { type ComponentRef, type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Sticker, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { formatNumber } from '@/i18n/format';
import type { World } from '../world';
import { CREAM, GOLD, Hold, KeyHint, Plate, SHADE, useHud } from '../ui/glass';
import type { GameHudProps } from '../ui/GameHud';
import { useFrames } from '../ui/live';
import { Count, Leave, Result } from '../ui/play';
import { StakeCard } from '../ui/stake';
import { kept, rankOf } from './best';
import type { DuelHud, DuelMode } from './level';
import { type Arrow, GOAL, type Got, HEART, INKS, type Kind, needleAt, type Spec } from './rules';

const web = (o: object) => o as ViewStyle;
/** A place in a picture, counted from its left edge in every language. */
const put = (x: number, y: number, more: object = {}) => web({ left: x, top: y, ...more }); // rtl: physical (a field to aim at)
const RED = '#E2382F';
const BLUE = '#2F86E2';
const FACE: Record<Kind, string> = { draw: '⚡', hearts: '💕', needle: '🎯', mash: '👆', clock: '⏱️', odd: '🔎', count: '🔢', colour: '🎨', memo: '🧠', arrows: '🧭', pop: '🎈' };
const modeOf = (world: World) => world.island?.mode as unknown as DuelMode | null;
type Dom = { style: Record<string, string>; textContent: string; firstElementChild: Dom } | null;
const dom = (r: { current: ComponentRef<typeof View> | null }) => r.current as unknown as Dom;

const dome = (red: boolean, size: number) =>
  web({
    backgroundImage: red
      ? 'radial-gradient(circle at 38% 26%, #FFE3DF 0%, #FF8B80 16%, #E2382F 56%, #8A120D 100%)'
      : 'radial-gradient(circle at 38% 26%, #E3F1FF 0%, #86BFFF 16%, #2F86E2 56%, #0E4387 100%)',
    boxShadow: `0 ${size * 0.07}px 0 ${red ? '#5E0C08' : '#0A2F61'}, 0 ${size * 0.15}px ${size * 0.2}px rgba(0,0,0,0.5), inset 0 -${size * 0.06}px ${size * 0.12}px rgba(0,0,0,0.35), inset 0 ${size * 0.03}px ${size * 0.06}px rgba(255,255,255,0.6)`,
  });

/** The big one. */
function Big({ red, size, label, onDown, keys }: { red: boolean; size: number; label: string; onDown: () => void; keys: boolean }) {
  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        width: size * 1.24,
        height: size * 1.24,
        borderRadius: size,
        backgroundColor: 'rgba(20,10,18,0.55)',
        borderWidth: 2,
        borderColor: 'rgba(255,224,184,0.45)',
      }}
    >
      <Hold
        onHold={(d) => d && onDown()}
        label={label}
        testID="duel-press"
        style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', ...(dome(red, size) as object) }}
      >
        <Text variant="bodyStrong" color="#FFFFFF" align="center" style={{ ...SHADE, fontSize: size * 0.15, lineHeight: size * 0.19 }}>
          {label}
        </Text>
      </Hold>
      {keys ? <KeyHint text="␣" style={{ position: 'absolute', bottom: 2 }} /> : null}
    </View>
  );
}

/** What is left of the time. */
function Bar({ world, spec }: { world: World; spec: Spec }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  useFrames(() => {
    const el = dom(box);
    const m = modeOf(world);
    if (!el || !m) return;
    const k = spec.kind === 'draw' || spec.kind === 'clock' ? 1 : Math.max(0, Math.min(1, 1 - m.t() / spec.limit));
    el.style.width = `${(k * 100).toFixed(1)}%`;
  });
  return (
    <View style={{ height: 5, borderRadius: 3, alignSelf: 'stretch', backgroundColor: 'rgba(255,243,224,0.16)', overflow: 'hidden' }}>
      <View ref={box} style={{ height: 5, borderRadius: 3, backgroundColor: GOLD, width: '100%' }} />
    </View>
  );
}

/** One of several faces, shown by the clock of the round: nothing re-renders in between. */
function Shown({ world, faces, now, size }: { world: World; faces: string[]; now: (t: number) => number; size: number }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const last = useRef(-9);
  useFrames(() => {
    const el = box.current as unknown as HTMLElement | null;
    const m = modeOf(world);
    if (!el || !m) return;
    const i = now(m.t());
    if (i === last.current) return;
    last.current = i;
    [...el.children].forEach((c, k) => {
      const s = (c as HTMLElement).style;
      s.opacity = k === i ? '1' : '0';
      s.transform = k === i ? 'scale(1)' : 'scale(0.4)';
      s.transitionDuration = k === i ? '110ms' : '0ms';
    });
  });
  return (
    <View ref={box} style={{ width: size, height: size }}>
      {faces.map((f, i) => (
        <View key={i} style={[{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', opacity: 0 }, web({ transitionProperty: 'transform' })]}>
          <Sticker emoji={f} size={size} />
        </View>
      ))}
    </View>
  );
}

function Needle({ world, spec, size }: { world: World; spec: Extract<Spec, { kind: 'needle' }>; size: number }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const g = useHud(world, (h) => h.game) as DuelHud;
  useFrames(() => {
    const el = dom(box);
    const m = modeOf(world);
    if (el && m) el.style.transform = `rotate(${(needleAt(spec, Math.max(0, m.t())) * 74).toFixed(2)}deg)`;
  });
  const r = size / 2;
  const at = (a: number, k: number) => `${r + Math.sin((a * Math.PI) / 180) * r * k} ${r - Math.cos((a * Math.PI) / 180) * r * k}`;
  const arc = (a: number, b: number, k = 0.86) => `M ${at(a, k)} A ${r * k} ${r * k} 0 0 1 ${at(b, k)}`;
  const marks = modeOf(world)?.mine?.marks ?? [];
  return (
    <View style={{ width: size, height: r + 14 }}>
      <Svg width={size} height={r + 14}>
        <Path d={arc(-74, 74)} stroke="rgba(255,243,224,0.22)" strokeWidth={size * 0.09} fill="none" strokeLinecap="round" />
        <Path d={arc(-24, 24)} stroke="#FFD24A" strokeWidth={size * 0.09} fill="none" />
        <Path d={arc(-8, 8)} stroke="#FF5B6E" strokeWidth={size * 0.09} fill="none" />
        {marks.slice(0, g.step).map((x, i) => (
          <Path key={i} d={`M ${at(x * 74, 0.72)} L ${at(x * 74, 1)}`} stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" />
        ))}
      </Svg>
      <View
        ref={box}
        style={[
          { position: 'absolute', width: 6, height: r * 0.8, borderRadius: 3, backgroundColor: CREAM, top: r * 0.2 },
          web({ left: r - 3, transformOrigin: '50% 100%', boxShadow: '0 1px 5px rgba(0,0,0,0.6)' }),
        ]}
      />
      <View style={[{ position: 'absolute', top: r - 11, width: 22, height: 22, borderRadius: 11, backgroundColor: GOLD }, web({ left: r - 11 })]} />
    </View>
  );
}

/** Hides itself after a while: the rest is felt. */
function Stopwatch({ world, spec }: { world: World; spec: Extract<Spec, { kind: 'clock' }> }) {
  const { i18n } = useTranslation();
  const box = useRef<ComponentRef<typeof View>>(null);
  const fmt = useRef(new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  useFrames(() => {
    const el = dom(box)?.firstElementChild;
    const m = modeOf(world);
    if (!el || !m) return;
    const t = Math.max(0, m.t());
    const said = t < spec.hide ? fmt.current.format(t) : '? , ?'.replace(' , ', fmt.current.format(0.1).replace(/[0-9٠-٩]/g, ''));
    if (el.textContent !== said) el.textContent = said;
  });
  return (
    <View ref={box}>
      <Text variant="hero" color={CREAM} style={{ fontSize: 64, lineHeight: 74, fontVariant: ['tabular-nums'], minWidth: 150, textAlign: 'center' }}>
        0
      </Text>
    </View>
  );
}

/** Who pulls harder. */
function Pull({ mine, theirs, red, width }: { mine: number; theirs: number; red: boolean; width: number }) {
  const lead = Math.max(-1, Math.min(1, (mine - theirs) / 14)) * (red ? 1 : -1);
  return (
    <View style={[{ width, height: 54, justifyContent: 'center' }, web({ direction: 'ltr' })]}>
      <View style={{ flexDirection: 'row', height: 16, borderRadius: 8, overflow: 'hidden' }}>
        <View style={[{ width: `${50 + lead * 44}%`, backgroundColor: RED }, web({ transitionProperty: 'width', transitionDuration: '120ms' })]} />
        <View style={{ flex: 1, backgroundColor: BLUE }} />
      </View>
      <View style={[{ position: 'absolute', top: 3 }, web({ left: `calc(${50 + lead * 44}% - 24px)`, transitionProperty: 'left', transitionDuration: '120ms' })]}>
        <Sticker emoji="❤️" size={48} />
      </View>
    </View>
  );
}

/** Things float by; one touches the hearts. */
function Field({ world, spec, width, height }: { world: World; spec: Extract<Spec, { kind: 'pop' }>; width: number; height: number }) {
  const { t } = useTranslation();
  const box = useRef<ComponentRef<typeof View>>(null);
  const size = Math.min(66, width * 0.2);
  useFrames(() => {
    const el = box.current as unknown as HTMLElement | null;
    const m = modeOf(world);
    if (!el || !m) return;
    const now = m.t();
    [...el.children].forEach((c, i) => {
      const d = spec.drops[i];
      const k = (now - d.at) / d.life;
      const on = k > 0 && k < 1.08 && !m.mine?.gone.has(i);
      const s = (c as HTMLElement).style;
      s.visibility = on ? 'visible' : 'hidden';
      if (on) s.transform = `scale(${(Math.min(1, k * 7) * Math.min(1, Math.max(0, (1.08 - k) * 7))).toFixed(3)}) translateY(${(-k * 14).toFixed(1)}px)`;
    });
  });
  return (
    <View ref={box} style={[{ width, height, borderRadius: 18, backgroundColor: 'rgba(255,243,224,0.07)', overflow: 'hidden' }, web({ direction: 'ltr', touchAction: 'none' })]}>
      {spec.drops.map((d) => (
        <View key={d.id} style={[{ position: 'absolute', width: size, height: size }, put(d.x * width - size / 2, d.y * height - size / 2, { visibility: 'hidden' })]}>
          <Hold label={t(d.bad ? 'world.duel.storm' : 'world.duel.heart')} onHold={(down) => down && modeOf(world)?.pop(d.id)} style={{ width: size, height: size }}>
            <Sticker emoji={d.bad ? '⛈️' : HEART} size={size} />
          </Hold>
        </View>
      ))}
    </View>
  );
}

const DIRS = [ChevronUp, ChevronRight, ChevronDown, ChevronLeft];
const KEYS: Record<string, Arrow> = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };

/** The game of this round. */
function Panel({ world, g, spec, width, height }: { world: World; g: DuelHud; spec: Spec; width: number; height: number }) {
  const { t } = useTranslation();
  const keys = useHud(world, (h) => h.by) === 'keys';
  const press = () => modeOf(world)?.press();
  const big = Math.min(132, height * 0.42);
  const button = <Big red={g.red} size={big} label={t('world.duel.press')} onDown={press} keys={keys} />;
  const stack = (children: ReactNode) => <View style={{ alignItems: 'center', justifyContent: 'space-between', height, width, gap: space[2] }}>{children}</View>;

  switch (spec.kind) {
    case 'draw': {
      const faces = [...spec.fakes.map((f) => f.face), HEART];
      const now = (at: number) => (at >= spec.at ? faces.length - 1 : spec.fakes.findIndex((f) => at >= f.at && at < f.at + 0.55));
      return stack(
        <>
          <View style={{ height: height - big * 1.24 - space[2], alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="caption" color="rgba(255,243,224,0.7)" style={{ position: 'absolute', top: 0 }}>
              {t('world.duel.wait')}
            </Text>
            <Shown world={world} faces={faces} now={now} size={Math.min(116, height * 0.38)} />
          </View>
          {button}
        </>,
      );
    }
    case 'hearts':
      return stack(
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4], height: height - big * 1.24 - space[2] }}>
            <Shown world={world} faces={spec.faces} now={(at) => (at < 0 ? -1 : at % spec.pace > spec.pace * 0.86 ? -1 : Math.floor(at / spec.pace))} size={Math.min(116, height * 0.38)} />
            <Tally n={g.n} />
          </View>
          {button}
        </>,
      );
    case 'needle':
      return stack(
        <>
          <Needle world={world} spec={spec} size={Math.min(width * 0.86, (height - big * 1.24 - 30) * 2)} />
          {button}
        </>,
      );
    case 'mash':
      return stack(
        <>
          <View style={{ height: height - big * 1.24 - space[2], alignItems: 'center', justifyContent: 'space-evenly' }}>
            <Tally n={g.n} />
            <Pull mine={g.n} theirs={g.their} red={g.red} width={width - 20} />
          </View>
          {button}
        </>,
      );
    case 'clock':
      return stack(
        <>
          <View style={{ height: height - big * 1.24 - space[2], alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="bodyStrong" color={GOLD}>
              {t('world.duel.target', { count: spec.target })}
            </Text>
            <Stopwatch world={world} spec={spec} />
          </View>
          {button}
        </>,
      );
    case 'pop':
      return (
        <View style={{ height, alignItems: 'center', justifyContent: 'center' }}>
          <Field world={world} spec={spec} width={width} height={height} />
          <View pointerEvents="none" style={{ position: 'absolute', top: 6, end: 10 }}>
            <Tally n={g.n} />
          </View>
        </View>
      );
    case 'arrows': {
      const row = spec.rows[Math.min(g.step, spec.rows.length - 1)];
      const size = Math.min(66, (height - 74) / 3.1);
      const pad = (d: Arrow) => {
        const Icon = DIRS[d];
        return (
          <Hold
            key={d}
            label={t(`world.duel.arrow.${d}`)}
            testID={`duel-arrow-${d}`}
            onHold={(down) => down && modeOf(world)?.arrow(d)}
            style={{
              width: size,
              height: size,
              borderRadius: 18,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(255,243,224,0.16)',
              borderWidth: 1.5,
              borderColor: 'rgba(255,224,184,0.5)',
            }}
          >
            <Icon size={size * 0.6} color={CREAM} strokeWidth={3} />
          </Hold>
        );
      };
      return stack(
        <>
          <Animated.View key={g.step} entering={FadeIn.duration(140)} style={[{ flexDirection: 'row', gap: 6, height: 58, alignItems: 'center' }, web({ direction: 'ltr' })]}>
            {row.map((d, i) => {
              const Icon = DIRS[d];
              const done = i < g.inside;
              return (
                <View
                  key={i}
                  style={{
                    width: Math.min(44, width / row.length - 7),
                    height: 44,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: done ? GOLD : 'rgba(255,243,224,0.14)',
                  }}
                >
                  <Icon size={28} color={done ? '#3A2210' : CREAM} strokeWidth={3} />
                </View>
              );
            })}
          </Animated.View>
          <View style={[{ alignItems: 'center', gap: 4 }, web({ direction: 'ltr' })]}>
            {pad(0)}
            <View style={{ flexDirection: 'row', gap: size * 0.9 }}>
              {pad(3)}
              {pad(1)}
            </View>
            {pad(2)}
          </View>
        </>,
      );
    }
    default: {
      const q = spec.questions[Math.min(g.step, spec.questions.length - 1)];
      return <Ask key={g.step} world={world} g={g} spec={spec} q={q} width={width} height={height} />;
    }
  }
}

const Tally = ({ n }: { n: number }) => (
  <Animated.View key={n} entering={ZoomIn.duration(110)}>
    <Text variant="hero" color={GOLD} style={{ ...SHADE, fontVariant: ['tabular-nums'] }}>
      {n}
    </Text>
  </Animated.View>
);

function Ask({
  world,
  g,
  spec,
  q,
  width,
  height,
}: {
  world: World;
  g: DuelHud;
  spec: Extract<Spec, { questions: unknown }>;
  q: Extract<Spec, { questions: unknown }>['questions'][number];
  width: number;
  height: number;
}) {
  const { t } = useTranslation();
  const picture = useRef<ComponentRef<typeof View>>(null);
  const answers = useRef<ComponentRef<typeof View>>(null);
  const choose = (i: number) => modeOf(world)?.choose(i);
  // First the picture, then the answers in its place.
  useFrames(() => {
    const [p, a] = [dom(picture), dom(answers)];
    const m = modeOf(world);
    if (!a || !m?.mine) return;
    const look = m.mine.step === g.step ? m.mine.hidden(m.t()) : 0;
    const hide = !!q.look && look > 0;
    a.style.visibility = hide ? 'hidden' : 'visible';
    if (p) p.style.visibility = hide ? 'visible' : 'hidden';
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= q.options.length) choose(n - 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const n = q.options.length;
  const words = spec.kind === 'count' || spec.kind === 'colour';
  const across = words ? (spec.kind === 'colour' ? 2 : 4) : n > 9 ? 4 : n > 6 || n === 5 ? 3 : n === 6 ? 3 : 2;
  const rows = Math.ceil(n / across);
  const head = spec.kind === 'colour' ? 84 : spec.kind === 'odd' ? 0 : 30;
  const gap = 8;
  const w = (width - gap * (across - 1)) / across;
  const h = Math.min(words ? 78 : 110, (height - head - gap * (rows - 1)) / rows);
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      {q.look ? (
        <View ref={picture} style={[{ position: 'absolute', inset: 0, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: 10 }]}>
          {q.show.map((f, i) => (
            <View key={i} style={{ transform: [{ translateY: spec.kind === 'count' ? ((i * 37) % 17) - 8 : 0 }, { rotate: `${spec.kind === 'count' ? ((i * 53) % 40) - 20 : 0}deg` }] }}>
              <Sticker emoji={f} size={spec.kind === 'memo' ? Math.min(84, width / 3.4) : Math.min(50, width / 6.6)} />
            </View>
          ))}
        </View>
      ) : null}
      <View ref={answers} style={[{ alignItems: 'center', justifyContent: 'center', gap }, q.look ? web({ visibility: 'hidden' }) : null]}>
        {spec.kind === 'colour' ? (
          <Text variant="hero" color={INKS[q.ink!]} style={{ ...SHADE, height: head, lineHeight: head }}>
            {t(`world.duel.ink.${q.word}`)}
          </Text>
        ) : spec.kind === 'odd' ? null : (
          <Text variant="bodyStrong" color={GOLD} style={{ height: head - gap }}>
            {t(`world.duel.kind.${spec.kind}.ask`)}
          </Text>
        )}
        <View style={{ width, flexDirection: 'row', flexWrap: 'wrap', gap, justifyContent: 'center' }}>
          {q.options.map((o, i) => (
            <Hold
              key={i}
              label={spec.kind === 'colour' ? t(`world.duel.ink.${i}`) : o}
              testID={`duel-pick-${i}`}
              onHold={(down) => down && choose(i)}
              style={{
                width: w,
                height: h,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: spec.kind === 'colour' ? INKS[i] : 'rgba(255,243,224,0.14)',
                borderWidth: 1.5,
                borderColor: 'rgba(255,224,184,0.45)',
              }}
            >
              {spec.kind === 'colour' ? null : spec.kind === 'count' ? (
                <Text variant="title" color={CREAM}>
                  {o}
                </Text>
              ) : (
                <Sticker emoji={o} size={Math.min(w, h) * 0.76} />
              )}
            </Hold>
          ))}
        </View>
      </View>
    </View>
  );
}

/** Points as lamps, four to win. */
const Lamps = ({ n, color }: { n: number; color: string }) => (
  <View style={{ flexDirection: 'row', gap: 4 }}>
    {Array.from({ length: GOAL }, (_, i) => (
      <View
        key={i}
        style={[
          { width: 12, height: 12, borderRadius: 6, backgroundColor: i < n ? color : 'rgba(255,243,224,0.2)', borderWidth: 1, borderColor: 'rgba(255,243,224,0.5)' },
          i < n ? web({ boxShadow: `0 0 8px ${color}` }) : null,
        ]}
      />
    ))}
  </View>
);

export function DuelView({ world, name: partner }: GameHudProps) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: sw, height: sh } = useWindowDimensions();
  const g = useHud(world, (h) => h.game) as DuelHud | null;
  // Arrow keys belong to the round of the arrows.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const d = KEYS[e.code];
      if (d !== undefined && !e.repeat) modeOf(world)?.arrow(d);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [world]);
  if (!g) return <Count world={world} n={4} name={partner} />;
  const tall = sh > sw;
  const flat = sh < 480;
  const name = g.rival === 'mochi' ? t('world.race.mochi') : partner;
  const spec = modeOf(world)?.spec ?? null;
  const width = tall ? Math.min(sw - 48, 400) : Math.min(sw * 0.38, 420);
  const height = tall ? Math.min(330, sh * 0.4) : Math.min(380, sh - insets.top - insets.bottom - (flat ? 104 : 220));
  const say = (x: Got) =>
    x.early
      ? t('world.duel.early')
      : x.pct !== undefined
        ? `${formatNumber(x.pct, i18n.language, 0)} %`
        : g.kind === 'draw'
          ? x.ms === undefined
            ? '–'
            : t('world.duel.ms', { n: formatNumber(x.ms, i18n.language, 0) })
          : g.kind === 'clock'
            ? x.ms === undefined
              ? '–'
              : t('world.duel.s', { n: formatNumber(x.ms / 1000, i18n.language, 2) })
            : x.n !== undefined && (g.kind === 'hearts' || g.kind === 'mash' || g.kind === 'pop')
              ? formatNumber(x.n, i18n.language, 0)
              : x.ms !== undefined
                ? t('world.duel.s', { n: formatNumber(x.ms / 1000, i18n.language, 1) })
                : `${x.n ?? 0}`;
  const left = g.red ? { who: t('games.you'), n: g.mine, mine: true } : { who: name, n: g.theirs, mine: false };
  const right = g.red ? { who: name, n: g.theirs, mine: false } : { who: t('games.you'), n: g.mine, mine: true };
  const said = g.verdict;
  const busy = g.phase === 'play' || g.phase === 'wait';

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', top: insets.top + space[2], start: space[3], end: space[3], flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', zIndex: 3 }}
      >
        <Leave world={world} />
        <View pointerEvents="none" style={{ position: 'absolute', start: 0, end: 0, alignItems: 'center', paddingTop: tall ? 52 : 0 }}>
          <Plate style={[{ flexDirection: 'row', alignItems: 'center', gap: space[3], borderRadius: 22 }, web({ direction: 'ltr' })]} testID="duel-score">
            {[left, right].map((x, i) => (
              <View
                key={i}
                accessible
                accessibilityLabel={t('world.duel.points', { name: x.who, count: x.n })}
                style={{ alignItems: i ? 'flex-end' : 'flex-start', gap: 3, minWidth: 74, order: i ? 2 : 0 } as ViewStyle}
              >
                <Text variant="caption" weight="medium" color={x.mine ? GOLD : CREAM} numberOfLines={1} style={{ maxWidth: 96 }}>
                  {x.who}
                </Text>
                <Lamps n={x.n} color={i ? '#5BB6FF' : '#FF5B4E'} />
              </View>
            ))}
            <Text variant="subhead" color={CREAM} style={{ order: 1, fontVariant: ['tabular-nums'] } as ViewStyle}>
              {left.n} – {right.n}
            </Text>
          </Plate>
        </View>
      </View>

      {spec && !g.over && g.phase !== 'over' ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            start: 0,
            end: 0,
            alignItems: 'center',
            bottom: insets.bottom + (tall ? 28 : flat ? 10 : 60),
            top: tall ? undefined : insets.top + (flat ? 58 : 90),
            justifyContent: 'center',
          }}
        >
          <Plate
            tone={g.beat && busy ? (g.beat.ok ? 'gold' : 'rose') : undefined}
            style={{ padding: space[3], gap: space[2], borderRadius: 26, backgroundColor: 'rgba(30,16,28,0.78)', alignItems: 'center' }}
          >
            {g.phase === 'intro' ? (
              <Animated.View key={g.r} entering={ZoomIn.duration(200)} style={{ width, height: height + 13, alignItems: 'center', justifyContent: 'center', gap: space[2] }}>
                <Text variant="overline" color={GOLD}>
                  {t('world.duel.round', { n: g.r + 1 })}
                </Text>
                <Sticker emoji={FACE[g.kind]} size={Math.min(92, height * 0.34)} />
                <Text variant="title" color={CREAM} align="center">
                  {t(`world.duel.kind.${g.kind}.name`)}
                </Text>
                <Text variant="body" color={CREAM} align="center">
                  {t(`world.duel.kind.${g.kind}.how`)}
                </Text>
              </Animated.View>
            ) : g.phase === 'verdict' && said ? (
              <Animated.View entering={ZoomIn.duration(180)} style={{ width, height: height + 13, alignItems: 'center', justifyContent: 'center', gap: space[3] }}>
                <Sticker emoji={said.who === 'me' ? '🏆' : said.who === 'both' ? '🤝' : '😅'} size={Math.min(88, height * 0.32)} />
                <Text variant="title" color={said.who === 'me' ? GOLD : CREAM} align="center">
                  {t(`world.duel.take.${said.who}`, { name })}
                </Text>
                <View style={{ alignSelf: 'stretch', gap: 6 }}>
                  {[
                    { who: t('games.you'), got: said.me, best: said.who !== 'you' },
                    { who: name, got: said.you, best: said.who !== 'me' },
                  ].map((x) => (
                    <View key={x.who} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[3] }}>
                      <Text variant="body" color="rgba(255,243,224,0.8)">
                        {x.who}
                      </Text>
                      <Text variant="bodyStrong" color={x.best ? GOLD : CREAM}>
                        {say(x.got)}
                      </Text>
                    </View>
                  ))}
                </View>
              </Animated.View>
            ) : (
              <>
                <Bar world={world} spec={spec} />
                <View style={{ width, height }}>
                  <View key={g.r} style={{ opacity: g.phase === 'wait' ? 0.25 : 1 }} pointerEvents={g.phase === 'wait' ? 'none' : 'auto'}>
                    <Panel world={world} g={g} spec={spec} width={width} height={height} />
                  </View>
                  {g.phase === 'wait' ? (
                    <Animated.View entering={FadeIn.delay(250)} pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
                      <Plate>
                        <Text variant="bodyStrong" color={CREAM}>
                          {t('world.duel.waiting', { name })}
                        </Text>
                      </Plate>
                    </Animated.View>
                  ) : null}
                </View>
              </>
            )}
          </Plate>
          {g.beat && busy && !g.beat.ok ? (
            <Animated.View key={g.beat.id} entering={ZoomIn.duration(90)} exiting={FadeOut.duration(200)} pointerEvents="none" style={{ position: 'absolute', top: -16 }}>
              <Sticker emoji="❌" size={44} />
            </Animated.View>
          ) : null}
        </View>
      ) : null}

      {g.instead && !g.over ? (
        <Animated.View entering={FadeInDown} pointerEvents="none" style={{ position: 'absolute', top: insets.top + (tall ? 122 : 60), start: 0, end: 0, alignItems: 'center' }}>
          <Plate>
            <Text variant="caption" color={CREAM}>
              {t('world.duel.instead', { name: partner })}
            </Text>
          </Plate>
        </Animated.View>
      ) : null}

      <Count world={world} n={g.count} name={partner} />
      {g.over ? (
        <Result
          aside
          title={g.over.won ? t('world.race.won') : t('world.race.lost', { name })}
          lines={[
            { label: t('world.duel.score'), value: `${g.mine} – ${g.theirs}`, gold: g.over.won },
            ...(g.over.reflex === null
              ? []
              : [{ label: t(g.over.record ? 'world.duel.newReflex' : 'world.duel.reflex'), value: t('world.duel.ms', { n: formatNumber(g.over.reflex, i18n.language, 0) }), gold: g.over.record }]),
            ...(g.rival === 'mochi' && !g.instead ? [{ label: t('world.duel.rank'), value: `${rankOf(kept())}/10` }] : []),
          ]}
          extra={g.rival === 'you' ? <StakeCard world={world} won={g.over.won} name={partner} /> : null}
          deeds={[
            { label: t('world.again'), variant: 'primary', onPress: () => world.match.again(), testID: 'duel-again' },
            { label: t('world.island'), onPress: () => world.match.leave(), testID: 'duel-home' },
          ]}
        />
      ) : null}
    </View>
  );
}
