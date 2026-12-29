import { useRouter } from 'expo-router';
import { CalendarHeart, CalendarPlus, Check, FolderHeart, Heart, MapPin, PenLine, Shuffle, Trash2, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { Button, Chip, ErrorState, haptic, IconButton, OrbitLoader, Pill, Screen, SectionTitle, Sheet, Surface, Tap, Text, toast, Sticker } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { formatCalendarDate, formatCurrency, isolate, todayIn } from '@/i18n/format';
import { useDateLikes, useDeleteDate, usePlannedDates, usePlanTitle, useSetDateStatus, useToggleLike } from '@/features/datelab/api';
import { drawIdea, filterIdeas, groupDates, IDEAS, matches, NO_FILTERS, VIBE_EMOJI, VIBES, type Budget, type Filters, type PlannedDate } from '@/features/datelab/model';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';

/** Date Lab: our plans, ideas to heart (matches when both do), and a surprise draw. */
export default function DateLab() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const me = useSession((s) => s.profile);
  const today = todayIn(me?.timezone ?? 'UTC');
  const dates = usePlannedDates();
  const likes = useDateLikes();
  const toggle = useToggleLike();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [drawn, setDrawn] = useState<number | null>(null);
  const [draws, setDraws] = useState(0);
  const [open, setOpen] = useState<PlannedDate | null>(null);

  if (!me) return null;
  const list = filterIdeas(filters);
  const mine = new Set((likes.data ?? []).filter((l) => l.user_id === me.id).map((l) => l.idea));
  const matched = matches(likes.data ?? [], me.id);
  const groups = groupDates(dates.data ?? [], today);
  const shown = drawn !== null && list.includes(drawn) ? drawn : null;

  function draw() {
    const next = drawIdea(list, shown);
    setDrawn(next);
    setDraws((n) => n + 1);
    haptic('select');
  }

  function heart(idea: number) {
    toggle.mutate(idea, {
      onSuccess: (r) => {
        if (r.match) {
          haptic('success');
          toast({ title: t('dates.matchTitle'), body: t(`dates.idea.${idea}`), tone: 'love' });
        }
      },
      onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
    });
  }

  const plan = (idea: number | null) => router.push({ pathname: '/dates/plan', params: idea === null ? {} : { idea: String(idea) } });
  const budgetLabel = (b: Budget) => t(`dates.budget.${b}`);

  return (
    <Screen back eyebrow={t('dates.eyebrow')} title={t('dates.title')} sticker="🥂">
      {/* ───────────── our plans */}
      <View>
        <SectionTitle title={t('dates.plans')} action={t('dates.planOwn')} onAction={() => plan(null)} />
        {dates.isError ? <ErrorState message={t(errorKey(dates.error))} retryLabel={t('common.retry')} onRetry={() => void dates.refetch()} /> : null}
        {dates.isPending ? (
          <OrbitLoader />
        ) : groups.upcoming.length + groups.past.length + groups.someday.length === 0 ? (
          <Text tone="muted">{t('dates.noPlans')}</Text>
        ) : (
          <View style={{ gap: space[2] }}>
            {[...groups.past, ...groups.upcoming, ...groups.someday].map((d) => (
              <DateRow key={d.id} date={d} today={today} onPress={() => setOpen(d)} />
            ))}
          </View>
        )}
        {groups.lived.length ? (
          <Text variant="caption" tone="muted" style={{ marginTop: space[3] }}>
            {t('dates.livedCount', { count: groups.lived.length })}
          </Text>
        ) : null}
        {groups.lived.slice(0, 5).map((d) => (
          <DateRow key={d.id} date={d} today={today} onPress={() => setOpen(d)} />
        ))}
      </View>

      {/* ───────────── surprise */}
      <View>
        <SectionTitle title={t('dates.lab')} />
        <Surface tone="paper" style={{ gap: space[4], alignItems: 'center' }}>
          {shown === null ? (
            <>
              <Text variant="quote" align="center" color={colors.memoryInk}>
                {t('dates.surpriseIntro')}
              </Text>
              <Button label={t('dates.surprise')} icon={Shuffle} onPress={draw} disabled={!list.length} testID="dates-surprise" />
            </>
          ) : (
            <Animated.View key={draws} entering={reduced ? FadeIn : FadeInDown.springify().damping(14)} style={{ alignItems: 'center', gap: space[3], width: '100%' }}>
              <Sticker emoji={VIBE_EMOJI[IDEAS[shown].vibe]} size={59} />
              <Text variant="headline" align="center" color={colors.memoryInk} testID="dates-drawn">
                {t(`dates.idea.${shown}`)}
              </Text>
              <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap', justifyContent: 'center' }}>
                <Pill label={t(`dates.vibe.${IDEAS[shown].vibe}`)} />
                <Pill label={budgetLabel(IDEAS[shown].budget)} />
                {IDEAS[shown].apart ? <Pill label={t('dates.apartOk')} bg={accents.sky.soft} color={accents.sky.ink} /> : null}
              </View>
              <View style={{ flexDirection: 'row', gap: space[3], alignItems: 'center' }}>
                <IconButton icon={Shuffle} label={t('dates.another')} onPress={draw} testID="dates-another" />
                <HeartButton liked={mine.has(shown)} match={matched.includes(shown)} onPress={() => heart(shown)} testID="dates-drawn-heart" />
                <Button label={t('dates.planThis')} icon={CalendarPlus} size="sm" onPress={() => plan(shown)} testID="dates-plan-drawn" />
              </View>
            </Animated.View>
          )}
        </Surface>
      </View>

      {/* ───────────── filters */}
      <View style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          <Chip label={t('dates.allVibes')} selected={filters.vibe === null} onPress={() => setFilters({ ...filters, vibe: null })} />
          {VIBES.map((v) => (
            <Chip key={v} label={t(`dates.vibe.${v}`)} emoji={VIBE_EMOJI[v]} selected={filters.vibe === v} onPress={() => setFilters({ ...filters, vibe: v })} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {([0, 1, 2, 3] as Budget[]).map((b) => (
            <Chip key={b} label={t(`dates.maxBudget.${b}`)} icon={Wallet} selected={filters.maxBudget === b} onPress={() => setFilters({ ...filters, maxBudget: b })} />
          ))}
          <Chip label={t('dates.here')} emoji="🇹🇳" selected={filters.here} onPress={() => setFilters({ ...filters, here: !filters.here })} tint={accents.rose.base} />
          <Chip label={t('dates.apart')} emoji="🌍" selected={filters.apart} onPress={() => setFilters({ ...filters, apart: !filters.apart })} tint={accents.sky.base} />
        </View>
      </View>

      {matched.length ? (
        <View>
          <SectionTitle title={t('dates.matches')} />
          <View style={{ gap: space[2] }}>
            {matched.map((n) => (
              <IdeaRow key={n} idea={n} liked match onHeart={() => heart(n)} onPlan={() => plan(n)} />
            ))}
          </View>
        </View>
      ) : null}

      <View>
        <SectionTitle title={t('dates.ideas', { count: list.length })} />
        <Text variant="caption" tone="muted" style={{ marginBottom: space[3] }}>
          {t('dates.heartHint')}
        </Text>
        {list.length === 0 ? (
          <Text tone="muted">{t('dates.noIdeas')}</Text>
        ) : (
          <View style={{ gap: space[2] }}>
            {list
              .filter((n) => !matched.includes(n))
              .map((n) => (
                <IdeaRow key={n} idea={n} liked={mine.has(n)} match={false} onHeart={() => heart(n)} onPlan={() => plan(n)} />
              ))}
          </View>
        )}
      </View>

      <DateSheet date={open} onClose={() => setOpen(null)} lang={i18n.language} />
    </Screen>
  );
}

function HeartButton({ liked, match, onPress, testID }: { liked: boolean; match: boolean; onPress: () => void; testID?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: liked }}
      accessibilityLabel={match ? t('dates.matched') : liked ? t('dates.unheart') : t('dates.heart')}
      haptic="select"
      testID={testID}
    >
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: liked ? accents.rose.soft : colors.surfaceSunken }}>
        <Heart size={20} color={liked ? colors.love : colors.textMuted} fill={liked ? colors.love : 'transparent'} />
        {match ? (
          <View style={{ position: 'absolute', top: 2, end: 2 }}>
            <Heart size={12} color={accents.berry.base} fill={accents.berry.base} />
          </View>
        ) : null}
      </View>
    </Tap>
  );
}

function IdeaRow({ idea, liked, match, onHeart, onPlan }: { idea: number; liked: boolean; match: boolean; onHeart: () => void; onPlan: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const it = IDEAS[idea];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[3],
        padding: space[3],
        borderRadius: radius.lg,
        backgroundColor: match ? accents.rose.soft : colors.surface,
        borderWidth: 1,
        borderColor: match ? colors.love : colors.border,
      }}
      testID={`idea-${idea}`}
    >
      <Sticker emoji={VIBE_EMOJI[it.vibe]} size={35} />
      <Tap onPress={onPlan} style={{ flex: 1, gap: 2 }} accessibilityRole="button" accessibilityLabel={`${t(`dates.idea.${idea}`)}. ${t('dates.planThis')}`}>
        <Text>{t(`dates.idea.${idea}`)}</Text>
        <Text variant="caption" tone="muted">
          {[t(`dates.budget.${it.budget}`), it.apart ? t('dates.apartOk') : null, match ? t('dates.matched') : null].filter(Boolean).join(' · ')}
        </Text>
      </Tap>
      <HeartButton liked={liked} match={match} onPress={onHeart} testID={`heart-${idea}`} />
    </View>
  );
}

function DateRow({ date, today, onPress }: { date: PlannedDate; today: string; onPress: () => void }) {
  const planTitleOf = usePlanTitle();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const lived = date.status === 'done';
  const missed = !lived && date.planned_on !== null && date.planned_on < today;
  const [y, m, d] = (date.planned_on ?? '').split('-');
  const month = date.planned_on ? new Intl.DateTimeFormat(i18n.language, { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(+y, +m - 1, +d))) : '';
  const sub = [
    date.place ? isolate(date.place) : null,
    date.budget !== null && date.currency ? formatCurrency(date.budget, date.currency, i18n.language) : null,
    missed ? t('dates.didItHappen') : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${date.title}. ${date.planned_on ? formatCalendarDate(date.planned_on, i18n.language) : t('dates.someday')}. ${sub}`}
      testID={`date-${date.id}`}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[3],
          padding: space[3],
          borderRadius: radius.lg,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: missed ? accents.honey.base : colors.border,
          opacity: lived ? 0.75 : 1,
        }}
      >
        <View
          style={{
            width: 52,
            height: 56,
            borderRadius: radius.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: lived ? accents.mint.soft : date.planned_on ? accents.peach.soft : accents.lavender.soft,
          }}
        >
          {lived ? (
            <Check size={22} color={accents.mint.ink} />
          ) : date.planned_on ? (
            <>
              <Text variant="title" color={accents.peach.ink}>
                {new Intl.NumberFormat(i18n.language).format(+d)}
              </Text>
              <Text variant="caption" color={accents.peach.ink}>
                {month}
              </Text>
            </>
          ) : (
            <CalendarHeart size={22} color={accents.lavender.ink} />
          )}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {isolate(planTitleOf(date))}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {sub || (date.planned_on ? formatCalendarDate(date.planned_on, i18n.language) : t('dates.someday'))}
          </Text>
        </View>
      </View>
    </Tap>
  );
}

function DateSheet({ date, onClose, lang }: { date: PlannedDate | null; onClose: () => void; lang: string }) {
  const planTitleOf = usePlanTitle();
  const { t } = useTranslation();
  const router = useRouter();
  const setStatus = useSetDateStatus();
  const del = useDeleteDate();
  const [confirm, setConfirm] = useState(false);
  const close = () => {
    setConfirm(false);
    onClose();
  };
  const fail = (e: unknown) => toast({ title: t(errorKey(e)), tone: 'danger' });
  return (
    <Sheet open={date !== null} onClose={close} title={date ? isolate(planTitleOf(date)) : ''}>
      {date ? (
        <View style={{ gap: space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            <CalendarHeart size={16} />
            <Text>{date.planned_on ? formatCalendarDate(date.planned_on, lang) : t('dates.someday')}</Text>
          </View>
          {date.place ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <MapPin size={16} />
              <Text>{isolate(date.place)}</Text>
            </View>
          ) : null}
          {date.budget !== null && date.currency ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <Wallet size={16} />
              <Text>{formatCurrency(date.budget, date.currency, lang)}</Text>
            </View>
          ) : null}
          {date.notes ? <Text tone="muted">{isolate(date.notes)}</Text> : null}

          {date.status === 'done' ? (
            <Button
              label={t('dates.saveMemory')}
              icon={FolderHeart}
              variant="secondary"
              onPress={() => {
                close();
                router.push({ pathname: '/folder/new', params: { title: planTitleOf(date) } });
              }}
            />
          ) : (
            <Button
              label={t('dates.weDidIt')}
              icon={Check}
              loading={setStatus.isPending}
              testID="date-done"
              onPress={() =>
                setStatus.mutate(
                  { id: date.id, status: 'done' },
                  {
                    onSuccess: () => {
                      haptic('success');
                      toast({ title: t('dates.livedToast'), tone: 'love' });
                      close();
                    },
                    onError: fail,
                  },
                )
              }
            />
          )}
          <Button
            label={t('dates.edit')}
            icon={PenLine}
            variant="secondary"
            onPress={() => {
              close();
              router.push({ pathname: '/dates/plan', params: { id: date.id } });
            }}
          />
          {confirm ? (
            <Button
              label={t('dates.deleteConfirm')}
              icon={Trash2}
              variant="danger"
              loading={del.isPending}
              testID="date-delete-confirm"
              onPress={() => del.mutate(date.id, { onSuccess: close, onError: fail })}
            />
          ) : (
            <Button label={t('dates.delete')} icon={Trash2} variant="ghost" onPress={() => setConfirm(true)} />
          )}
        </View>
      ) : null}
    </Sheet>
  );
}
