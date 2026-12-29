import { Check, Delete, Eraser, Trash2, Undo2 } from 'lucide-react-native';
import { type ComponentRef, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Sticker, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { formatNumber } from '@/i18n/format';
import { usePad } from '@/lib/pad';
import { shareUri } from '@/lib/shareFile';
import type { GameHudProps } from '../ui/GameHud';
import { CREAM, GOLD, Plate, SHADE, useHud } from '../ui/glass';
import { useFrames } from '../ui/live';
import { clock, Count, Leave, Result } from '../ui/play';
import type { World } from '../world';
import type { DrawHud, DrawMode } from './level';
import { ERASER, FOLD, INKS, SHEET, SIZES } from './paper';
import { letters, PICK_SECONDS, ROUNDS, tilesFor } from './rules';

const web = (o: object) => o as ViewStyle;
/** A place on the screen, counted in pixels from its left edge in every language. */
const put = (x: number, y: number, more: object = {}) => web({ left: x, top: y, ...more }); // rtl: physical (the sheet is a picture)
const modeOf = (world: World) => world.island?.mode as unknown as DrawMode | null;
const RATIO = 1.31 / 0.992;
type Box = { x: number; y: number; w: number; h: number };

/** Where the sheet lies: above the tools on an upright phone, between two columns on a wide one. */
function layout(sw: number, sh: number, top: number, bottom: number, side: number): Box {
  if (sh > sw) {
    const w = Math.min(sw - 16, 700, (sh - top - bottom - 118 - 236) * RATIO);
    return { x: (sw - w) / 2, y: top + 118, w, h: w / RATIO };
  }
  const free = sh - top - bottom - (sh < 480 ? 16 : 40);
  const w = Math.min(free * RATIO, sw - 2 * (172 + side));
  const h = w / RATIO;
  return { x: (sw - w) / 2, y: top + (sh - top - bottom - h) / 2, w, h };
}

/** The sheet itself, crisp and under the finger: the 3D one lies exactly behind it. */
function SheetView({ world, g, box, tool }: { world: World; g: DrawHud; box: Box; tool: { c: number; w: number } }) {
  const wrap = useRef<ComponentRef<typeof View>>(null);
  const brush = useRef<ComponentRef<typeof View>>(null);
  const now = useRef(tool);
  useEffect(() => {
    now.current = tool;
  });
  useEffect(() => {
    const el = wrap.current as unknown as HTMLElement | null;
    const mode = modeOf(world);
    if (!el || !mode) return;
    const { canvas } = mode.paper;
    Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', touchAction: 'none', borderRadius: '3px' });
    el.insertBefore(canvas, el.firstChild);
    let finger: number | null = null;
    const spot = (e: PointerEvent, f: (x: number, y: number) => void) => {
      const r = el.getBoundingClientRect();
      f((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    };
    const down = (e: PointerEvent) => {
      if (finger !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      finger = e.pointerId;
      try {
        el.setPointerCapture(finger);
      } catch {
        // Already lifted.
      }
      spot(e, (x, y) => modeOf(world)?.down(x, y, now.current.c, now.current.w));
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== finger) return;
      const all = e.getCoalescedEvents?.() ?? [];
      for (const c of all.length ? all : [e]) spot(c, (x, y) => modeOf(world)?.move(x, y));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== finger) return;
      finger = null;
      modeOf(world)?.lift();
    };
    const no = (e: Event) => e.preventDefault();
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', no, { passive: false });
    el.addEventListener('contextmenu', no);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', no);
      el.removeEventListener('contextmenu', no);
      canvas.remove();
    };
  }, [world]);
  // The other one's brush.
  useFrames(() => {
    const el = brush.current as unknown as HTMLElement | null;
    const b = modeOf(world)?.brushOf();
    if (!el || !b) return;
    el.style.opacity = b.on ? '1' : '0';
    if (b.on) el.style.transform = `translate(${(b.x * box.w).toFixed(1)}px, ${(b.y * box.h).toFixed(1)}px)`;
  });
  return (
    <View
      ref={wrap}
      testID="sheet"
      pointerEvents={g.flat ? 'auto' : 'none'}
      style={[
        { position: 'absolute', width: box.w, height: box.h, backgroundColor: SHEET, borderRadius: 3 },
        put(box.x, box.y, {
          touchAction: 'none',
          cursor: g.pen ? 'crosshair' : 'default',
          opacity: g.flat ? 1 : 0,
          transitionProperty: 'opacity',
          transitionDuration: '350ms',
          boxShadow: '0 8px 30px rgba(20,8,16,0.45)',
        }),
      ]}
    >
      <View ref={brush} pointerEvents="none" style={[{ position: 'absolute', width: 34, height: 34, opacity: 0 }, put(-4, -32, { transitionProperty: 'opacity', transitionDuration: '300ms' })]}>
        <Sticker emoji="🖌️" size={34} />
      </View>
    </View>
  );
}

/** Over the half one must not see yet. */
function Cover({ g, box, label }: { g: DrawHud; box: Box; label: string }) {
  if (g.half === null) return null;
  const below = g.half === 0;
  const h = box.h * (0.5 - FOLD / 1000);
  const open = g.phase === 'show' || g.phase === 'over';
  return (
    <View
      pointerEvents="none"
      style={[
        { position: 'absolute', width: box.w, height: h, alignItems: 'center', justifyContent: 'center', gap: 4, overflow: 'hidden' },
        put(box.x, below ? box.y + box.h - h : box.y, {
          backgroundImage: 'repeating-linear-gradient(45deg, #D9B48A 0 14px, #D2AB80 14px 28px)',
          boxShadow: below ? '0 -5px 10px rgba(60,30,20,0.35)' : '0 5px 10px rgba(60,30,20,0.35)',
          transitionProperty: 'transform, opacity',
          transitionDuration: '900ms',
          transitionDelay: open ? '1250ms' : '0ms',
          transform: open ? `perspective(700px) translateY(${below ? 60 : -60}%) rotateX(${below ? -75 : 75}deg)` : 'none',
          opacity: open ? 0 : 1,
        }),
      ]}
    >
      <Sticker emoji="🙈" size={Math.min(64, h * 0.42)} />
      <Text variant="bodyStrong" color="#5A3A2E">
        {label}
      </Text>
    </View>
  );
}

const cell = (size: number) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }) as const;

/** Colours, brushes, the eraser, and what takes things back. */
function Tools({ world, g, tool, onTool, wide }: { world: World; g: DrawHud; tool: { c: number; w: number }; onTool: (t: { c: number; w: number }) => void; wide: number | null }) {
  const { t } = useTranslation();
  const [ink, setInk] = useState(tool.c);
  const size = wide ? 38 : 44;
  const ring = (on: boolean) => ({ borderWidth: on ? 3 : 1.5, borderColor: on ? '#FFFFFF' : 'rgba(255,243,224,0.35)' });
  const act = (icon: ReactNode, label: string, onPress: () => void, on = false, off = false, id?: string) => (
    <Tap
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled: off }}
      disabled={off}
      onPress={onPress}
      testID={id}
      style={{ ...cell(size), backgroundColor: on ? GOLD : 'rgba(255,243,224,0.14)', opacity: off ? 0.4 : 1 }}
    >
      {icon}
    </Tap>
  );
  const icon = size * 0.5;
  return (
    <Plate style={{ gap: 8, borderRadius: 24, padding: wide ? 10 : 12, width: wide ?? undefined, backgroundColor: 'rgba(30,16,28,0.74)', alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: wide ? 6 : 8, maxWidth: wide ? 3 * 44 : 6 * 52 }}>
        {INKS.map((k, i) => (
          <Tap
            key={k}
            accessibilityLabel={t(`world.draw.ink.${i}`)}
            accessibilityState={{ selected: tool.c === i }}
            onPress={() => {
              setInk(i);
              onTool({ ...tool, c: i });
            }}
            testID={`ink-${i}`}
            style={{ ...cell(size), backgroundColor: k, ...ring(tool.c === i) }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: wide ? 6 : 8, justifyContent: 'center', maxWidth: wide ? 3 * 44 : undefined }}>
        {SIZES.map((s, i) => (
          <Tap
            key={s}
            accessibilityLabel={t(`world.draw.size.${i}`)}
            accessibilityState={{ selected: tool.w === i }}
            onPress={() => onTool({ ...tool, w: i })}
            testID={`size-${i}`}
            style={{ ...cell(size), backgroundColor: 'rgba(255,243,224,0.14)', ...ring(tool.w === i) }}
          >
            <View style={{ width: 5 + i * 7, height: 5 + i * 7, borderRadius: 12, backgroundColor: tool.c === ERASER ? SHEET : INKS[tool.c] === INKS[0] ? CREAM : INKS[tool.c] }} />
          </Tap>
        ))}
        {act(
          <Eraser size={icon} color={tool.c === ERASER ? '#3A2210' : CREAM} />,
          t('world.draw.eraser'),
          () => onTool({ ...tool, c: tool.c === ERASER ? ink : ERASER }),
          tool.c === ERASER,
          false,
          'eraser',
        )}
        {act(<Undo2 size={icon} color={CREAM} />, t('world.draw.undo'), () => modeOf(world)?.undo(), false, !g.undo, 'undo')}
        {act(<Trash2 size={icon} color={CREAM} />, t('world.draw.clear'), () => modeOf(world)?.clear(), false, !g.undo, 'clear')}
      </View>
    </Plate>
  );
}

/** The empty places of the word, and letters to fill them with. */
function Letters({ world, word, seed, width, small }: { world: World; word: string; seed: number; width: number; small: boolean }) {
  const { t } = useTranslation();
  const need = useMemo(() => letters(word), [word]);
  const tiles = useMemo(() => tilesFor(word, seed), [word, seed]);
  const [slots, setSlots] = useState<(number | null)[]>(() => need.map(() => null));
  const [wrong, setWrong] = useState(0);
  const set = (next: (number | null)[]) => {
    setSlots(next);
    const mode = modeOf(world);
    mode?.tried(next.map((i) => (i === null ? '·' : tiles[i])).join(''));
    if (next.some((i) => i === null)) return;
    if (next.every((i, k) => tiles[i!] === need[k].ch)) mode?.solved();
    else {
      setWrong((n) => n + 1);
      world.sound.play('no', { gain: 0.45 });
      navigator.vibrate?.([40, 30, 40]);
    }
  };
  const lay = (tile: number) => {
    const at = slots.indexOf(null);
    if (at < 0 || slots.includes(tile)) return;
    world.sound.play('tap', { gain: 0.4 });
    set(slots.map((s, i) => (i === at ? tile : s)));
  };
  const take = (slot: number) => {
    if (slots[slot] !== null) set(slots.map((s, i) => (i === slot ? null : s)));
  };
  // A keyboard writes too.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Backspace') {
        const last = slots.findLastIndex((s) => s !== null);
        if (last >= 0) take(last);
        return;
      }
      const ch = letters(e.key.length === 1 ? e.key : '')[0]?.ch;
      const i = ch ? tiles.findIndex((x, k) => x === ch && !slots.includes(k)) : -1;
      if (i >= 0) lay(i);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  // Words stay whole on their line.
  const words: number[][] = [];
  need.forEach((l, i) => (i === 0 || l.gap ? words.push([i]) : words.at(-1)!.push(i)));
  const longest = Math.max(...words.map((w) => w.length));
  const gap = 4;
  const box = Math.min(small ? 34 : 40, (width - gap * (longest - 1)) / longest);
  const across = small ? 4 : 6;
  const tile = Math.min(small ? 40 : 50, (width - 6 * (across - 1)) / across);
  return (
    <View style={{ width, alignItems: 'center', gap: small ? 8 : 12 }}>
      <Animated.View key={wrong} entering={wrong ? ZoomIn.duration(160) : undefined} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 14, rowGap: 6 }}>
        {words.map((w, k) => (
          <View key={k} style={{ flexDirection: 'row', gap }}>
            {w.map((i) => (
              <Tap
                key={i}
                accessibilityLabel={slots[i] === null ? t('world.draw.empty') : tiles[slots[i]]}
                onPress={() => take(i)}
                style={{
                  width: box,
                  height: box * 1.12,
                  borderRadius: 8,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: slots[i] === null ? 'rgba(255,243,224,0.12)' : CREAM,
                  borderWidth: 1.5,
                  borderColor: wrong && !slots.includes(null) ? '#F2718F' : 'rgba(255,224,184,0.5)',
                }}
              >
                <Text variant="bodyStrong" color="#3A2210" style={{ fontSize: box * 0.56, lineHeight: box * 0.8 }}>
                  {slots[i] === null ? '' : tiles[slots[i]]}
                </Text>
              </Tap>
            ))}
          </View>
        ))}
      </Animated.View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {tiles.map((ch, i) => {
          const used = slots.includes(i);
          return (
            <Tap
              key={i}
              accessibilityLabel={ch}
              accessibilityState={{ disabled: used }}
              disabled={used}
              onPress={() => lay(i)}
              testID={`tile-${i}`}
              style={[
                { width: tile, height: tile, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F6D9A8', opacity: used ? 0.18 : 1 },
                web({ boxShadow: used ? 'none' : '0 3px 0 #B98A52' }),
              ]}
            >
              <Text variant="bodyStrong" color="#3A2210" style={{ fontSize: tile * 0.5, lineHeight: tile * 0.72 }}>
                {ch}
              </Text>
            </Tap>
          );
        })}
      </View>
      <Tap
        accessibilityLabel={t('world.draw.empties')}
        onPress={() => set(need.map(() => null))}
        style={{ paddingHorizontal: 14, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,243,224,0.14)' }}
      >
        <Delete size={20} color={CREAM} />
      </Tap>
    </View>
  );
}

export function DrawView({ world, name }: GameHudProps) {
  const { t, i18n } = useTranslation();
  const { rtl } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: sw, height: sh } = useWindowDimensions();
  const hand = usePad((p) => p.hand);
  const g = useHud(world, (h) => h.game) as DrawHud | null;
  const session = useHud(world, (h) => h.session);
  const [tool, setTool] = useState({ c: 0, w: 1 });
  const tall = sh > sw;
  const small = sh < 480;
  const side = Math.max(insets.left, insets.right);
  const box = layout(sw, sh, insets.top, insets.bottom, side);
  const wordOf = (i: number) => t(`world.draw.${g?.level ?? 'easy'}.${i}`);
  useEffect(() => {
    const m = modeOf(world);
    if (!m) return;
    m.rect = { ...box, sw, sh };
    m.caption = wordOf;
  });
  if (!g || !session) return <Count world={world} n={4} name={name} />;

  const column = (sw - box.w) / 2 - 10 - side;
  const drawing = g.phase === 'draw' && g.pen;
  const guesses = g.phase === 'draw' && g.way === 'guess' && !g.pen;
  const time =
    g.phase === 'draw' && g.way !== 'free' ? (
      <Text variant="title" color={g.left <= 10 ? '#FF8FA6' : GOLD} style={{ ...SHADE, fontVariant: ['tabular-nums'] }}>
        {clock(g.left)}
      </Text>
    ) : null;
  const info = (
    <Plate style={{ borderRadius: 20, alignItems: 'center', gap: 2, maxWidth: tall ? sw - 24 : Math.max(150, column) }} testID="draw-info">
      {tall ? null : time}
      {g.way === 'guess' ? (
        <Text variant="caption" color="rgba(255,243,224,0.75)">
          {t('world.duel.round', { n: `${g.r + 1}/${ROUNDS}` })}
          {g.score ? ` · ${formatNumber(g.score, i18n.language, 0)} ★` : ''}
        </Text>
      ) : null}
      {g.way === 'halves' ? (
        <>
          <Text variant="bodyStrong" color={CREAM} align="center">
            {t(`world.draw.figure.${g.figure}`)}
          </Text>
          <Text variant="caption" color={GOLD} align="center">
            {t(g.half === 0 ? 'world.draw.top' : 'world.draw.bottom')}
          </Text>
        </>
      ) : g.way === 'guess' && g.phase === 'draw' ? (
        g.pen ? (
          <>
            <Text variant="bodyStrong" color={CREAM} align="center">
              {t('world.draw.draw', { word: g.word === null ? '' : wordOf(g.word) })}
            </Text>
            <Text variant="caption" color={GOLD} align="center" style={{ letterSpacing: 2 }}>
              {g.attempt.replace(/·/g, '') ? g.attempt : t('world.draw.looks', { name })}
            </Text>
          </>
        ) : (
          <Text variant="bodyStrong" color={CREAM} align="center">
            {t('world.draw.guess', { name })}
          </Text>
        )
      ) : g.way === 'free' ? (
        <Text variant="bodyStrong" color={CREAM} align="center">
          {t(g.alone ? 'world.draw.freeAlone' : 'world.draw.freeTwo', { name })}
        </Text>
      ) : null}
    </Plate>
  );
  const done =
    g.phase === 'draw' && g.way !== 'guess' ? (
      g.done ? (
        <Plate>
          <Text variant="caption" color={CREAM} align="center">
            {t('world.draw.waits', { name })}
          </Text>
        </Plate>
      ) : (
        <View style={{ gap: 6, alignItems: 'center' }}>
          {g.theirDone ? (
            <Text variant="caption" color={GOLD} style={SHADE}>
              {t('world.draw.theyDone', { name })}
            </Text>
          ) : null}
          <Button size="sm" icon={Check} label={t(g.way === 'free' ? 'world.draw.finish' : 'world.draw.ready')} onPress={() => modeOf(world)?.finish()} testID="draw-done" />
        </View>
      )
    ) : null;
  const word = g.word === null ? '' : wordOf(g.word);
  const guess =
    guesses && word ? (
      <Letters key={g.r} world={world} word={word} seed={session.seed + g.r} width={tall ? Math.min(sw - 24, 340) : Math.min(260, Math.max(140, column - 18))} small={!tall && small} />
    ) : null;
  const tools = drawing ? <Tools world={world} g={g} tool={tool} onTool={setTool} wide={tall ? null : 152} /> : null;
  // Tools lie under the thumb that does not paint.
  const left = hand === 'right';
  const at = (onLeft: boolean) => (onLeft ? { left: side + 6 } : { right: side + 6 }); // rtl: physical (sides of the sheet)

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <SheetView world={world} g={g} box={box} tool={tool} />
      {g.flat ? <Cover g={g} box={box} label={t('world.draw.hidden', { name })} /> : null}

      {g.phase === 'pick' ? (
        <View pointerEvents="box-none" style={[{ position: 'absolute', width: box.w, height: box.h, alignItems: 'center', justifyContent: 'center', gap: space[2] }, put(box.x, box.y)]}>
          {g.choices ? (
            <Animated.View entering={ZoomIn.duration(200)} style={{ alignItems: 'center', gap: space[2] }}>
              <Text variant="bodyStrong" color="#5A3A2E">
                {t('world.draw.choose')}
              </Text>
              {g.choices.map((w) => (
                <Button key={w} size="sm" label={wordOf(w)} onPress={() => modeOf(world)?.pick(w)} testID={`word-${w}`} />
              ))}
              <View style={{ width: 160, height: 5, borderRadius: 3, backgroundColor: 'rgba(90,58,46,0.18)', overflow: 'hidden' }}>
                <View
                  key={g.r}
                  style={[
                    { height: 5, backgroundColor: '#D9577F', width: '100%' },
                    web({
                      animationKeyframes: { from: { width: '100%' }, to: { width: '0%' } },
                      animationDuration: `${PICK_SECONDS}s`,
                      animationTimingFunction: 'linear',
                      animationFillMode: 'forwards',
                    }),
                  ]}
                />
              </View>
            </Animated.View>
          ) : (
            <Animated.View entering={FadeIn} style={{ alignItems: 'center', gap: space[2] }}>
              <Sticker emoji="🤔" size={72} />
              <Text variant="bodyStrong" color="#5A3A2E" align="center">
                {t('world.draw.choosing', { name })}
              </Text>
            </Animated.View>
          )}
        </View>
      ) : null}
      {g.phase === 'show' && g.way === 'guess' ? (
        <View pointerEvents="none" style={[{ position: 'absolute', width: box.w, height: box.h, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: space[3] }, put(box.x, box.y)]}>
          <Animated.View entering={ZoomIn.duration(240)} exiting={FadeOut}>
            <Plate tone={g.found ? 'gold' : 'rose'} style={{ backgroundColor: 'rgba(34,18,30,0.9)', alignItems: 'center', paddingHorizontal: space[4] }}>
              <Text variant="bodyStrong" color={g.found ? GOLD : CREAM}>
                {t(g.found ? 'world.draw.found' : 'world.draw.missed')}
              </Text>
              <Text variant="title" color={CREAM}>
                {word}
              </Text>
            </Plate>
          </Animated.View>
        </View>
      ) : null}

      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[2], start: space[3], end: space[3], zIndex: 3 }}>
        <Leave world={world} />
      </View>
      {g.phase === 'over' ? null : tall ? (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 58, start: 0, end: 0, alignItems: 'center' }}>
            {info}
          </View>
          {time ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 12, start: 0, end: 0, alignItems: 'center' }}>
              {time}
            </View>
          ) : null}
          <View
            pointerEvents="box-none"
            style={[{ position: 'absolute', start: 0, end: 0, bottom: insets.bottom + 8, alignItems: 'center', justifyContent: 'flex-start', gap: space[3] }, web({ top: box.y + box.h + 12 })]}
          >
            {tools}
            {guess ? (
              <Animated.View entering={FadeInDown}>
                <Plate style={{ borderRadius: 24, padding: 12, backgroundColor: 'rgba(30,16,28,0.74)' }}>{guess}</Plate>
              </Animated.View>
            ) : null}
            {done}
          </View>
        </>
      ) : (
        <>
          <View
            pointerEvents="box-none"
            style={[
              { position: 'absolute', bottom: insets.bottom + 8, top: insets.top + (left === rtl ? 8 : 58), justifyContent: 'center', width: Math.max(152, column), alignItems: 'center' },
              at(left),
            ]}
          >
            {tools}
          </View>
          <View
            pointerEvents="box-none"
            style={[
              {
                position: 'absolute',
                bottom: insets.bottom + 8,
                top: insets.top + (left === rtl ? 58 : 8),
                justifyContent: guess ? 'flex-start' : 'space-between',
                width: Math.max(150, column),
                alignItems: 'center',
                gap: space[2],
              },
              at(!left),
            ]}
          >
            {info}
            {guess ? <Plate style={{ borderRadius: 20, paddingHorizontal: 8, paddingVertical: 8, backgroundColor: 'rgba(30,16,28,0.7)' }}>{guess}</Plate> : null}
            {done}
          </View>
        </>
      )}

      <Count world={world} n={g.count} name={name} />
      {g.over ? (
        <Result
          aside
          title={t(g.way === 'guess' && !g.over.stars ? 'world.draw.nice' : 'world.draw.masterpiece')}
          stars={g.over.stars ?? undefined}
          lines={
            g.way === 'guess'
              ? [
                  { label: t('world.draw.words'), value: `${g.over.found}/${ROUNDS}`, gold: g.over.found >= ROUNDS - 2 },
                  { label: t('world.duel.score'), value: formatNumber(g.score, i18n.language, 0) },
                ]
              : []
          }
          deeds={[
            { label: t('world.again'), variant: 'primary', onPress: () => world.match.again(), testID: 'draw-again' },
            {
              label: t('world.draw.save'),
              onPress: () => void shareUri(modeOf(world)?.paper.canvas.toDataURL('image/png') ?? '', 'usverse.png', 'image/png', t('world.game.draw.name')),
              testID: 'draw-save',
            },
            { label: t('world.island'), onPress: () => world.match.leave(), testID: 'draw-home' },
          ]}
        />
      ) : null}
    </View>
  );
}
