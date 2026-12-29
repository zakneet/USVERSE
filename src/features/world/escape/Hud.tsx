import { ChevronLeft, ChevronRight, KeyRound, Lightbulb, type LucideIcon, Minus, Music, Plus, RotateCcw, RotateCw, Undo2 } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sticker, Tap, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { CREAM, GLASS, GOLD, KeyHint, Offer, Plate, RIM, Round, useHud } from '../ui/glass';
import type { GameHudProps } from '../ui/GameHud';
import { StickView, useFrames } from '../ui/live';
import { clock, Count, Leave, Result } from '../ui/play';
import type { World } from '../world';
import type { EscapeHud, EscapeRoom, Look, Word } from './level';
import { type Kind, RANKS } from './rules';
import { type Sign, SIGNS, TALK } from './signs';
import { HUES } from './stations';

const THING: Record<Kind, [machine: string, clue: string]> = {
  maze: ['🔮', '🗺️'],
  valves: ['🚂', '🧭'],
  safe: ['🔐', '📚'],
  runes: ['🗿', '🎞️'],
  clock: ['🕰️', '⏰'],
  stars: ['🌠', '🔭'],
  bells: ['🔔', '🎶'],
};
const ORIGIN = { position: 'absolute', left: 0, top: 0 } as const; // rtl: physical (moved in screen pixels)
const roomOf = (world: World) => world.level as unknown as EscapeRoom | null;
type Dom = HTMLElement | null;

function iconFor(kind: Kind, part: string): LucideIcon | null {
  if (kind === 'valves') return part.endsWith('+') ? Plus : Minus;
  if (kind === 'safe') return part === 'left' ? ChevronLeft : part === 'right' ? ChevronRight : KeyRound;
  if (kind === 'clock') return part === 'ok' ? null : part.endsWith('+') ? RotateCw : RotateCcw;
  return part === 'play' ? Music : null;
}

/** The parts of a machine as buttons, exactly where they are in the picture. */
function Parts({ world, look, keys }: { world: World; look: Look; keys: boolean }) {
  const { t } = useTranslation();
  const box = useRef<ComponentRef<typeof View>>(null);
  useFrames(() => {
    const el = box.current as unknown as Dom;
    const pins = roomOf(world)?.pins;
    if (!el || !pins) return;
    look.parts.forEach((id, i) => {
      const c = el.children[i] as HTMLElement | undefined;
      if (!c) return;
      const p = pins.get(id);
      c.style.opacity = p ? '1' : '0';
      if (!p) return;
      const s = Math.max(34, Math.min(84, p.r * 2));
      c.style.width = c.style.height = `${s}px`;
      c.style.transform = `translate(${p.x - s / 2}px, ${p.y - s / 2}px)`;
    });
  });
  const label = (id: string, i: number) => {
    const sign = look.signs[i];
    const name = sign ? t(`world.escape.sign.${sign}`) : '';
    if (look.kind === 'valves') return t(id.endsWith('+') ? 'world.escape.part.open' : 'world.escape.part.shut', { sign: name });
    if (look.kind === 'stars') return t('world.escape.part.star', { row: Math.floor(i / look.n) + 1, col: (i % look.n) + 1 });
    return name || t(`world.escape.part.${id.replace('+', 'More').replace('-', 'Less')}`);
  };
  return (
    <View ref={box} pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      {look.parts.map((id, i) => {
        const Icon = iconFor(look.kind, id);
        const on = keys && look.pick === id;
        const next = look.next === id;
        return (
          <View key={id} style={{ ...ORIGIN, width: 50, height: 50, opacity: 0 }}>
            <Tap
              onPress={() => roomOf(world)?.touch(id)}
              accessibilityLabel={label(id, i)}
              testID={`part-${id}`}
              pressScale={0.9}
              style={{
                flex: 1,
                borderRadius: 99,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: Icon ? GLASS : next ? 'rgba(255,203,116,0.3)' : 'transparent',
                borderWidth: on || next ? 3 : Icon ? 1 : 0,
                borderColor: next ? GOLD : on ? CREAM : RIM,
              }}
            >
              {Icon ? <Icon size={22} color={CREAM} strokeWidth={2.3} /> : null}
              {on ? <KeyHint text="E" style={{ position: 'absolute', bottom: -8, end: -4 }} /> : null}
            </Tap>
          </View>
        );
      })}
    </View>
  );
}

function Chip({ sign, world, size }: { sign: Sign; world: World; size: number }) {
  const { t } = useTranslation();
  return (
    <Tap
      onPress={() => roomOf(world)?.tell(sign)}
      accessibilityLabel={t(`world.escape.sign.${sign}`)}
      testID={`say-${sign}`}
      pressScale={0.86}
      style={{ width: size, height: size, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,243,224,0.13)' }}
    >
      <Sticker emoji={SIGNS[sign]} size={Math.round(size * 0.62)} />
    </Tap>
  );
}

/** What was said lately: mine at the end of the line, theirs at its start. */
function Said({ words, name }: { words: Word[]; name: string }) {
  const { t } = useTranslation();
  if (!words.length) return null;
  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      accessibilityLabel={words.map((w) => `${w.mine ? t('world.escape.me') : name}: ${t(`world.escape.sign.${w.sign}`)}`).join(', ')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}
    >
      {words.slice(-9).map((w) => (
        <Animated.View key={w.id} layout={LinearTransition.duration(160)} entering={ZoomIn.springify().damping(13)} exiting={FadeOut.duration(200)}>
          <View
            style={{
              width: w.mine ? 34 : 46,
              height: w.mine ? 34 : 46,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: w.mine ? 'rgba(28,16,26,0.62)' : '#FFF3E0',
              borderWidth: 1,
              borderColor: w.mine ? RIM : GOLD,
            }}
          >
            <Sticker emoji={SIGNS[w.sign]} size={w.mine ? 20 : 31} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/** Counts up from the moment the door fell shut. */
function Timer({ world, start, extra }: { world: World; start: number; extra: number }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(start);
  useEffect(() => {
    const id = setInterval(() => setNow(world.link.now()), 250);
    return () => clearInterval(id);
  }, [world]);
  const s = clock(Math.max(0, Math.floor(now - start)) + extra);
  return (
    <Text variant="subhead" color={CREAM} accessibilityLabel={`${t('world.escape.time')} ${s}`} style={{ fontVariant: ['tabular-nums'] }}>
      {s}
    </Text>
  );
}

/** My partner's last word, over their head. */
function Bubble({ world, word }: { world: World; word: Word | undefined }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const since = useRef(0);
  useEffect(() => {
    since.current = performance.now();
  }, [word?.id]);
  useFrames(() => {
    const el = box.current as unknown as Dom;
    const h = roomOf(world)?.head;
    if (!el || !h) return;
    const on = h.r > 0 && performance.now() - since.current < 4000;
    el.style.opacity = on ? '1' : '0';
    if (on) el.style.transform = `translate(${h.x - 30}px, ${h.y - 62}px)`;
  });
  return (
    <View ref={box} pointerEvents="none" style={{ ...ORIGIN, opacity: 0 }}>
      {word ? (
        <Animated.View key={word.id} entering={ZoomIn.springify().damping(11)}>
          <View style={{ width: 60, height: 56, borderRadius: 20, backgroundColor: '#FFF3E0', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: GOLD }}>
            <Sticker emoji={SIGNS[word.sign]} size={38} />
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

export function EscapeView({ world, name }: GameHudProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const g = useHud(world, (h) => h.game) as EscapeHud | null;
  const by = useHud(world, (h) => h.by);
  const session = useHud(world, (h) => h.session);
  const [talks, setTalks] = useState(false);
  if (!g) return <Count world={world} n={4} name={name} />;
  const tall = height > width;
  const keys = by !== 'touch';
  const { look, near } = g;
  const solved = [...Array(g.locks).keys()].filter((i) => g.mask & (1 << i)).length;
  const playing = !g.opened && g.count === 0;
  const thing = (k: Kind, clue: boolean) => t(`world.escape.thing.${k}.${clue ? 'clue' : 'machine'}`);
  const who = g.duo ? 'duo' : 'solo';
  const at = RANKS.findIndex((r) => r.id === g.rank);
  const next = g.done && !g.daily ? RANKS[at + 1] : undefined;

  const gems = (
    <Plate style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 6, borderRadius: 22 }} testID="escape-score">
      {g.start !== null && g.count === 0 ? <Timer world={world} start={g.start} extra={g.extra} /> : null}
      <View accessible accessibilityLabel={t('world.escape.gems', { n: solved, of: g.locks })} style={{ flexDirection: 'row', gap: 5 }}>
        {[...Array(g.locks).keys()].map((i) => (
          <View
            key={i}
            style={{
              width: 13,
              height: 13,
              borderRadius: 3,
              transform: [{ rotate: '45deg' }],
              backgroundColor: g.mask & (1 << i) ? HUES[i] : 'rgba(255,243,224,0.16)',
              borderWidth: 1,
              borderColor: g.mask & (1 << i) ? CREAM : RIM,
            }}
          />
        ))}
      </View>
    </Plate>
  );
  const about = look ? (
    <Animated.View key={`${look.kind}${look.clue}`} entering={FadeInUp.duration(220)} exiting={FadeOut.duration(120)} pointerEvents="none">
      <Plate tone={look.done ? 'gold' : undefined} style={{ maxWidth: 430, borderRadius: 16, backgroundColor: 'rgba(28,16,26,0.72)' }}>
        <Text variant="bodyStrong" color={GOLD} align="center">
          {look.done ? t('world.escape.solved') : thing(look.kind, look.clue)}
        </Text>
        {look.done ? null : (
          <Text variant="caption" color={CREAM} align="center">
            {t(`world.escape.how.${look.kind}.${look.clue ? 'clue' : 'machine'}`)}
          </Text>
        )}
      </Plate>
    </Animated.View>
  ) : null;
  const back = look ? (
    <Tap onPress={() => roomOf(world)?.leave()} accessibilityLabel={t('world.escape.back')} testID="escape-back" pressScale={0.94}>
      <Plate style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 15, borderRadius: 24, backgroundColor: 'rgba(40,22,30,0.82)' }}>
        <Undo2 size={18} color={CREAM} strokeWidth={2.3} />
        <Text variant="bodyStrong" color={CREAM}>
          {t('world.escape.back')}
        </Text>
        {keys ? <KeyHint text="Esc" /> : null}
      </Plate>
    </Tap>
  ) : null;
  const open = !!look || talks;
  const chip = tall ? 40 : 38;
  const tube =
    g.duo && playing ? (
      <View style={{ gap: 6, alignItems: tall ? 'center' : 'flex-end' }} pointerEvents="box-none">
        {open ? (
          <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOut.duration(120)}>
            <Plate style={{ borderRadius: 18, paddingHorizontal: 8, paddingVertical: 8, maxWidth: tall ? width - 20 : 214, gap: 6 }} testID="escape-tube">
              {look?.say.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
                  {look.say.map((s) => (
                    <Chip key={s} sign={s} world={world} size={chip} />
                  ))}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
                {TALK.map((s) => (
                  <Chip key={s} sign={s} world={world} size={chip} />
                ))}
              </View>
            </Plate>
          </Animated.View>
        ) : null}
      </View>
    ) : null;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <StickView world={world} />
      {look && !look.done ? <Parts key={`${look.kind}${look.clue}`} world={world} look={look} keys={keys} /> : null}
      <Bubble world={world} word={g.words.filter((w) => !w.mine).at(-1)} />

      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[2], start: space[3], end: space[3], gap: space[2] }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[2], zIndex: 3 }}>
          <Leave world={world} />
          <View pointerEvents="none" style={{ flex: 1, alignItems: 'center' }}>
            {tall ? null : about}
          </View>
          <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            {gems}
            {playing && !g.ready ? <Round icon={Lightbulb} size={44} label={t('world.escape.hint')} on={!!g.hint || undefined} onPress={() => roomOf(world)?.ask()} testID="escape-hint" /> : null}
          </View>
        </View>
        {tall && about ? <View style={{ alignItems: 'center' }}>{about}</View> : null}
        {g.story && !g.hint ? (
          <Animated.View entering={FadeIn.delay(300)} exiting={FadeOut} pointerEvents="none" style={{ alignItems: 'center' }}>
            <Plate tone="gold" style={{ maxWidth: 460, backgroundColor: 'rgba(34,18,30,0.86)' }}>
              <Text variant="body" color={CREAM} align="center">
                {t(`world.escape.story.${who}`, { name })}
              </Text>
            </Plate>
          </Animated.View>
        ) : null}
        {g.hint && !look ? (
          <Animated.View key={g.hint.n} entering={FadeInUp.duration(220)} exiting={FadeOut} pointerEvents="none" style={{ alignItems: 'center' }}>
            <Plate tone="gold" style={{ maxWidth: 460, backgroundColor: 'rgba(34,18,30,0.86)' }}>
              <Text variant="body" color={CREAM} align="center">
                {t('world.escape.pair', { a: thing(g.hint.kind, false), b: thing(g.hint.kind, true) })}
              </Text>
            </Plate>
          </Animated.View>
        ) : null}
        {g.ready && playing ? (
          <Animated.View entering={ZoomIn.springify().damping(13)} pointerEvents="none" style={{ alignItems: 'center' }}>
            <Plate tone="gold" style={{ maxWidth: 440, backgroundColor: 'rgba(110,56,18,0.86)' }}>
              <Text variant="bodyStrong" color={CREAM} align="center">
                {g.rush !== null ? t('world.escape.rush', { s: g.rush }) : t(`world.escape.ready.${who}`)}
              </Text>
            </Plate>
          </Animated.View>
        ) : null}
        {tall && g.duo ? <Said words={g.words} name={name} /> : null}
      </View>

      {!tall && g.duo ? (
        <View pointerEvents="none" style={{ position: 'absolute', start: space[3], top: insets.top + 74, width: Math.min(190, width * 0.24) }}>
          <Said words={g.words} name={name} />
        </View>
      ) : null}

      {tall ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', bottom: insets.bottom + space[3], start: 8, end: 8, gap: space[2], alignItems: 'center' }}>
          {back}
          {look || talks ? tube : null}
        </View>
      ) : (
        <>
          <View pointerEvents="box-none" style={{ position: 'absolute', bottom: insets.bottom + space[4], start: space[4] }}>
            {back}
          </View>
          {look || talks ? (
            <View pointerEvents="box-none" style={{ position: 'absolute', end: space[3], bottom: insets.bottom + (look ? space[3] : 108) }}>
              {tube}
            </View>
          ) : null}
        </>
      )}

      {playing && !look ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', bottom: insets.bottom + (talks && tall ? 76 : space[5]), end: space[4], alignItems: 'flex-end', gap: space[3] }}>
          {near && near !== 'lever' ? (
            <Animated.View key={`${near.kind}${near.clue}`} entering={ZoomIn.duration(140)}>
              <Offer
                emoji={THING[near.kind][near.clue ? 1 : 0]}
                label={thing(near.kind, near.clue)}
                hint={keys ? 'E' : undefined}
                onPress={() => (world.input.hold('use', true), world.input.hold('use', false))}
                testID="escape-look"
              />
            </Animated.View>
          ) : null}
          {near === 'lever' ? (
            <Animated.View entering={ZoomIn.springify().damping(12)}>
              <Round emoji="🕹️" size={92} tone="gold" label={t('world.escape.lever')} onHold={(d) => world.input.hold('use', d)} hint={keys ? 'E' : undefined} testID="escape-lever" />
            </Animated.View>
          ) : null}
          {g.duo ? <Round emoji="💬" size={50} label={t('world.escape.tube')} on={talks} onPress={() => setTalks(!talks)} testID="escape-talk" /> : null}
        </View>
      ) : null}

      <Count world={world} n={g.count} name={name} />
      {g.done ? (
        <Result
          aside
          title={t(`world.escape.done.${g.done.stars}`)}
          stars={g.done.stars}
          lines={[
            { label: t('world.escape.time'), value: clock(g.done.time), gold: true },
            { label: t('world.escape.hints'), value: String(g.done.hints) },
            { label: g.done.record ? t('world.record') : t('world.best'), value: clock(g.done.best), gold: g.done.record },
          ]}
          deeds={[
            ...(next ? [{ label: t('world.escape.next'), variant: 'primary' as const, onPress: () => world.match.again(undefined, { ...session?.opts, rank: next.id }), testID: 'escape-next' }] : []),
            { label: t('world.again'), variant: next ? ('secondary' as const) : ('primary' as const), onPress: () => world.match.again(g.daily ? session?.seed : undefined), testID: 'escape-again' },
            { label: t('world.island'), onPress: () => world.match.leave(), testID: 'escape-home' },
          ]}
        />
      ) : null}
    </View>
  );
}
