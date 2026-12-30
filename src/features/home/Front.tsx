import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ChevronDown } from 'lucide-react-native';
import { type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Sheet, Sticker, Tap, Text } from '@/design/components';
import { Rail } from '@/design/page';
import { Enamel, INK, Paper, MainKey, Sway } from '@/design/paper';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { useEvents } from '@/features/couple/api';
import { type Gesture, markOpened, NUDGE_EMOJI, useDeliveries } from '@/features/couple/Delivery';
import { useLetters } from '@/features/letters/api';
import { unread } from '@/features/letters/model';
import { useParallelDays } from '@/features/parallel/api';
import { stateOf } from '@/features/parallel/model';
import { AvatarQuestion } from '@/features/profile/AvatarQuestion';
import { useSession } from '@/features/session/store';
import { WorldBehind } from '@/features/stage/lazy';
import { islandCover } from '@/features/world/covers';
import type { BackdropHand, BackdropState } from '@/features/world/front/backdrop';
import { useFlight, useLastPicture } from '@/features/world/front/memory';
import { ANCHORS, fit, HOME, isWide, type Margins, type View as Look } from '@/features/world/front/view';
import { special } from '@/features/world/special';
import { daysBetween, hourIn, todayIn } from '@/i18n/format';
import type { NudgeKind } from '@/lib/types';
import { LoveRow, StartDateSheet, useSendLove } from './sections';

const HOME_VIEW: Look = { at: 'home' };
/** The bar at the bottom, and the main key above it. */
const BAR = 60;
const KEY = 54;
/** What one sends with one touch, and what comes back for what was received. */
const QUICK: NudgeKind[] = ['kiss', 'hug', 'flower'];

/**
 * The first page: our island, alive, as it is at this hour. Everything one can
 * open is a piece of paper in the picture; the page never says whether the
 * other one is here.
 */
export function Front({ width: w, height: h, focused, inSight, onMore }: { width: number; height: number; focused: boolean; inSight: boolean; onMore: () => void }) {
  const { t, i18n } = useTranslation();
  const { rtl } = useTheme();
  const insets = useSafeAreaInsets();
  const rail = useContext(Rail);
  const reduced = useReducedMotion();
  const me = useSession((s) => s.profile)!;
  const partner = useSession((s) => s.partner);
  const couple = useSession((s) => s.couple)!;
  const name = partner?.nickname || partner?.display_name || '';
  const today = todayIn(me.timezone);
  const events = useEvents().data;
  const evening = special(new Date(), couple.started_on, events);

  const [state, setState] = useState<BackdropState>('loading');
  const hand = useRef<BackdropHand>(null);
  const flight = useFlight(`${me.id} ${today}`);
  const flies = flight.due && !reduced;

  // ───── where everything lies in the picture
  const wide = isWide(w, h);
  const under = insets.bottom + (rail ? space[3] : Math.max(space[3] - insets.bottom, 0) + BAR + space[3]);
  const side = rail ? rail + space[3] + (rtl ? insets.right : insets.left) : 0;
  const margins = useMemo<Margins>(() => ({ bottom: under + KEY + space[3], left: rtl ? 0 : side, right: rtl ? side : 0 }), [under, side, rtl]);
  const shot = wide ? HOME.wide : HOME.tall;
  const on = fit(shot, w, h, margins);
  const spot = (p: { x: number; y: number }) => ({ x: on.x(p.x), y: on.y(p.y) });
  const at = ANCHORS[wide ? 'wide' : 'tall'];
  const [box, you, numbers, branch] = [spot(at.box), spot(at.you), spot(at.numbers), spot(at.branch)];

  // ───── the mailbox: what my partner sent comes first, then letters
  const queue = useDeliveries((s) => s.queue);
  const { drop, hold, box: keepIn } = useDeliveries.getState();
  const waiting = queue.find((q) => q.kind !== 'letter') as Gesture | undefined;
  const showing = focused && inSight && state !== 'off';
  useEffect(() => {
    hold(showing);
    return () => hold(false);
  }, [showing, hold]);
  const newest = queue.at(-1);
  useEffect(() => {
    if (!showing || !newest) return;
    hand.current?.ring();
    for (const q of queue) {
      // A letter that has just arrived is in the box: its paper says so. A gesture stays there until it is opened.
      if (q.kind === 'letter') drop(q.id);
      else keepIn(q.id, true);
    }
  }, [showing, newest, queue, drop, keepIn]);
  const letters = useLetters().data;
  const fresh = letters ? unread(letters, me.id) : [];
  const [gift, setGift] = useState<Gesture | null>(null);
  const mail = waiting
    ? t('nudges.received', { name, what: t(`nudges.kind.${waiting.kind}`) })
    : fresh.length > 1
      ? t('home.front.letters', { count: fresh.length, name })
      : fresh.length
        ? t('home.front.letter', { name })
        : null;
  const openBox = () => {
    if (!waiting) return router.push(fresh.length === 1 ? `/letters/${fresh[0].id}` : '/letters');
    // Without the living picture it opens in its envelope, as everywhere else.
    if (state !== 'there') {
      keepIn(waiting.id, false);
      return hold(false);
    }
    setGift(waiting);
    drop(waiting.id);
    // Opened is opened: it never comes back, whatever happens next.
    void markOpened(waiting.at);
  };

  const mission = useParallelDays(today).data;
  const asked = mission ? stateOf(mission.entries, me.id, today) : null;
  const question = asked === 'todo' ? t('home.front.mission') : asked === 'yourTurn' ? t('home.front.missionTurn', { name }) : asked === 'revealed' ? t('home.front.missionOpen') : null;

  // ───── touching my partner
  const [touching, setTouching] = useState(false);
  const [others, setOthers] = useState(false);
  const send = useSendLove((k) => hand.current?.give(k));
  const [dates, setDates] = useState(false);

  const days = couple.started_on ? daysBetween(couple.started_on, today) : -1;
  const counted = new Intl.NumberFormat(i18n.language).format(days);
  const alive = state === 'there';
  const still = useLastPicture(flies ? null : `${couple.id} ${me.id} ${today}`, wide ? 'wide' : 'tall');
  const look = useMemo<Look>(() => (gift ? { at: 'gift', kind: gift.kind } : HOME_VIEW), [gift]);
  const busy = !!gift || state === 'flying';
  /** The gestures one can send stand above us, or beside us where there is no sky left. */
  const row = {
    x: Math.min(w - 312 - space[2] - margins.right, Math.max(space[2] + margins.left, wide ? you.x - 76 * on.s - 312 : you.x - 200)),
    y: Math.max(insets.top + space[3], wide ? you.y - 6 : you.y - 118 * on.s),
  };

  return (
    <View style={{ width: w, height: h, overflow: 'hidden', backgroundColor: '#20233F' }}>
      <AvatarQuestion ready={focused && inSight && !gift && (state === 'there' || state === 'off')} />
      <Image source={still ?? islandCover(hourIn(me.timezone))} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={still ? 'center' : 'bottom'} />
      <View
        pointerEvents="none"
        aria-hidden
        style={[StyleSheet.absoluteFill, { opacity: state === 'loading' || state === 'off' ? 0 : 1, transitionProperty: 'opacity', transitionDuration: '700ms' } as object]}
      >
        <WorldBehind
          view={look}
          fly={flies}
          margins={margins}
          awake={focused && inSight}
          keep={`${couple.id} ${me.id} ${today}`}
          hand={hand}
          onState={(s) => {
            setState(s);
            if (s === 'there') flight.done();
          }}
        />
      </View>
      <LinearGradient pointerEvents="none" colors={['rgba(14,18,44,0)', 'rgba(14,18,44,0.62)']} style={{ position: 'absolute', start: 0, end: 0, bottom: 0, height: Math.min(330, h * 0.45) }} />

      {state === 'flying' ? (
        <Pressable onPress={() => hand.current?.land()} accessibilityRole="button" accessibilityLabel={t('home.front.skip')} testID="front-skip" style={StyleSheet.absoluteFill} />
      ) : null}
      {state === 'loading' && !still && !mail ? (
        <Animated.View exiting={FadeOut.duration(400)} pointerEvents="none" style={{ position: 'absolute', start: space[6], end: space[6], bottom: margins.bottom + space[5] }}>
          <Text variant="subhead" align="center" color="#FFFFFF" style={{ textShadow: '0 1px 8px rgba(20,16,50,0.8)' } as object}>
            {t('home.front.arriving')}
          </Text>
        </Animated.View>
      ) : null}

      {busy ? null : (
        <>
          {touching ? <Pressable onPress={() => setTouching(false)} accessibilityLabel={t('common.close')} style={StyleSheet.absoluteFill} /> : null}
          {alive ? (
            <Tap
              pressScale={1}
              onPress={() => setTouching(!touching)}
              accessibilityLabel={t('home.front.touch', { name })}
              accessibilityState={{ expanded: touching }}
              testID="front-partner"
              // rtl: physical (a place in the picture)
              style={{ position: 'absolute', left: you.x - Math.max(24, 34 * on.s), top: you.y - 12 * on.s, width: Math.max(48, 68 * on.s), height: 172 * on.s }}
            />
          ) : null}

          {question && !touching ? (
            // rtl: physical (it hangs from the branch in the picture)
            <Sway drop={52} style={{ position: 'absolute', left: branch.x, top: branch.y, width: 132 }}>
              <View style={{ position: 'absolute', top: -58, start: 65, width: 1.6, height: 70, backgroundColor: '#E9D8B4' }} />
              <Tap onPress={() => router.push('/parallel')} accessibilityLabel={question} testID="front-question">
                <Paper shape="hang" style={{ paddingTop: 24, paddingBottom: 13, paddingHorizontal: 13 }}>
                  <Text variant="label" weight="bold" color={INK} align="center">
                    {question}
                  </Text>
                </Paper>
              </Tap>
            </Sway>
          ) : null}

          {evening ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + space[3], start: space[4] + side, end: space[4], alignItems: 'flex-end' }}>
              <Enamel>
                <Text variant="label" color="#FFFFFF" testID="today">
                  {t(`world.special.home.${evening.id}`, { n: evening.n, title: evening.title })}
                </Text>
              </Enamel>
            </View>
          ) : null}

          {/* rtl: physical (under the numbers in the picture) */}
          <View pointerEvents="box-none" style={{ position: 'absolute', left: numbers.x - 150, width: 300, top: numbers.y, alignItems: 'center' }}>
            <Tap
              onPress={() => setDates(true)}
              accessibilityLabel={days >= 0 ? `${t('home.front.daysFull', { count: days })}. ${t('home.daysEdit')}` : t('home.setStart')}
              testID="front-days"
              hitSlop={10}
            >
              <Enamel>
                <Text variant="bodyStrong" color="#FFFFFF" style={{ fontFamily: i18n.language === 'ar' ? undefined : 'Fraunces_600SemiBold', fontSize: 17 }}>
                  {days < 0 ? t('home.front.since') : alive || still ? t('home.front.days', { count: days }) : `${counted} ${t('home.front.days', { count: days })}`}
                </Text>
              </Enamel>
            </Tap>
          </View>

          {alive || mail ? (
            <Mailbox
              box={box}
              label={mail}
              write={t('home.front.write', { name })}
              emoji={waiting ? NUDGE_EMOJI[waiting.kind] : null}
              left={margins.left}
              clear={numbers.y + 42}
              scale={wide ? on.s * 0.5 : on.s}
              onPress={openBox}
            />
          ) : null}

          {touching ? (
            // rtl: physical (beside my partner in the picture)
            <Animated.View entering={reduced ? FadeIn : ZoomIn.duration(220)} style={{ position: 'absolute', left: row.x, top: row.y, flexDirection: 'row', gap: space[2] }}>
              {QUICK.map((k) => (
                <Choice
                  key={k}
                  emoji={NUDGE_EMOJI[k]}
                  label={t(`nudges.kind.${k}`)}
                  hint={t(`nudges.send.${k}`)}
                  testID={`front-send-${k}`}
                  onPress={() => {
                    setTouching(false);
                    send(k);
                  }}
                />
              ))}
              <Choice
                emoji="💞"
                label={t('home.front.love')}
                hint={t('home.front.love')}
                testID="front-send-more"
                onPress={() => {
                  setTouching(false);
                  setOthers(true);
                }}
              />
            </Animated.View>
          ) : null}

          <View style={{ position: 'absolute', start: space[5] + (rail ? rail + space[3] : 0), end: space[5], bottom: under, flexDirection: 'row', justifyContent: 'center', gap: space[3] }}>
            <MainKey label={t('home.front.walk')} onPress={() => router.push('/island')} testID="open-island" style={{ flex: 1, maxWidth: 320 }} />
            <Tap
              onPress={onMore}
              accessibilityLabel={t('home.front.more')}
              testID="front-more"
              style={{ width: KEY, height: KEY, borderRadius: KEY / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.94)' }}
            >
              <ChevronDown size={26} strokeWidth={2.4} color={INK} />
            </Tap>
          </View>
        </>
      )}

      {gift ? (
        <Received
          gift={gift}
          name={name}
          wide={wide}
          bottom={under}
          side={side}
          onDone={(back) => {
            setGift(null);
            if (back) send(back);
          }}
        />
      ) : null}
      <StartDateSheet open={dates} onClose={() => setDates(false)} />
      <Sheet open={others} onClose={() => setOthers(false)} title={t('home.sendLove', { name })}>
        <LoveRow
          title={false}
          onSent={(k) => {
            setOthers(false);
            hand.current?.give(k);
          }}
        />
      </Sheet>
    </View>
  );
}

/** A paper on a cord says what is in the box; the box itself opens too. */
function Mailbox({
  box,
  label,
  write,
  emoji,
  left,
  clear,
  scale,
  onPress,
}: {
  box: { x: number; y: number };
  label: string | null;
  write: string;
  emoji: string | null;
  left: number;
  /** Nothing above this height: the sign under the numbers is there. */
  clear: number;
  scale: number;
  onPress: () => void;
}) {
  const tip = box.x - 64 * scale;
  const middle = Math.max(box.y + 44 * scale, clear + 22);
  const dy = middle - box.y;
  const reach = Math.max(56, 100 * scale);
  return (
    <>
      <Tap
        pressScale={1}
        onPress={onPress}
        accessibilityLabel={label ?? write}
        testID="front-mailbox"
        // rtl: physical (a place in the picture)
        style={{ position: 'absolute', left: box.x - reach / 2, top: box.y - 8 * scale, width: reach, height: Math.max(56, 112 * scale) }}
      />
      {label ? (
        <>
          <View
            pointerEvents="none"
            // rtl: physical (from the paper to the box in the picture)
            style={{ position: 'absolute', top: box.y, left: tip - 14, width: 100 }}
          >
            <Svg width={100} height={dy + 30}>
              <Path d={`M1 ${dy}C 16 ${dy + 18 * scale} ${30 * scale + 6} ${dy + 10 * scale} ${50 * scale + 8} ${34 * scale}`} fill="none" stroke="#EAD9B6" strokeWidth={1.6} />
            </Svg>
          </View>
          <Animated.View
            entering={FadeIn.duration(300)}
            // rtl: physical (its tip points to the box in the picture)
            style={{ position: 'absolute', left: left + space[3], width: tip - left - space[3], top: middle - 22, alignItems: 'flex-end', direction: 'ltr' } as object}
          >
            <Tap onPress={onPress} accessibilityElementsHidden aria-hidden tabIndex={-1} testID="front-mail" style={{ transform: [{ rotate: '-2.5deg' }] }}>
              <Paper
                shape="right"
                // rtl: physical (its hole is on the side of the box)
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingVertical: 10, paddingLeft: 14, paddingRight: 28 }}
              >
                {emoji ? <Sticker emoji={emoji} size={24} /> : null}
                <Text variant="label" weight="bold" color={INK} numberOfLines={2} style={{ flexShrink: 1 }}>
                  {label}
                </Text>
              </Paper>
            </Tap>
          </Animated.View>
        </>
      ) : null}
    </>
  );
}

function Choice({ emoji, label, hint, onPress, testID }: { emoji: string; label: string; hint: string; onPress: () => void; testID: string }) {
  return (
    <Tap onPress={onPress} accessibilityLabel={hint} testID={testID}>
      <Paper shape="card" style={{ width: 72, minHeight: 80, alignItems: 'center', justifyContent: 'center', paddingVertical: 7, gap: 2 }}>
        <Sticker emoji={emoji} size={40} />
        <Text variant="caption" weight="bold" color={INK} align="center" numberOfLines={2} style={{ fontSize: 12, lineHeight: 15 }}>
          {label}
        </Text>
      </Paper>
    </Tap>
  );
}

/** What my partner sent, while their figure does it in front of me. */
function Received({ gift, name, wide, bottom, side, onDone }: { gift: Gesture; name: string; wide: boolean; bottom: number; side: number; onDone: (back: NudgeKind | null) => void }) {
  const { t } = useTranslation();
  const others = (gift.kinds ?? []).filter((k) => k !== gift.kind).slice(0, 4);
  const back = QUICK.includes(gift.kind) ? gift.kind : 'kiss';
  const line = (children: ReactNode) => <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>{children}</View>;
  return (
    <Animated.View
      entering={FadeIn.delay(500).duration(300)}
      style={wide ? { position: 'absolute', end: space[6], width: 330, bottom: space[6] } : { position: 'absolute', start: space[4] + side, end: space[4], bottom, alignItems: 'center' }}
      testID="front-gift"
    >
      <Paper shape="card" style={{ width: '100%', maxWidth: 420, padding: space[5], gap: space[3] }}>
        <Text variant="headline" align="center" color={INK} accessibilityLiveRegion="polite">
          {t('nudges.received', { name, what: t(`nudges.kind.${gift.kind}`) })}
        </Text>
        {others.length || gift.more
          ? line(
              <>
                {others.map((k) => (
                  <Sticker key={k} emoji={NUDGE_EMOJI[k]} size={30} />
                ))}
                {gift.more ? (
                  <Text variant="label" color={INK}>
                    {t('nudges.more', { count: gift.more })}
                  </Text>
                ) : null}
              </>,
            )
          : null}
        <MainKey label={t('home.front.return', { what: t(`nudges.kind.${back}`) })} onPress={() => onDone(back)} testID="gift-return" />
        <Tap onPress={() => onDone(null)} accessibilityLabel={t('home.front.back')} testID="gift-close" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text variant="label" align="center" color="#51608F">
            {t('home.front.back')}
          </Text>
        </Tap>
      </Paper>
    </Animated.View>
  );
}
