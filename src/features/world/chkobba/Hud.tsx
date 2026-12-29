import { CircleQuestionMark } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Sheet, Sticker, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { formatNumber } from '@/i18n/format';
import type { World } from '../world';
import { rankOf } from '../duel/best';
import { CREAM, GOLD, Hold, KeyHint, Plate, Round, SHADE, useHud } from '../ui/glass';
import type { GameHudProps } from '../ui/GameHud';
import { Count, Leave, Result } from '../ui/play';
import { StakeCard } from '../ui/stake';
import { handOf, isWide, over } from './layout';
import { type CardsHud, type ChkobbaMode, type MoodName, MOODS } from './level';
import { kept } from './record';
import { type Card, letterOf, SUITS, suitOf } from './rules';

const web = (o: object) => o as ViewStyle;
const modeOf = (world: World) => world.island?.mode as unknown as ChkobbaMode | null;
const MARK = ['♦', '♥', '♠', '♣'];
const FACE: Record<MoodName, string> = { laugh: '😂', clap: '👏', oops: '😱', blow: '😘' };
const red = (c: Card) => suitOf(c) < 2;

/** A card as a word: 7♦ */
const Small = ({ c, size = 18 }: { c: Card; size?: number }) => (
  <View style={[{ backgroundColor: '#FFFBF1', borderRadius: 5, paddingHorizontal: 5, minWidth: size * 1.7 }, web({ direction: 'ltr', boxShadow: '0 1px 3px rgba(0,0,0,0.4)' })]}>
    <Text variant="bodyStrong" color={red(c) ? '#C01F30' : '#1F2430'} align="center" style={{ fontSize: size, lineHeight: size * 1.45 }}>
      {letterOf(c)}
      {MARK[suitOf(c)]}
    </Text>
  </View>
);

/** Shown for a moment, then gone: a shout, a feeling. */
function useFor<T extends { id: number }>(what: T | null, ms: number) {
  const [gone, setGone] = useState(0);
  const id = what?.id ?? 0;
  useEffect(() => {
    if (!id) return;
    const timer = setTimeout(() => setGone(id), ms);
    return () => clearTimeout(timer);
  }, [id, ms]);
  return what && gone !== id ? what : null;
}

function Moods({ world, open: always }: { world: World; open: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const all = MOODS.map((m) => (
    <Round
      key={m}
      emoji={FACE[m]}
      label={t(`world.chkobba.mood.${m}`)}
      size={42}
      onPress={() => {
        modeOf(world)?.react(m);
        setOpen(false);
      }}
      testID={`mood-${m}`}
    />
  ));
  return (
    <View style={{ gap: 6 }}>
      {always ? null : <Round emoji="😊" label={t('world.chkobba.mood.open')} size={42} onPress={() => setOpen(!open)} testID="mood" />}
      {always || open ? all : null}
    </View>
  );
}

/** Who took what: the four points of a deal, and the chkobbas. */
function Totals({ g, name, onNext }: { g: CardsHud; name: string; onNext: () => void }) {
  const { t, i18n } = useTranslation();
  const { height } = useWindowDimensions();
  const flat = height < 480;
  const a = g.tally;
  if (!a) return null;
  const n = (x: number) => formatNumber(x, i18n.language, 0);
  const rows: { id: string; me: string; you: string; who: 'me' | 'you' | 'both' | null }[] = [
    { id: 'karta', me: n(a.cards.me), you: n(a.cards.you), who: a.karta },
    { id: 'dinari', me: n(a.dinari.me), you: n(a.dinari.you), who: a.dinar },
    { id: 'bermila', me: n(a.sevens.me), you: n(a.sevens.you), who: a.bermila },
    { id: 'living', me: a.living === 'me' ? '✓' : '–', you: a.living === 'you' ? '✓' : '–', who: a.living },
    { id: 'sweeps', me: n(a.chkobba.me), you: n(a.chkobba.you), who: a.chkobba.me && a.chkobba.you ? 'both' : a.chkobba.me ? 'me' : a.chkobba.you ? 'you' : null },
  ];
  const cell = (text: string, on: boolean, strong = false) => (
    <Text variant={strong ? 'subhead' : 'bodyStrong'} color={on ? GOLD : 'rgba(255,243,224,0.72)'} align="center" style={{ width: 74, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
      {text}
    </Text>
  );
  return (
    <Plate
      tone="gold"
      testID="cards-count"
      style={{
        width: 340,
        maxWidth: '94%',
        paddingHorizontal: space[4],
        paddingVertical: flat ? space[3] : space[4],
        gap: flat ? 3 : space[2],
        borderRadius: 26,
        backgroundColor: 'rgba(34,18,30,0.94)',
      }}
    >
      <Text variant="subhead" color={CREAM} align="center">
        {t('world.chkobba.count', { n: n(g.deal + 1) })}
      </Text>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1 }} />
        {cell(t('games.you'), false)}
        {cell(name, false)}
      </View>
      {rows.map((r) => (
        <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <Text variant="bodyStrong" color={CREAM}>
              {t(`world.chkobba.point.${r.id}.name`)}
            </Text>
            <Text variant="caption" color="rgba(255,243,224,0.6)" numberOfLines={1} style={{ flexShrink: 1 }}>
              {t(`world.chkobba.point.${r.id}.what`)}
            </Text>
          </View>
          {cell(r.me, r.who === 'me' || r.who === 'both')}
          {cell(r.you, r.who === 'you' || r.who === 'both')}
        </View>
      ))}
      <View style={{ height: 1, backgroundColor: 'rgba(255,224,184,0.3)', marginVertical: 2 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text variant="bodyStrong" color={CREAM} style={{ flex: 1 }}>
          {t('world.chkobba.total')}
        </Text>
        {cell(`+${n(a.points.me)} → ${n(g.points.me)}`, g.points.me >= g.points.you, false)}
        {cell(`+${n(a.points.you)} → ${n(g.points.you)}`, g.points.you >= g.points.me, false)}
      </View>
      <View style={{ marginTop: space[1] }}>
        <Button size="sm" label={t(g.last ? 'world.chkobba.see' : 'world.chkobba.next')} onPress={onNext} testID="cards-next" />
      </View>
    </Plate>
  );
}

const RULES = ['play', 'worth', 'must', 'sweep', 'points'] as const;
function Rules({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={t('world.chkobba.rules.title')}>
      <View style={{ gap: space[3] }}>
        {RULES.map((r, i) => (
          <View key={r} style={{ flexDirection: 'row', gap: space[3], alignItems: 'flex-start' }}>
            <Sticker emoji={['🃏', '👑', '⚖️', '🧹', '🏆'][i]} size={26} />
            <Text variant="body" style={{ flex: 1 }}>
              {t(`world.chkobba.rules.${r}`)}
            </Text>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

export function CardsView({ world, name: partner }: GameHudProps) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: w, height: h } = useWindowDimensions();
  const g = useHud(world, (x) => x.game) as CardsHud | null;
  const keys = useHud(world, (x) => x.by) === 'keys';
  const [help, setHelp] = useState(false);
  const news = useFor(g?.phase === 'play' ? g.news : null, 2100);
  const said = useFor(g?.said ?? null, 2200);
  const side = world.input.hand;
  const spots = useMemo(() => handOf({ w, h, left: insets.left, right: insets.right, bottom: insets.bottom, hand: side }), [w, h, insets.left, insets.right, insets.bottom, side]);
  // Number keys lift the cards.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= 3 && !e.repeat) modeOf(world)?.touch(n - 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [world]);
  if (!g) return <Count world={world} n={4} name={partner} />;

  const wide = isWide({ w, h });
  const name = g.rival === 'mochi' ? t('world.race.mochi') : partner;
  const n = (x: number) => formatNumber(x, i18n.language, 0);
  const said_ = (c: Card) => t('world.chkobba.card', { rank: t(`world.chkobba.rank.${letterOf(c)}`), suit: t(`world.chkobba.suit.${SUITS[suitOf(c)]}`) });
  const first = spots[0];
  const box = { x: first.x - first.w / 2, width: spots[2].x - first.x + first.w };
  const roof = first.y - first.h / 2 - first.h * 0.22;
  // The playing hand's side of a lying phone, and the other one.
  const near = side === 'right' ? { right: insets.right + 12 } : { left: insets.left + 12 }; // rtl: physical
  const far = side === 'right' ? { left: insets.left + 12 } : { right: insets.right + 12 }; // rtl: physical
  const take = g.options[g.pick] ?? [];
  const playing = g.phase === 'play' && g.count === 0;

  const score = (
    <Plate style={{ borderRadius: 20, paddingVertical: 6, paddingHorizontal: 14 }} testID="cards-score">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        {(['me', 'you'] as const).map((who, i) => (
          <View
            key={who}
            style={{ alignItems: 'center', minWidth: 78, order: i * 2 } as ViewStyle}
            accessible
            accessibilityLabel={t('world.chkobba.has', { name: who === 'me' ? t('games.you') : name, points: n(g.points[who]), cards: n(g.taken[who]) })}
          >
            <Text variant="caption" weight="medium" color={who === 'me' ? GOLD : CREAM} numberOfLines={1} style={{ maxWidth: 96 }}>
              {who === 'me' ? t('games.you') : name}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={{ width: 10, height: 14, borderRadius: 2.5, borderWidth: 1.5, borderColor: '#F6EEDC', backgroundColor: '#2A5CB0' }} />
              <Text variant="caption" color="rgba(255,243,224,0.8)" style={{ fontVariant: ['tabular-nums'] }}>
                {n(g.taken[who])}
                {g.sweeps[who] ? `  🧹 ${n(g.sweeps[who])}` : ''}
              </Text>
            </View>
          </View>
        ))}
        <View style={{ order: 1, alignItems: 'center' } as ViewStyle}>
          <Text variant="subhead" color={CREAM} style={{ fontVariant: ['tabular-nums'] }}>
            {n(g.points.me)} – {n(g.points.you)}
          </Text>
          <Text variant="caption" color="rgba(255,243,224,0.6)">
            {g.goal ? t('world.chkobba.target', { n: n(g.goal) }) : t('world.chkobba.single')}
          </Text>
        </View>
      </View>
    </Plate>
  );
  const turn =
    playing && g.turn ? (
      <Animated.View key={g.turn} entering={FadeIn.duration(200)} exiting={FadeOut.duration(120)}>
        <Plate tone={g.turn === 'me' ? 'gold' : undefined} style={{ borderRadius: 14, paddingVertical: 3, paddingHorizontal: 12 }}>
          <Text variant="caption" weight="medium" color={g.turn === 'me' ? GOLD : CREAM}>
            {g.turn === 'me' ? t('world.chkobba.turn') : t('world.chkobba.theirs', { name })}
          </Text>
        </Plate>
      </Animated.View>
    ) : (
      <View style={{ height: 26 }} />
    );

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <View
        pointerEvents="box-none"
        style={[{ position: 'absolute', top: insets.top + space[2], zIndex: 4, flexDirection: 'row', gap: space[2], alignItems: 'flex-start' }, wide ? far : { start: 12 }]}
      >
        <Leave world={world} />
        <Round icon={CircleQuestionMark} label={t('world.chkobba.rules.title')} size={44} onPress={() => setHelp(true)} testID="cards-help" />
      </View>
      <View pointerEvents="none" style={[{ position: 'absolute', gap: 6, alignItems: 'center' }, wide ? { ...near, top: insets.top + 8 } : { start: 0, end: 0, top: insets.top + 58 }]}>
        {score}
        {turn}
      </View>

      {playing
        ? spots.map((s, i) => {
            const c = g.hand[i];
            if (c === null) return null;
            const up = g.lifted === i;
            return (
              <Hold
                key={i}
                onHold={(down) => down && modeOf(world)?.touch(i)}
                label={`${said_(c)}${up ? `. ${take.length ? t('world.chkobba.take', { count: take.length }) : t('world.chkobba.lay')}` : ''}`}
                testID={`card-${i}`}
                style={{ position: 'absolute', width: s.w, height: s.h * (up ? 1.17 : 1), zIndex: 2, ...over(s.x - s.w / 2, { top: s.y - s.h / 2 - (up ? s.h * 0.17 : 0) }) }}
              >
                {keys ? <KeyHint text={String(i + 1)} style={{ position: 'absolute', bottom: 4 }} /> : null}
              </Hold>
            );
          })
        : null}

      {playing && g.lifted !== null && g.turn === 'me' ? (
        // On the card itself: the thumb is already there.
        <View
          pointerEvents="box-none"
          style={[{ position: 'absolute', alignItems: 'center', zIndex: 4 }, over(spots[g.lifted].x - 100, { width: 200, top: spots[g.lifted].y + spots[g.lifted].h * 0.12 })]}
        >
          <Animated.View entering={ZoomIn.duration(140)}>
            <Button size="sm" label={take.length ? t('world.chkobba.take', { count: take.length }) : t('world.chkobba.lay')} onPress={() => modeOf(world)?.confirm()} testID="card-play" />
          </Animated.View>
        </View>
      ) : null}
      {playing ? (
        <View
          pointerEvents="box-none"
          style={[
            { position: 'absolute', alignItems: 'center', gap: 6, zIndex: 3 },
            over(Math.min(box.x, w - 300), { width: Math.max(box.width, 288), bottom: h - roof + (!wide && g.lifted === null ? first.h * 0.52 : 6) }),
          ]}
        >
          {g.lifted === null ? (
            g.turn === 'me' && g.left > 24 ? (
              <Animated.View entering={FadeIn.delay(700)} pointerEvents="none">
                <Plate>
                  <Text variant="caption" color={CREAM} align="center">
                    {t('world.chkobba.tap')}
                  </Text>
                </Plate>
              </Animated.View>
            ) : null
          ) : g.options.length > 1 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
              {g.options.slice(0, 6).map((o, k) => (
                <Hold
                  key={o.join()}
                  onHold={(down) => down && modeOf(world)?.choose(k)}
                  label={o.map(said_).join(' + ')}
                  testID={`take-${k}`}
                  style={{
                    flexDirection: 'row',
                    gap: 3,
                    padding: 5,
                    borderRadius: 11,
                    backgroundColor: 'rgba(28,16,26,0.82)',
                    borderWidth: 2,
                    borderColor: k === g.pick ? '#FFC04D' : 'rgba(255,224,184,0.28)',
                  }}
                >
                  {o.map((c) => (
                    <Small key={c} c={c} size={15} />
                  ))}
                </Hold>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {g.phase !== 'over' && g.count === 0 ? (
        <View pointerEvents="box-none" style={[{ position: 'absolute', zIndex: 3 }, wide ? { ...far, bottom: insets.bottom + 14 } : { end: 12, top: insets.top + 126, alignItems: 'flex-end' }]}>
          <Moods world={world} open={wide} />
        </View>
      ) : null}
      {said ? (
        <Animated.View
          key={`said${said.id}`}
          entering={ZoomIn.springify().damping(9)}
          exiting={FadeOut.duration(250)}
          pointerEvents="none"
          style={[
            { position: 'absolute' },
            said.who === 'you'
              ? over((wide && side === 'right' ? 0.44 : 0.62) * w, { top: h * (wide ? 0.12 : 0.17) })
              : over(wide ? box.x - 70 : box.x + box.width / 2 - 30, { top: wide ? roof + 20 : roof - 64 }),
          ]}
        >
          <Sticker emoji={FACE[said.mood]} size={60} />
        </Animated.View>
      ) : null}

      {news ? (
        <Animated.View
          key={news.id}
          entering={ZoomIn.springify().damping(8)}
          exiting={FadeOut.duration(260)}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[{ position: 'absolute', alignItems: 'center' }, over(0, { width: wide ? w * (side === 'right' ? 0.72 : 1.28) : w, top: h * (wide ? 0.3 : 0.36) })]}
        >
          <Text variant="hero" color={GOLD} align="center" style={{ ...SHADE, fontSize: news.kind === 'chkobba' ? (wide ? 62 : 58) : 38, lineHeight: news.kind === 'chkobba' ? 78 : 50 }}>
            {t(news.kind === 'chkobba' ? 'world.chkobba.shout' : 'world.chkobba.livingShout')}
          </Text>
          <Text variant="bodyStrong" color={CREAM} align="center" style={SHADE}>
            {news.who === 'me' ? t(`world.chkobba.by.${news.kind}.me`) : t(`world.chkobba.by.${news.kind}.you`, { name })}
          </Text>
        </Animated.View>
      ) : null}

      {g.instead && !g.over ? (
        <Animated.View
          entering={FadeInDown}
          pointerEvents="none"
          style={[{ position: 'absolute', alignItems: 'center' }, { start: 0, end: 0 }, wide ? { bottom: insets.bottom + 66 } : { top: insets.top + 152 }]}
        >
          <Plate>
            <Text variant="caption" color={CREAM}>
              {t('world.duel.instead', { name: partner })}
            </Text>
          </Plate>
        </Animated.View>
      ) : null}

      {g.phase === 'count' ? (
        <Animated.View
          entering={FadeInDown.duration(300)}
          style={{ position: 'absolute', top: insets.top, bottom: insets.bottom, start: 0, end: 0, alignItems: 'center', justifyContent: 'center', zIndex: 5 }}
          pointerEvents="box-none"
        >
          <Totals g={g} name={name} onNext={() => modeOf(world)?.goOn()} />
        </Animated.View>
      ) : null}
      <Count world={world} n={g.count} name={partner} />
      <Rules open={help} onClose={() => setHelp(false)} />
      {g.over ? (
        <Result
          aside
          title={g.over.won ? t('world.race.won') : t('world.race.lost', { name })}
          lines={[
            { label: t('world.duel.score'), value: `${n(g.points.me)} – ${n(g.points.you)}`, gold: g.over.won },
            ...(g.rival === 'mochi' && !g.instead ? [{ label: t('world.duel.rank'), value: `${n(rankOf({ ...kept(), reflex: null }))}/${n(10)}` }] : []),
          ]}
          extra={g.rival === 'you' ? <StakeCard world={world} won={g.over.won} name={partner} /> : null}
          deeds={[
            { label: t('world.again'), variant: 'primary', onPress: () => world.match.again(), testID: 'cards-again' },
            { label: t('world.island'), onPress: () => world.match.leave(), testID: 'cards-home' },
          ]}
        />
      ) : null}
    </View>
  );
}
