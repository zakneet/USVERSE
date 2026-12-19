import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { Camera, Check, Clock, ImagePlus, Lock, PenLine, Sparkles, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { Avatar, Button, ErrorState, Field, haptic, IconButton, OrbitLoader, Screen, SectionTitle, Surface, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { formatCalendarDate, isolate, todayIn } from '@/i18n/format';
import { useAnswerParallel, useParallelDays, type Photo } from '@/features/parallel/api';
import { ANSWER_MAX, catchUpDay, missionFor, MISSIONS, revealedDays, shiftDay, stateOf, type Answer } from '@/features/parallel/model';
import { useMediaUri } from '@/features/places/media';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';
import type { Profile } from '@/lib/types';

/** Parallel Day: today's shared mission, my sealed answer, and the reveal. */
export default function ParallelDay() {
  const params = useLocalSearchParams<{ day?: string }>();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const couple = useSession((s) => s.couple);
  const today = todayIn(me?.timezone ?? 'UTC');
  const q = useParallelDays(today);
  const scroll = useRef<ScrollViewInstance>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  if (!me || !couple) return null;
  const name = partner?.nickname || partner?.display_name || '';
  const entries = q.data?.entries ?? [];
  const revealed = revealedDays(entries, me.id);
  const yesterday = shiftDay(today, -1);
  const wanted = picked ?? params.day ?? today;
  const day = wanted === today || wanted === yesterday || revealed.includes(wanted) ? wanted : today;
  const state = stateOf(entries, me.id, day);
  const answerable = day === today || day === yesterday;
  const mission = missionFor(couple.id, day);
  const kind = MISSIONS[mission];
  const answers = [...(q.data?.answers.values() ?? [])].filter((a) => a.day === day);
  const mine = answers.find((a) => a.user_id === me.id) ?? null;
  const theirs = answers.find((a) => a.user_id !== me.id) ?? null;
  const catchUp = day === today ? catchUpDay(entries, me.id, today) : null;
  const dateLabel = day === today ? t('common.today') : formatCalendarDate(day, i18n.language);

  function show(d: string) {
    setPicked(d);
    setEditing(false);
    scroll.current?.scrollTo({ y: 0, animated: true });
  }

  return (
    <Screen back eyebrow={t('parallel.eyebrow')} title={t('parallel.title')} sticker="🌗" scrollRef={scroll}>
      {q.isError ? <ErrorState message={t(errorKey(q.error))} retryLabel={t('common.retry')} onRetry={() => void q.refetch()} /> : null}

      <Surface tone="paper" style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          {kind === 'photo' ? <Camera size={16} color={colors.love} /> : <PenLine size={16} color={colors.love} />}
          <Text variant="overline" color={colors.love}>
            {t('parallel.missionOf', { date: dateLabel })}
          </Text>
        </View>
        <Text variant="quote" color={colors.memoryInk} testID="parallel-mission">
          {t(`parallel.m.${mission}`)}
        </Text>
        <Text variant="caption" tone="muted">
          {t('parallel.how')}
        </Text>
      </Surface>

      {catchUp ? (
        <Surface tone="accent" lift="flat" style={{ gap: space[3] }}>
          <Text variant="bodyStrong">{t('parallel.catchUp', { name })}</Text>
          <Button label={t('parallel.catchUpAction')} variant="secondary" size="sm" icon={Clock} onPress={() => show(catchUp)} style={{ alignSelf: 'flex-start' }} testID="parallel-catch-up" />
        </Surface>
      ) : null}

      {q.isPending ? (
        <OrbitLoader />
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: space[3] }}>
            <Who profile={me} label={t('common.you')} done={state === 'waiting' || state === 'revealed'} />
            <Who profile={partner} label={name} done={state === 'yourTurn' || state === 'revealed'} />
          </View>

          {state === 'revealed' ? (
            <Reveal me={me} partner={partner} mine={mine} theirs={theirs} />
          ) : answerable && (state === 'todo' || state === 'yourTurn' || editing) ? (
            <Composer key={`${day}-${editing}`} day={day} kind={kind} initial={editing ? mine : null} partnerName={name} onDone={() => setEditing(false)} />
          ) : state === 'waiting' ? (
            <Surface style={{ gap: space[3] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                <Lock size={16} color={colors.textMuted} />
                <Text variant="bodyStrong">{t('parallel.sealedTitle')}</Text>
              </View>
              <Text tone="muted">{t('parallel.sealedBody', { name })}</Text>
              {mine ? <AnswerView answer={mine} compact /> : null}
              {answerable ? (
                <Button label={t('parallel.change')} variant="ghost" size="sm" icon={PenLine} onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start' }} testID="parallel-change" />
              ) : null}
            </Surface>
          ) : null}

          <SectionTitle title={t('parallel.history')} />
          {revealed.filter((d) => d !== day).length === 0 ? (
            <Text tone="muted">{t('parallel.historyEmpty')}</Text>
          ) : (
            revealed
              .filter((d) => d !== day)
              .slice(0, 30)
              .map((d) => (
                <Tap key={d} onPress={() => show(d)} accessibilityLabel={`${formatCalendarDate(d, i18n.language)}. ${t(`parallel.m.${missionFor(couple.id, d)}`)}`} testID={`parallel-day-${d}`}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space[3],
                      padding: space[4],
                      borderRadius: radius.lg,
                      backgroundColor: colors.surface,
                      borderWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: accents.lavender.soft }}>
                      <Sparkles size={18} color={accents.lavender.ink} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="caption" tone="muted">
                        {formatCalendarDate(d, i18n.language)}
                      </Text>
                      <Text numberOfLines={2}>{t(`parallel.m.${missionFor(couple.id, d)}`)}</Text>
                    </View>
                  </View>
                </Tap>
              ))
          )}
          {day !== today ? <Button label={t('parallel.backToToday')} variant="secondary" onPress={() => show(today)} /> : null}
        </>
      )}
    </Screen>
  );
}

function Who({ profile, label, done }: { profile: Profile | null; label: string; done: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], borderRadius: radius.lg, backgroundColor: done ? accents.mint.soft : colors.surfaceSunken }}
      accessible
      accessibilityLabel={`${label}: ${done ? t('parallel.done') : t('parallel.notYet')}`}
    >
      <Avatar spec={profile?.avatar} accent={profile?.accent} size={36} />
      <View style={{ flex: 1 }}>
        <Text variant="label" numberOfLines={1}>
          {label}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {done ? <Check size={14} color={accents.mint.ink} /> : null}
          <Text variant="caption" color={done ? accents.mint.ink : colors.textMuted}>
            {done ? t('parallel.done') : t('parallel.notYet')}
          </Text>
        </View>
      </View>
    </View>
  );
}

function Composer({ day, kind, initial, partnerName, onDone }: { day: string; kind: 'photo' | 'text'; initial: Answer | null; partnerName: string; onDone: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile);
  const couple = useSession((s) => s.couple);
  const answer = useAnswerParallel();
  const [body, setBody] = useState(initial?.body ?? '');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [keepPath, setKeepPath] = useState<string | null>(initial?.photo_path ?? null);
  const kept = useMediaUri(photo ? null : keepPath);
  const preview = photo?.uri ?? kept.uri;
  const ready = (body.trim().length > 0 || photo !== null || keepPath !== null) && body.trim().length <= ANSWER_MAX;

  async function pick(camera: boolean) {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast({ title: t('places.mediaDenied'), tone: 'warning' });
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, exif: false };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    setPhoto({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' });
  }

  function seal() {
    if (!ready || !me || !couple) return;
    answer.mutate(
      { coupleId: couple.id, me: me.id, day, body, photo, keepPath: photo ? null : keepPath },
      {
        onSuccess: (r) => {
          haptic('success');
          toast({ title: r.revealed ? t('parallel.revealedToast') : t('parallel.sealedToast', { name: partnerName }), tone: 'love' });
          onDone();
        },
        onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
      },
    );
  }

  return (
    <Surface style={{ gap: space[4] }}>
      {kind === 'photo' ? (
        preview ? (
          <View>
            <Image
              source={{ uri: preview }}
              style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg, backgroundColor: colors.surfaceSunken }}
              contentFit="cover"
              accessibilityIgnoresInvertColors
            />
            <View style={{ position: 'absolute', top: space[2], end: space[2] }}>
              <IconButton
                icon={X}
                tone="glass"
                size={36}
                label={t('parallel.removePhoto')}
                onPress={() => {
                  setPhoto(null);
                  setKeepPath(null);
                }}
              />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: space[3] }}>
            <Button label={t('parallel.takePhoto')} icon={Camera} variant="secondary" onPress={() => void pick(true)} style={{ flex: 1 }} testID="parallel-camera" />
            <Button label={t('parallel.choosePhoto')} icon={ImagePlus} variant="secondary" onPress={() => void pick(false)} style={{ flex: 1 }} testID="parallel-library" />
          </View>
        )
      ) : null}
      <Field
        label={kind === 'photo' ? t('parallel.captionLabel') : t('parallel.answerLabel')}
        placeholder={kind === 'photo' ? t('parallel.captionPlaceholder') : t('parallel.answerPlaceholder')}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={ANSWER_MAX}
        hint={t('parallel.left', { count: ANSWER_MAX - body.length })}
        testID="parallel-answer"
      />
      <Button label={t('parallel.seal')} icon={Lock} loading={answer.isPending} disabled={!ready} onPress={seal} full testID="parallel-seal" />
      <Text variant="caption" tone="subtle" align="center">
        {t('parallel.sealHint', { name: partnerName })}
      </Text>
    </Surface>
  );
}

function AnswerView({ answer, compact }: { answer: Answer; compact?: boolean }) {
  const { colors } = useTheme();
  const { uri } = useMediaUri(answer.photo_path);
  return (
    <View style={{ gap: space[2] }}>
      {answer.photo_path ? (
        uri ? (
          <Image
            source={{ uri }}
            style={{ width: '100%', aspectRatio: compact ? 16 / 9 : 3 / 4, borderRadius: radius.md, backgroundColor: colors.surfaceSunken }}
            contentFit="cover"
            transition={200}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={{ width: '100%', aspectRatio: compact ? 16 / 9 : 3 / 4, borderRadius: radius.md, backgroundColor: colors.surfaceSunken }} />
        )
      ) : null}
      {answer.body ? <Text color={colors.memoryInk}>{isolate(answer.body)}</Text> : null}
    </View>
  );
}

function Reveal({ me, partner, mine, theirs }: { me: Profile; partner: Profile | null; mine: Answer | null; theirs: Answer | null }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const card = (p: Profile | null, label: string, a: Answer | null, i: number) => (
    <Animated.View
      key={label}
      entering={
        reduced
          ? FadeIn
          : FadeInDown.delay(i * 180)
              .springify()
              .damping(15)
      }
      style={{ flex: 1 }}
    >
      <View style={{ flex: 1, gap: space[3], padding: space[3], borderRadius: radius.lg, backgroundColor: colors.memoryPaper, borderWidth: 1, borderColor: colors.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <Avatar spec={p?.avatar} accent={p?.accent} size={28} />
          <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
            {label}
          </Text>
        </View>
        {a ? <AnswerView answer={a} /> : <Text tone="muted">{t('parallel.missing')}</Text>}
      </View>
    </Animated.View>
  );
  return (
    <View style={{ gap: space[3] }} testID="parallel-reveal">
      <Text variant="overline" align="center" color={colors.love}>
        {t('parallel.revealed')}
      </Text>
      <View style={{ flexDirection: 'row', gap: space[3], alignItems: 'stretch' }}>
        {card(me, t('common.you'), mine, 0)}
        {card(partner, partner?.nickname || partner?.display_name || '', theirs, 1)}
      </View>
    </View>
  );
}
