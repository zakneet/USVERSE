import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, PenLine, Plus, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TextInput, View } from 'react-native';
import { Avatar, Button, haptic, IconButton, OrbitLoader, Screen, SectionTitle, Segmented, Sheet, Surface, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { fonts, radius, space } from '@/design/tokens';
import { formatNumber, isolate } from '@/i18n/format';
import { useAddStep, useDeleteFutureItem, useDeleteStep, useFuture, useSetFutureStatus, useToggleStep } from '@/features/future/api';
import { CATEGORY_EMOJI, progress, type FutureStatus } from '@/features/future/model';
import { CATEGORY_TINT, ProgressBar } from '@/features/future/ui';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';

/** One dream: where it stands, and the steps that get us there. */
export default function FutureDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors, lang } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const q = useFuture();
  const setStatus = useSetFutureStatus();
  const addStep = useAddStep();
  const toggle = useToggleStep();
  const delStep = useDeleteStep();
  const del = useDeleteFutureItem();
  const [step, setStep] = useState('');
  const [confirm, setConfirm] = useState(false);
  const fail = (e: unknown) => toast({ title: t(errorKey(e)), tone: 'danger' });

  const item = q.data?.items.find((i) => i.id === id);
  if (q.isPending)
    return (
      <Screen back>
        <OrbitLoader />
      </Screen>
    );
  if (!item)
    return (
      <Screen back title={t('future.goneTitle')}>
        <Text tone="muted">{t('future.goneBody')}</Text>
      </Screen>
    );

  const steps = q.data?.steps.get(item.id) ?? [];
  const p = progress(steps);
  const tint = CATEGORY_TINT[item.category];
  const by = item.created_by === me?.id ? me : item.created_by === partner?.id ? partner : null;

  function changeStatus(s: FutureStatus) {
    setStatus.mutate(
      { id: item!.id, status: s },
      {
        onSuccess: () => {
          if (s === 'done') {
            haptic('success');
            toast({ title: t('future.livedToast'), tone: 'love' });
          }
        },
        onError: fail,
      },
    );
  }

  function add() {
    const title = step.trim();
    if (!title) return;
    addStep.mutate({ item: item!.id, title }, { onSuccess: () => setStep(''), onError: fail });
  }

  return (
    <Screen
      back
      eyebrow={t(`future.cat.${item.category}`)}
      title={isolate(item.title)}
      right={<IconButton icon={PenLine} label={t('future.edit')} onPress={() => router.push({ pathname: '/future/edit', params: { id: item.id } })} testID="future-edit" />}
    >
      <Surface tone="paper" style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: tint.soft }}>
            <Text style={{ fontSize: 28 }} accessibilityElementsHidden importantForAccessibility="no">
              {CATEGORY_EMOJI[item.category]}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong" color={colors.memoryInk}>
              {item.target_year ? t('future.target', { year: new Intl.NumberFormat(i18n.language, { useGrouping: false }).format(item.target_year) }) : t('future.noTarget')}
            </Text>
            {by ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                <Avatar spec={by.avatar} accent={by.accent} size={20} />
                <Text variant="caption" tone="muted">
                  {by.id === me?.id ? t('future.addedByYou') : t('future.addedBy', { name: by.nickname || by.display_name })}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        {item.note ? <Text color={colors.memoryInk}>{isolate(item.note)}</Text> : null}
      </Surface>

      <Segmented value={item.status} onChange={changeStatus} options={(['dream', 'planning', 'done'] as const).map((s) => ({ value: s, label: t(`future.status.${s}`) }))} />

      <View style={{ gap: space[3] }}>
        <SectionTitle title={t('future.steps')} />
        {p.total ? (
          <View style={{ gap: 6 }}>
            <ProgressBar ratio={p.ratio} color={tint.base} />
            <Text variant="caption" tone="muted">
              {t('future.stepsDone', { done: formatNumber(p.done, i18n.language), count: p.total })}
            </Text>
          </View>
        ) : (
          <Text tone="muted">{t('future.noSteps')}</Text>
        )}
        {steps.map((s) => (
          <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Tap
              onPress={() => toggle.mutate(s.id, { onError: fail })}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: s.done }}
              accessibilityLabel={s.title}
              haptic="select"
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: space[2] }}
              testID={`step-${s.title}`}
            >
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 8,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 2,
                  borderColor: s.done ? tint.base : colors.borderStrong,
                  backgroundColor: s.done ? tint.base : 'transparent',
                }}
              >
                {s.done ? <Check size={16} color="#FFFFFF" strokeWidth={3} /> : null}
              </View>
              <Text style={{ flex: 1, textDecorationLine: s.done ? 'line-through' : 'none' }} tone={s.done ? 'muted' : 'default'}>
                {isolate(s.title)}
              </Text>
            </Tap>
            <IconButton icon={X} size={32} tone="plain" label={t('future.removeStep', { step: s.title })} onPress={() => delStep.mutate(s.id, { onError: fail })} />
          </View>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <TextInput
            value={step}
            onChangeText={setStep}
            placeholder={t('future.stepPlaceholder')}
            placeholderTextColor={colors.textSubtle}
            maxLength={80}
            onSubmitEditing={add}
            returnKeyType="done"
            accessibilityLabel={t('future.stepPlaceholder')}
            testID="step-input"
            style={{
              flex: 1,
              minHeight: 48,
              borderRadius: radius.md,
              paddingHorizontal: space[4],
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.borderStrong,
              color: colors.text,
              fontFamily: lang === 'ar' ? fonts.arabic : fonts.body,
              fontSize: 16,
            }}
          />
          <IconButton icon={Plus} tone="primary" label={t('future.addStep')} disabled={!step.trim() || addStep.isPending} onPress={add} testID="step-add" />
        </View>
      </View>

      <Button label={t('future.delete')} icon={Trash2} variant="ghost" onPress={() => setConfirm(true)} />
      <Sheet open={confirm} onClose={() => setConfirm(false)} title={t('future.deleteTitle')}>
        <View style={{ gap: space[3] }}>
          <Text tone="muted">{t('future.deleteBody')}</Text>
          <Button
            label={t('future.deleteConfirm')}
            icon={Trash2}
            variant="danger"
            loading={del.isPending}
            testID="future-delete-confirm"
            onPress={() =>
              del.mutate(item.id, {
                onSuccess: () => {
                  setConfirm(false);
                  router.canGoBack() ? router.back() : router.replace('/future');
                },
                onError: fail,
              })
            }
          />
        </View>
      </Sheet>
    </Screen>
  );
}
