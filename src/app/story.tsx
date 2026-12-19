import { useRouter, type Href } from 'expo-router';
import type { TFunction } from 'i18next';
import { Minus, PenLine, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { Button, Chip, EmptyState, ErrorState, Field, haptic, IconButton, OrbitLoader, Screen, Segmented, Sheet, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { formatCalendarDate, formatNumber, isolate, todayIn } from '@/i18n/format';
import { GAME_IDS } from '@/features/games/model';
import { CATEGORY_TINT, ProgressBar } from '@/features/future/ui';
import { missionFor } from '@/features/parallel/model';
import { useSession } from '@/features/session/store';
import { useBumpTracker, useDeleteTracker, useSaveTracker, useStorySource, useTrackers, type Tracker } from '@/features/story/api';
import { byMonth, milestones, timeline, type Moment } from '@/features/story/model';
import { errorKey } from '@/lib/errors';

type Tab = 'timeline' | 'milestones' | 'counters';

/** Our Story: the shared timeline, milestones and counters. */
export default function OurStory() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('timeline');
  return (
    <Screen back eyebrow={t('story.eyebrow')} title={t('story.title')}>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'timeline', label: t('story.tab.timeline') },
          { value: 'milestones', label: t('story.tab.milestones') },
          { value: 'counters', label: t('story.tab.counters') },
        ]}
      />
      {tab === 'counters' ? <Counters /> : <Story tab={tab} />}
    </Screen>
  );
}

function Story({ tab }: { tab: 'timeline' | 'milestones' }) {
  const { t } = useTranslation();
  const tz = useSession((s) => s.profile?.timezone ?? 'UTC');
  const q = useStorySource();
  if (q.isError) return <ErrorState message={t(errorKey(q.error))} retryLabel={t('common.retry')} onRetry={() => void q.refetch()} />;
  if (!q.data) return <OrbitLoader />;
  return tab === 'timeline' ? <Timeline moments={timeline(q.data, tz)} /> : <Milestones list={milestones(q.data, tz, GAME_IDS.length)} />;
}

// ───────────────────────────────── timeline
function Timeline({ moments }: { moments: Moment[] }) {
  const { i18n } = useTranslation();
  const months = byMonth(moments);
  const monthName = (m: string) => new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`));
  return (
    <View style={{ gap: space[5] }}>
      {months.map((g) => (
        <View key={g.month} style={{ gap: space[2] }}>
          <Text variant="overline" tone="muted">
            {monthName(g.month)}
          </Text>
          {g.moments.map((m, i) => (
            <MomentRow key={`${m.kind}-${m.id}`} moment={m} last={i === g.moments.length - 1} />
          ))}
        </View>
      ))}
    </View>
  );
}

type Tint = (typeof accents)[keyof typeof accents];
type Described = { emoji: string; title: string; detail: string | null; href: Href | null; tint: Tint };

/** What a moment says, where it leads, and its colour. */
function describe(m: Moment, c: { t: TFunction; name: string; mine: boolean; coupleId: string; listFormat: (items: string[]) => string }): Described {
  const { t, name, mine } = c;
  const d = (emoji: string, title: string, tint: Tint, detail: string | null = null, href: Href | null = null): Described => ({ emoji, title, detail, href, tint });
  switch (m.kind) {
    case 'began':
      return d('💫', t('story.moment.began'), accents.rose);
    case 'joined':
      return d('🔗', t('story.moment.joined'), accents.lavender);
    case 'event':
      return d('📅', isolate(m.title), accents.peach);
    case 'place':
      return d(m.emoji || '📍', isolate(m.title), accents.sky, m.detail ? isolate(m.detail) : null, { pathname: '/folder/[id]', params: { id: m.id } });
    case 'letter':
      return d('💌', mine ? t('story.moment.letterMine') : t('story.moment.letter', { name }), accents.rose, m.title ? isolate(m.title) : null, { pathname: '/letters/[id]', params: { id: m.id } });
    case 'capsuleSealed':
      return d('⏳', mine ? t('story.moment.capsuleSealedMine') : t('story.moment.capsuleSealed', { name }), accents.lavender, null, {
        pathname: '/letters/[id]',
        params: { id: m.id.replace(/-sealed$/, '') },
      });
    case 'capsuleOpened':
      return d('🎁', t('story.moment.capsuleOpened'), accents.lavender, m.title ? isolate(m.title) : null, { pathname: '/letters/[id]', params: { id: m.id } });
    case 'parallel':
      return d('🌗', t('story.moment.parallel'), accents.mint, t(`parallel.m.${missionFor(c.coupleId, m.day)}`), { pathname: '/parallel', params: { day: m.day } });
    case 'date':
      return d('🥂', t('story.moment.date'), accents.peach, isolate(m.title), '/dates');
    case 'dream':
      return d('🌠', t('story.moment.dream'), CATEGORY_TINT.celebration, isolate(m.title), { pathname: '/future/[id]', params: { id: m.id } });
    case 'house':
      return d('🏡', t('story.moment.house'), accents.honey, isolate(m.title), { pathname: '/house/[id]', params: { id: m.id } });
    case 'games':
      return d('🎲', t('story.moment.games', { count: m.games.length }), accents.berry, c.listFormat(m.games.map((g) => t(`games.g.${g}.name`))), '/play');
  }
}

function MomentRow({ moment: m, last }: { moment: Moment; last: boolean }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const coupleId = useSession((s) => s.couple?.id ?? '');
  const name = partner?.nickname || partner?.display_name || '';
  const mine = 'from' in m && m.from === me?.id;
  const listFormat = (items: string[]) => (typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(items) : items.join(', '));

  const { emoji, title, detail, href, tint } = describe(m, { t, name, mine, coupleId, listFormat });
  const date = formatCalendarDate(m.day, i18n.language, 'medium');
  return (
    <Tap
      disabled={!href}
      dimWhenDisabled={false}
      onPress={() => href && router.push(href)}
      accessibilityRole={href ? 'button' : undefined}
      accessibilityLabel={[title, detail, date].filter(Boolean).join('. ')}
      style={{ flexDirection: 'row', gap: space[3] }}
    >
      <View style={{ alignItems: 'center', width: 40 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: tint.soft }}>
          <Text style={{ fontSize: 20 }} accessibilityElementsHidden importantForAccessibility="no">
            {emoji}
          </Text>
        </View>
        {!last ? <View style={{ width: 2, flex: 1, minHeight: 12, backgroundColor: colors.border, marginVertical: 2 }} /> : null}
      </View>
      <View style={{ flex: 1, paddingBottom: space[3], gap: 2 }}>
        <Text variant="bodyStrong">{title}</Text>
        {detail ? (
          <Text tone="muted" numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
        <Text variant="caption" tone="subtle">
          {date}
        </Text>
      </View>
    </Tap>
  );
}

// ───────────────────────────────── milestones
function Milestones({ list }: { list: ReturnType<typeof milestones> }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const reached = list.filter((m) => m.reached).sort((a, b) => (a.reached! < b.reached! ? 1 : -1));
  const ahead = list.filter((m) => !m.reached).sort((a, b) => b.n / b.of - a.n / a.of);
  return (
    <View style={{ gap: space[4] }}>
      <Text tone="muted">{t('story.reachedCount', { count: reached.length, total: list.length })}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
        {[...reached, ...ahead].map((m, i) => (
          <Animated.View key={m.id} entering={reduced ? FadeIn : FadeInDown.delay(Math.min(i, 10) * 40)} style={{ width: '47%', flexGrow: 1 }}>
            <View
              accessible
              accessibilityLabel={`${t(`story.m.${m.id}`)}. ${m.reached ? t('story.reachedOn', { date: formatCalendarDate(m.reached, i18n.language) }) : t('story.progress', { n: m.n, of: m.of })}`}
              style={{
                padding: space[4],
                gap: space[2],
                borderRadius: radius.lg,
                minHeight: 132,
                backgroundColor: m.reached ? colors.memoryPaper : colors.surfaceSunken,
                borderWidth: 1,
                borderColor: m.reached ? accents.honey.base : colors.border,
              }}
              testID={`milestone-${m.id}`}
            >
              <Text style={{ fontSize: 30, opacity: m.reached ? 1 : 0.35 }}>{m.emoji}</Text>
              <Text variant="bodyStrong" color={m.reached ? colors.memoryInk : colors.textMuted}>
                {t(`story.m.${m.id}`)}
              </Text>
              {m.reached ? (
                <Text variant="caption" color={accents.honey.ink}>
                  {formatCalendarDate(m.reached, i18n.language, 'medium')}
                </Text>
              ) : (
                <View style={{ gap: 4 }}>
                  <ProgressBar ratio={m.n / m.of} color={accents.honey.base} />
                  <Text variant="caption" tone="subtle">
                    {formatNumber(m.n, i18n.language)} / {formatNumber(m.of, i18n.language)}
                  </Text>
                </View>
              )}
            </View>
          </Animated.View>
        ))}
      </View>
      <Text variant="caption" tone="subtle" align="center">
        {t('story.noStreaks')}
      </Text>
    </View>
  );
}

// ───────────────────────────────── counters
const EMOJIS = ['🎬', '🍣', '🍕', '☕', '🌅', '🚲', '💃', '📚', '🎮', '🏖️', '✈️', '🧁', '🌱', '🎵', '🥾', '❤️'];
const SUGGESTIONS = [
  { emoji: '🎬', key: 'films' },
  { emoji: '🍣', key: 'sushi' },
  { emoji: '🌅', key: 'sunsets' },
  { emoji: '✈️', key: 'trips' },
] as const;

function Counters() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const q = useTrackers();
  const bump = useBumpTracker();
  const [edit, setEdit] = useState<Tracker | 'new' | null>(null);
  const tz = useSession((s) => s.profile?.timezone ?? 'UTC');
  const today = todayIn(tz);
  const fail = (e: unknown) => toast({ title: t(errorKey(e)), tone: 'danger' });

  if (q.isError) return <ErrorState message={t(errorKey(q.error))} retryLabel={t('common.retry')} onRetry={() => void q.refetch()} />;
  if (!q.data) return <OrbitLoader />;
  return (
    <View style={{ gap: space[3] }}>
      {q.data.length === 0 ? <EmptyState title={t('story.counters.emptyTitle')} body={t('story.counters.emptyBody')} /> : null}
      {q.data.map((c) => (
        <View
          key={c.id}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[4], borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
          testID={`counter-${c.title}`}
        >
          <Tap
            onLongPress={() => setEdit(c)}
            accessibilityRole="button"
            accessibilityLabel={`${c.title}: ${formatNumber(c.count, i18n.language)}`}
            accessibilityHint={t('story.counters.longPress')}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3] }}
          >
            <Text style={{ fontSize: 30 }} accessibilityElementsHidden importantForAccessibility="no">
              {c.emoji}
            </Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{isolate(c.title)}</Text>
              <Text variant="caption" tone="muted">
                {c.last_at
                  ? t('story.counters.last', { date: todayIn(tz, new Date(c.last_at)) === today ? t('common.today') : formatCalendarDate(todayIn(tz, new Date(c.last_at)), i18n.language, 'medium') })
                  : t('story.counters.never')}
              </Text>
            </View>
          </Tap>
          <IconButton icon={Minus} size={36} label={t('story.counters.minus', { title: c.title })} disabled={c.count === 0} onPress={() => bump.mutate({ id: c.id, delta: -1 }, { onError: fail })} />
          <Text variant="title" style={{ minWidth: 44, textAlign: 'center' }} accessibilityLiveRegion="polite" testID={`count-${c.title}`}>
            {formatNumber(c.count, i18n.language)}
          </Text>
          <IconButton
            icon={Plus}
            size={36}
            tone="primary"
            label={t('story.counters.plus', { title: c.title })}
            onPress={() => {
              haptic('select');
              bump.mutate({ id: c.id, delta: 1 }, { onError: fail });
            }}
            testID={`plus-${c.title}`}
          />
        </View>
      ))}
      <Button label={t('story.counters.new')} icon={Plus} variant="secondary" onPress={() => setEdit('new')} testID="counter-new" />
      <CounterSheet value={edit} onClose={() => setEdit(null)} />
    </View>
  );
}

function CounterSheet({ value, onClose }: { value: Tracker | 'new' | null; onClose: () => void }) {
  const { t } = useTranslation();
  const save = useSaveTracker();
  const del = useDeleteTracker();
  const existing = value && value !== 'new' ? value : null;
  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const [confirm, setConfirm] = useState(false);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = value === null ? null : existing ? existing.id : 'new';
  if (key !== openedFor) {
    setOpenedFor(key);
    setTitle(existing?.title ?? '');
    setEmoji(existing?.emoji ?? EMOJIS[0]);
    setConfirm(false);
  }
  const fail = (e: unknown) => toast({ title: t(errorKey(e)), tone: 'danger' });
  const submit = (tt = title, em = emoji) =>
    save.mutate(
      { id: existing?.id ?? null, title: tt.trim(), emoji: em },
      {
        onSuccess: () => {
          haptic('success');
          onClose();
        },
        onError: fail,
      },
    );
  return (
    <Sheet open={value !== null} onClose={onClose} title={existing ? t('story.counters.edit') : t('story.counters.new')}>
      <View style={{ gap: space[3] }}>
        {!existing ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            {SUGGESTIONS.map((s) => (
              <Chip key={s.key} emoji={s.emoji} label={t(`story.counters.suggest.${s.key}`)} onPress={() => submit(t(`story.counters.suggest.${s.key}`), s.emoji)} />
            ))}
          </View>
        ) : null}
        <Field label={t('story.counters.titleLabel')} value={title} onChangeText={setTitle} maxLength={40} placeholder={t('story.counters.titlePlaceholder')} testID="counter-title" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {EMOJIS.map((e) => (
            <Chip key={e} label={e} selected={emoji === e} onPress={() => setEmoji(e)} />
          ))}
        </View>
        <Button label={t('common.save')} icon={PenLine} disabled={!title.trim()} loading={save.isPending} onPress={() => submit()} testID="counter-save" />
        {existing ? (
          confirm ? (
            <Button label={t('story.counters.deleteConfirm')} icon={Trash2} variant="danger" loading={del.isPending} onPress={() => del.mutate(existing.id, { onSuccess: onClose, onError: fail })} />
          ) : (
            <Button label={t('story.counters.delete')} icon={Trash2} variant="ghost" onPress={() => setConfirm(true)} />
          )
        ) : null}
      </View>
    </Sheet>
  );
}
