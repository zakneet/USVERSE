import { useRouter } from 'expo-router';
import { CalendarHeart, ChevronRight, House, Lock, PenLine, Plus, Sparkles, Wine } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { Avatar, Button, Chip, CouplePortrait, Field, FloatingSticker, SectionTitle, Sheet, Surface, Tap, Text, toast, Sticker } from '@/design/components';
import { DateInput } from '@/design/components/DateInput';
import { accentOf, useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { useAddEvent, useCheckins, useEvents, useFolders, useItemCounts, useProjects, useSendNudge } from '@/features/couple/api';
import { NUDGE_EMOJI } from '@/features/couple/Delivery';
import { useDateLikes, usePlannedDates, usePlanTitle } from '@/features/datelab/api';
import { groupDates, matches } from '@/features/datelab/model';
import { useFuture } from '@/features/future/api';
import { useStorySource } from '@/features/story/api';
import { describe } from '@/features/story/describe';
import { milestones, timeline } from '@/features/story/model';
import { nextUnlock, progressFor } from '@/features/universe/progress';
import { onThisDay, sparkOfDay } from './moment';
import { deck, GAME_IDS, GAMES, type GameId } from '@/features/games/model';
import { GAME_STICKER } from '@/features/games/ui/icons';
import { isMyTurn } from '@/features/games/turn';
import { useGameList, useTurns } from '@/features/games/useGame';
import { useLetters } from '@/features/letters/api';
import { useLoveWeek } from '@/features/love/api';
import { splitWeeks } from '@/features/love/model';
import { useSongs } from '@/features/songs/api';
import { daysUntil, nextCapsule, unread } from '@/features/letters/model';
import { useParallelDays } from '@/features/parallel/api';
import { missionFor, stateOf } from '@/features/parallel/model';
import { useSession } from '@/features/session/store';
import { daysBetween, formatCalendarDate, isolate, nextAnniversary, relativeDays, todayIn } from '@/i18n/format';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { EventKind, Mood, MoodCheckin, NudgeKind } from '@/lib/types';

export const MOOD_GLYPH: Record<Mood, string> = { sunny: '☀️', calm: '🌤️', cloudy: '☁️', rainy: '🌧️', stormy: '⛈️', sparkly: '✨' };

// ───────────────────────────────── since when
export function StartDateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const couple = useSession((s) => s.couple)!;
  const tz = useSession((s) => s.profile?.timezone ?? 'UTC');
  const setCouple = useSession((s) => s.setCouple);
  const [date, setDate] = useState<string | null>(couple.started_on);
  const [busy, setBusy] = useState(false);
  const today = todayIn(tz);
  const anniversary = couple.started_on ? nextAnniversary(couple.started_on, today) : null;

  async function save() {
    if (!date) return;
    setBusy(true);
    const { data, error } = await supabase.from('couples').update({ started_on: date }).eq('id', couple.id).select().single();
    setBusy(false);
    if (error) toast({ title: t(errorKey(error)), tone: 'danger' });
    else {
      setCouple(data);
      onClose();
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('home.startTitle')}>
      {anniversary ? (
        <Text variant="bodyStrong">
          {anniversary.inDays === 0
            ? t('home.anniversaryToday', { years: anniversary.years })
            : t('home.anniversaryIn', { years: anniversary.years, when: relativeDays(anniversary.inDays, i18n.language) })}
        </Text>
      ) : null}
      <Text tone="muted">{t('home.startBody')}</Text>
      <DateInput label={t('home.startLabel')} value={date} onChange={setDate} />
      <Button label={t('common.save')} onPress={save} loading={busy} disabled={!date || daysBetween(date, today) < 0} />
    </Sheet>
  );
}

// ───────────────────────────────── a thought for today, and what happened on this day
export function MomentCard() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const couple = useSession((s) => s.couple)!;
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const name = partner?.nickname || partner?.display_name || '';
  const src = useStorySource();
  const tz = me?.timezone ?? 'UTC';
  const today = todayIn(tz);
  const memory = src.data ? onThisDay(timeline(src.data, tz), today) : null;
  const told = memory ? describe(memory.moment, { t, name, mine: 'from' in memory.moment && memory.moment.from === me?.id, coupleId: couple.id, listFormat: (l) => l.join(', ') }) : null;
  return (
    <View style={{ gap: space[3] }}>
      <Text variant="quote" testID="home-spark">
        {t(`home.spark.${sparkOfDay(couple.id, today)}`, { name })}
      </Text>
      {memory && told ? (
        <Tap
          onPress={() => (told.href ? router.push(told.href) : undefined)}
          disabled={!told.href}
          dimWhenDisabled={false}
          accessibilityLabel={`${t('home.us.onThisDay', { count: memory.years })}: ${told.title}`}
          testID="home-on-this-day"
        >
          <Surface style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Sticker emoji={told.emoji} size={40} />
            <View style={{ flex: 1 }}>
              <Text variant="caption" tone="muted">
                {t('home.us.onThisDay', { count: memory.years })}
              </Text>
              <Text variant="bodyStrong" numberOfLines={2}>
                {told.title}
              </Text>
            </View>
            {told.href ? <ChevronRight size={18} color={colors.textMuted} /> : null}
          </Surface>
        </Tap>
      ) : null}
    </View>
  );
}

// ───────────────────────────────── what grows next on our island
export function IslandLevel() {
  const { t } = useTranslation();
  const { colors, accent } = useTheme();
  const progress = progressFor(useSession((s) => s.world?.sparks ?? 0));
  const next = nextUnlock(progress.level);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodyStrong">{t('home.level', { level: progress.level })}</Text>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceSunken, overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(4, progress.ratio * 100)}%`, height: 8, borderRadius: 4, backgroundColor: accent.base }} />
      </View>
      <Text variant="caption" tone="muted">
        {next ? t('home.nextUnlock', { count: progress.remaining, what: t(`universe.unlock.${next.key}`) }) : t('home.allUnlocked')}
      </Text>
    </View>
  );
}

// ───────────────────────────────── one-tap love
export const NUDGES: NudgeKind[] = ['hug', 'kiss', 'thinking', 'miss', 'flower', 'laugh', 'proud'];

const NUDGE_TINT: Record<NudgeKind, keyof typeof accents> = { hug: 'honey', kiss: 'rose', thinking: 'lavender', proud: 'peach', miss: 'sky', flower: 'mint', laugh: 'honey' };

function NudgeButton({ kind, onSend }: { kind: NudgeKind; onSend: (k: NudgeKind) => void }) {
  const { t } = useTranslation();
  const { dark } = useTheme();
  const s = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Tap
      haptic="medium"
      accessibilityLabel={t(`nudges.send.${kind}`)}
      onPress={() => {
        s.value = withSequence(withSpring(1.35, { damping: 5 }), withSpring(1));
        onSend(kind);
      }}
      style={{ alignItems: 'center', gap: 4, width: 64 }}
      testID={`nudge-${kind}`}
    >
      <Animated.View
        style={[
          { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? accents[NUDGE_TINT[kind]].ink : accents[NUDGE_TINT[kind]].soft },
          style,
        ]}
      >
        <Sticker emoji={NUDGE_EMOJI[kind]} size={46} />
      </Animated.View>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {t(`nudges.kind.${kind}`)}
      </Text>
    </Tap>
  );
}

export function LoveRow({ title = true, onSent }: { title?: boolean; onSent?: (k: NudgeKind) => void }) {
  const { t } = useTranslation();
  const partner = useSession((s) => s.partner);
  const send = useSendLove(onSent);
  return (
    <View>
      {title ? <SectionTitle title={t('home.sendLove', { name: partner?.display_name ?? '' })} /> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
        {NUDGES.map((k) => (
          <NudgeButton key={k} kind={k} onSend={send} />
        ))}
      </ScrollView>
    </View>
  );
}
/** Sends a gesture, and says so once it has really left. */
export function useSendLove(onSent?: (k: NudgeKind) => void) {
  const { t } = useTranslation();
  const partner = useSession((s) => s.partner);
  const send = useSendNudge();
  return (kind: NudgeKind) =>
    send.mutate(kind, {
      onSuccess: () => {
        const said = t('nudges.sent', { what: t(`nudges.kind.${kind}`), name: partner?.display_name ?? '' });
        toast({ title: said[0].toUpperCase() + said.slice(1) });
        onSent?.(kind);
      },
      onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
    });
}

// ───────────────────────────────── emotional weather (voluntary)
export function WeatherPair() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile)!;
  const partner = useSession((s) => s.partner);
  const { data } = useCheckins();
  const mine = data?.find((c) => c.user_id === me.id);
  const theirs = data?.find((c) => c.user_id !== me.id && c.shared);
  const cell = (who: string, c: MoodCheckin | undefined, avatar: React.ReactNode, isMe: boolean) => (
    <Tap
      onPress={isMe ? () => router.push('/checkin') : undefined}
      disabled={!isMe}
      dimWhenDisabled={false}
      pressScale={0.97}
      accessibilityLabel={c ? `${who}: ${t(`checkin.mood.${c.mood}`)}` : who}
      style={{ flex: 1 }}
    >
      <Surface lift="flat" tone="alt" style={{ gap: space[2], minHeight: 112 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          {avatar}
          <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
            {who}
          </Text>
        </View>
        {c ? (
          <>
            <Sticker emoji={MOOD_GLYPH[c.mood]} size={38} />
            <Text variant="caption" tone="muted">
              {t(`checkin.mood.${c.mood}`)}
              {c.need ? ` · ${t(`checkin.need.${c.need}`)}` : ''}
            </Text>
          </>
        ) : (
          <Text variant="caption" tone="subtle">
            {isMe ? t('home.checkInCta') : t('home.notShared')}
          </Text>
        )}
      </Surface>
    </Tap>
  );
  return (
    <View>
      <SectionTitle title={t('home.weather')} />
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        {cell(t('common.you'), mine, <Avatar spec={me.avatar} accent={me.accent} size={24} ring={false} />, true)}
        {cell(partner?.display_name ?? '', theirs, <Avatar spec={partner?.avatar} accent={partner?.accent} size={24} ring={false} seed={3} />, false)}
      </View>
      {theirs?.need ? (
        <Text variant="caption" tone="love" style={{ marginTop: space[2] }} color={colors.love}>
          {t(`checkin.suggest.${theirs.need}`, { name: partner?.display_name ?? '' })}
        </Text>
      ) : null}
    </View>
  );
}

// ───────────────────────────────── parallel day
export function ParallelDayCard() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const coupleId = useSession((s) => s.couple?.id ?? '');
  const today = todayIn(me?.timezone ?? 'UTC');
  const { data } = useParallelDays(today);
  const name = partner?.nickname || partner?.display_name || '';
  const state = me && data ? stateOf(data.entries, me.id, today) : 'todo';
  const mission = missionFor(coupleId, today);
  const status = t(`parallel.home.${state}`, { name });
  const action = state === 'revealed' ? t('parallel.home.see') : state === 'waiting' ? t('parallel.home.open') : t('parallel.home.do');
  return (
    <Surface tone="paper" style={{ gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <Sparkles size={16} color={colors.love} />
        <Text variant="overline" color={colors.love}>
          {t('parallel.title')}
        </Text>
      </View>
      <Text variant="quote" color={colors.memoryInk}>
        {t(`parallel.m.${mission}`)}
      </Text>
      <Text variant="caption" tone="muted" testID="home-parallel-status">
        {status}
      </Text>
      <Button
        label={action}
        variant={state === 'revealed' || state === 'yourTurn' ? 'primary' : 'secondary'}
        size="sm"
        icon={state === 'revealed' ? Sparkles : state === 'waiting' ? Lock : PenLine}
        onPress={() => router.push('/parallel')}
        style={{ alignSelf: 'flex-start' }}
        testID="home-parallel"
      />
    </Surface>
  );
}

// ───────────────────────────────── plan together
export function PlanTogether() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const me = useSession((s) => s.profile);
  const today = todayIn(me?.timezone ?? 'UTC');
  const plans = usePlannedDates();
  const planTitleOf = usePlanTitle();
  const likes = useDateLikes();
  const future = useFuture();
  const next = groupDates(plans.data ?? [], today).upcoming[0];
  const matchCount = me ? matches(likes.data ?? [], me.id).length : 0;
  const dreams = (future.data?.items ?? []).filter((i) => i.status !== 'done').length;
  const dateLine = next
    ? `${formatCalendarDate(next.planned_on!, i18n.language, 'medium')} · ${planTitleOf(next)}`
    : matchCount
      ? t('dates.home.matches', { count: matchCount })
      : t('dates.home.empty');
  const futureLine = dreams ? t('future.home.count', { count: dreams }) : t('future.home.empty');
  const tile = (title: string, line: string, emoji: string, tint: (typeof accents)[keyof typeof accents], onPress: () => void, testID: string) => (
    <Tap onPress={onPress} pressScale={0.97} accessibilityRole="button" accessibilityLabel={`${title}. ${line}`} style={{ flex: 1 }} testID={testID}>
      <View style={{ flex: 1, minHeight: 132, padding: space[4], gap: space[2], borderRadius: radius.xl, backgroundColor: tint.soft }}>
        <Sticker emoji={emoji} size={40} />
        <Text variant="bodyStrong" color={tint.ink}>
          {title}
        </Text>
        <Text variant="caption" color={tint.ink} numberOfLines={2} style={{ opacity: 0.85 }}>
          {line}
        </Text>
      </View>
    </Tap>
  );
  return (
    <View>
      <SectionTitle title={t('home.planTogether')} />
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        {tile(t('dates.title'), dateLine, '🥂', accents.peach, () => router.push('/dates'), 'home-dates')}
        {tile(t('future.title'), futureLine, '🌠', accents.lavender, () => router.push('/future'), 'home-future')}
      </View>
    </View>
  );
}

// ───────────────────────────────── close to the heart: love check-in, our songs, a surprise
export function CloseToHeart() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, dark, rtl } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const name = partner?.nickname || partner?.display_name || '';
  const love = useLoveWeek();
  const songs = useSongs();
  const week = love.data && me ? splitWeeks(love.data.rows, me.id, love.data.week) : null;
  const loveLine = !week
    ? t('love.home.idle')
    : week.theirs && week.mine?.shared
      ? t('love.home.swapped', { name })
      : week.mine
        ? week.mine.shared
          ? t('love.home.waiting', { name })
          : t('love.home.kept')
        : love.data?.partnerReady
          ? t('love.home.partnerReady', { name })
          : t('love.home.idle');
  const ours = songs.data?.find((s) => s.is_ours);
  const songLine = ours ? isolate(ours.title) : songs.data?.length ? t('songs.home.count', { count: songs.data.length }) : t('songs.home.empty');
  const fresh = !!love.data?.partnerReady && !week?.mine;

  const tile = (title: string, line: string, emoji: string, tint: (typeof accents)[keyof typeof accents], onPress: () => void, testID: string, glow?: boolean) => (
    <Tap onPress={onPress} pressScale={0.97} accessibilityRole="button" accessibilityLabel={`${title}. ${line}`} style={{ flex: 1 }} testID={testID}>
      <View style={{ flex: 1, minHeight: 140, padding: space[4], gap: space[2], borderRadius: radius.xl, backgroundColor: tint.soft, borderWidth: 2, borderColor: glow ? colors.love : 'transparent' }}>
        <Sticker emoji={emoji} size={40} />
        <Text variant="bodyStrong" color={tint.ink}>
          {title}
        </Text>
        <Text variant="caption" color={tint.ink} numberOfLines={3} style={{ opacity: 0.85 }}>
          {line}
        </Text>
      </View>
    </Tap>
  );
  return (
    <View>
      <SectionTitle title={t('home.closeToHeart')} />
      <View style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', gap: space[3] }}>
          {tile(t('love.title'), loveLine, '🤗', accents.rose, () => router.push('/love'), 'home-love', fresh)}
          {tile(t('songs.title'), songLine, '🎶', accents.sky, () => router.push('/songs'), 'home-songs')}
        </View>
        <Tap
          onPress={() => router.push({ pathname: '/letters/write', params: { kind: 'surprise' } })}
          pressScale={0.98}
          accessibilityRole="button"
          accessibilityLabel={`${t('letters.kind.surprise')}. ${t('letters.home.surprise', { name })}`}
          testID="home-surprise"
        >
          <LinearGradient
            colors={dark ? ['#5B3A52', '#7A3A5C'] : ['#FFE3D3', '#FAD3E1']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: radius.xl, padding: space[4], flexDirection: 'row', alignItems: 'center', gap: space[3], overflow: 'hidden' }}
          >
            <FloatingSticker emoji="🎁" size={64} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="subhead" color={dark ? '#FFFFFF' : accents.peach.ink}>
                {t('letters.kind.surprise')}
              </Text>
              <Text variant="caption" color={dark ? '#F6E6EE' : accents.peach.ink} style={{ opacity: 0.9 }}>
                {t('letters.home.surprise', { name })}
              </Text>
            </View>
            <ChevronRight size={20} color={dark ? '#FFFFFF' : accents.peach.ink} style={rtl ? { transform: [{ scaleX: -1 }] } : undefined} />
          </LinearGradient>
        </Tap>
      </View>
    </View>
  );
}

// ───────────────────────────────── our story
const PAPER_INK = '#3B2A22';
export function StoryCard() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const tz = useSession((s) => s.profile?.timezone ?? 'UTC');
  const { data } = useStorySource();
  const reached = data ? milestones(data, tz, GAME_IDS.length).filter((m) => m.reached) : [];
  const latest = reached.sort((a, b) => (a.reached! < b.reached! ? 1 : -1))[0];
  const moments = data ? timeline(data, tz).length : 0;
  const line = latest ? `${latest.emoji} ${t(`story.m.${latest.id}`)} · ${formatCalendarDate(latest.reached!, i18n.language, 'medium')}` : t('story.home.empty');
  return (
    <Tap onPress={() => router.push('/story')} pressScale={0.98} accessibilityRole="button" accessibilityLabel={`${t('story.title')}. ${line}`} testID="home-story">
      <View style={{ borderRadius: radius.xl, padding: space[5], gap: space[2], backgroundColor: accents.honey.soft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="overline" color={accents.honey.ink}>
            {t('story.title')}
          </Text>
          <ChevronRight size={20} color={accents.honey.ink} style={i18n.dir() === 'rtl' ? { transform: [{ scaleX: -1 }] } : undefined} />
        </View>
        {/* The card keeps its honey paper in both themes, so its ink stays dark too. */}
        <Text variant="bodyStrong" color={PAPER_INK}>
          {line}
        </Text>
        {moments ? (
          <Text variant="caption" color={accents.honey.ink}>
            {t('story.home.moments', { count: moments, reached: reached.length })}
          </Text>
        ) : null}
      </View>
    </Tap>
  );
}

// ───────────────────────────────── coming up
const EVENT_KINDS: EventKind[] = ['anniversary', 'first_meeting', 'first_date', 'birthday', 'trip', 'milestone', 'other'];

export function ComingUp() {
  const { t, i18n } = useTranslation();
  const { colors, accent } = useTheme();
  const tz = useSession((s) => s.profile?.timezone ?? 'UTC');
  const couple = useSession((s) => s.couple)!;
  const { data } = useEvents();
  const add = useAddEvent();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [kind, setKind] = useState<EventKind>('other');
  const today = todayIn(tz);

  const router = useRouter();
  const plans = usePlannedDates();
  const planTitleOf = usePlanTitle();
  const dated = (plans.data ?? [])
    .filter((d) => d.status === 'planned' && d.planned_on)
    .map((d) => ({ id: `date-${d.id}`, title: planTitleOf(d), starts_on: d.planned_on!, yearly: false, kind: 'other' as EventKind, isDate: true }));
  const upcoming = [
    ...(couple.started_on ? [{ id: 'start', title: t('home.ourAnniversary'), starts_on: couple.started_on, yearly: true, kind: 'anniversary' as EventKind }] : []),
    ...(data ?? []),
    ...dated,
  ]
    .map((e) => {
      const when = e.yearly ? nextAnniversary(e.starts_on, today) : { date: e.starts_on, inDays: daysBetween(today, e.starts_on), years: 0 };
      return { ...e, isDate: 'isDate' in e && e.isDate === true, when };
    })
    .filter((e) => e.when.inDays >= 0)
    .sort((a, b) => a.when.inDays - b.when.inDays)
    .slice(0, 4);

  return (
    <View>
      <SectionTitle title={t('home.comingUp')} action={t('common.add')} onAction={() => setOpen(true)} />
      {upcoming.length === 0 ? (
        <Text tone="subtle" variant="caption">
          {t('home.noEvents')}
        </Text>
      ) : (
        <View style={{ gap: space[2] }}>
          {upcoming.map((e) => (
            <Tap
              key={e.id}
              disabled={!e.isDate}
              dimWhenDisabled={false}
              onPress={() => router.push('/dates')}
              accessibilityRole={e.isDate ? 'button' : undefined}
              accessibilityLabel={`${e.title}. ${formatCalendarDate(e.when.date, i18n.language)}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}
            >
              <View style={{ width: 52, alignItems: 'center', paddingVertical: 6, borderRadius: radius.sm, backgroundColor: accent.soft }}>
                <Text variant="caption" color={accent.ink}>
                  {formatCalendarDate(e.when.date, i18n.language, 'short')}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{e.title}</Text>
                <Text variant="caption" tone="muted">
                  {e.when.inDays === 0 ? t('common.today') : relativeDays(e.when.inDays, i18n.language)}
                  {e.yearly && e.when.years > 0 ? ` · ${t('home.years', { count: e.when.years })}` : ''}
                </Text>
              </View>
              {e.isDate ? <Wine size={18} color={colors.love} /> : <CalendarHeart size={18} color={colors.textSubtle} />}
            </Tap>
          ))}
        </View>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={t('home.addEvent')}>
        <Field label={t('home.eventTitle')} value={title} onChangeText={setTitle} maxLength={80} />
        <DateInput label={t('home.eventDate')} value={date} onChange={setDate} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {EVENT_KINDS.map((k) => (
            <Chip key={k} label={t(`events.${k}`)} selected={kind === k} onPress={() => setKind(k)} />
          ))}
        </View>
        <Button
          label={t('common.save')}
          disabled={!title.trim() || !date}
          loading={add.isPending}
          onPress={() =>
            add.mutate(
              { title: title.trim(), starts_on: date!, kind, yearly: ['anniversary', 'birthday', 'first_meeting', 'first_date'].includes(kind) },
              {
                onSuccess: () => {
                  setOpen(false);
                  setTitle('');
                  setDate(null);
                },
                onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
              },
            )
          }
        />
      </Sheet>
    </View>
  );
}

export const personAccent = (a: string | null | undefined) => accentOf(a);

// ───────────────────────────────── your turn
/** Games waiting for me, right under the greeting. Hidden when there are none: no reminder of what was missed. */
export function YourTurn() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, dark, rtl } = useTheme();
  const { data } = useGameList();
  const active = (data ?? []).filter((s) => s.status === 'active').slice(0, 12);
  const turns = useTurns(active);
  const mine = active.filter((s) => isMyTurn(turns.get(s.id))).slice(0, 3);
  if (!mine.length) return null;
  return (
    <View testID="home-your-turn">
      <SectionTitle title={t('games.yourTurn')} />
      <View style={{ gap: space[2] }}>
        {mine.map((s) => {
          const a = accents[GAMES[s.game].accent];
          const label = t(`games.g.${s.game}.name`);
          return (
            <Tap key={s.id} onPress={() => router.push(`/game/${s.id}`)} pressScale={0.98} accessibilityRole="button" accessibilityLabel={`${label}. ${t('games.yourTurn')}`}>
              <Surface style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], borderColor: colors.love }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: dark ? a.ink : a.soft, alignItems: 'center', justifyContent: 'center' }}>
                  <Sticker emoji={GAME_STICKER[s.game]} size={36} />
                </View>
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {label}
                </Text>
                <ChevronRight size={20} color={colors.love} style={rtl ? { transform: [{ scaleX: -1 }] } : undefined} />
              </Surface>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

// ───────────────────────────────── letters & time capsules
export function LettersCard() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors, dark } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const name = partner?.nickname || partner?.display_name || '';
  const { data } = useLetters();
  const fresh = me && data ? unread(data, me.id) : [];
  const capsule = me && data ? nextCapsule(data, me.id) : null;
  const days = capsule ? daysUntil(capsule.opens_at) : 0;
  const waiting = capsule
    ? t(capsule.kind === 'surprise' ? 'letters.surpriseWaiting' : 'letters.capsuleWaiting', { name, when: days > 0 ? t('letters.inDays', { count: days }) : t('letters.today') })
    : '';
  const line = fresh.length ? t('letters.unreadCount', { count: fresh.length, name }) : capsule ? waiting : t('letters.homeEmpty', { name });
  return (
    <Tap onPress={() => router.push('/letters')} pressScale={0.98} accessibilityLabel={`${t('letters.title')}. ${line}`} testID="home-letters">
      <View
        style={{
          borderRadius: radius.xl,
          padding: space[5],
          backgroundColor: colors.memoryPaper,
          borderWidth: 1,
          borderColor: fresh.length ? colors.love : colors.border,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[4],
        }}
      >
        <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? accents.rose.ink : accents.rose.soft }}>
          {capsule && !fresh.length ? <Sticker emoji="🎁" size={44} /> : <Sticker emoji={fresh.length ? '💌' : '✉️'} size={44} />}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="overline" tone="muted">
            {t('letters.title')}
          </Text>
          <Text variant="bodyStrong" color={colors.memoryInk}>
            {line}
          </Text>
          {capsule && fresh.length ? (
            <Text variant="caption" tone="muted">
              {waiting}
            </Text>
          ) : null}
        </View>
        <ChevronRight size={20} color={colors.textSubtle} style={i18n.dir() === 'rtl' ? { transform: [{ scaleX: -1 }] } : undefined} />
      </View>
    </Tap>
  );
}
