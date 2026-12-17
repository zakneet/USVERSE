import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Chip, Field, haptic, OrbitLoader, Screen, Text, toast } from '@/design/components';
import { space } from '@/design/tokens';
import { todayIn } from '@/i18n/format';
import { useFuture, useSaveFutureItem } from '@/features/future/api';
import { CATEGORIES, CATEGORY_EMOJI, type FutureCategory, type FutureItem } from '@/features/future/model';
import { CATEGORY_TINT } from '@/features/future/ui';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';

/** Add a dream to the board, or edit one. */
export default function EditFuture() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useTranslation();
  const q = useFuture();
  if (id && q.isPending)
    return (
      <Screen back title={t('future.edit')}>
        <OrbitLoader />
      </Screen>
    );
  const item = id ? q.data?.items.find((i) => i.id === id) : undefined;
  if (id && !item)
    return (
      <Screen back title={t('future.goneTitle')}>
        <Text tone="muted">{t('future.goneBody')}</Text>
      </Screen>
    );
  return <FutureForm item={item} />;
}

function FutureForm({ item }: { item: FutureItem | undefined }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const save = useSaveFutureItem();
  const tz = useSession((s) => s.profile?.timezone ?? 'UTC');
  const thisYear = Number(todayIn(tz).slice(0, 4));
  const [title, setTitle] = useState(item?.title ?? '');
  const [note, setNote] = useState(item?.note ?? '');
  const [category, setCategory] = useState<FutureCategory>(item?.category ?? 'travel');
  const [year, setYear] = useState(item?.target_year ? String(item.target_year) : '');

  const digits = year.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
  const targetYear = digits ? Number(digits) : null;
  const badYear = targetYear !== null && (!/^\d{4}$/.test(digits) || targetYear < 2000 || targetYear > 2200);
  const ready = title.trim().length > 0 && !badYear;
  const fmt = (y: number) => new Intl.NumberFormat(i18n.language, { useGrouping: false }).format(y);

  function submit() {
    if (!ready) return;
    save.mutate(
      { id: item?.id ?? null, title: title.trim(), note: note.trim(), category, targetYear },
      {
        onSuccess: () => {
          haptic('success');
          toast({ title: item ? t('future.saved') : t('future.added'), tone: 'love' });
          router.canGoBack() ? router.back() : router.replace('/future');
        },
        onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
      },
    );
  }

  return (
    <Screen back title={item ? t('future.edit') : t('future.add')}>
      <Field label={t('future.titleLabel')} value={title} onChangeText={setTitle} maxLength={80} placeholder={t('future.titlePlaceholder')} testID="future-title" />
      <View style={{ gap: space[2] }}>
        <Text variant="label" tone="muted">
          {t('future.categoryLabel')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {CATEGORIES.map((c) => (
            <Chip key={c} label={t(`future.cat.${c}`)} emoji={CATEGORY_EMOJI[c]} selected={category === c} tint={CATEGORY_TINT[c].base} onPress={() => setCategory(c)} />
          ))}
        </View>
      </View>
      <View style={{ gap: space[2] }}>
        <Field
          label={t('future.yearLabel')}
          value={year}
          onChangeText={setYear}
          keyboardType="number-pad"
          maxLength={4}
          placeholder={t('future.yearPlaceholder')}
          error={badYear ? t('future.yearInvalid') : null}
          testID="future-year"
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          <Chip label={t('future.someday')} selected={targetYear === null} onPress={() => setYear('')} />
          {[0, 1, 2, 5, 10].map((n) => (
            <Chip key={n} label={fmt(thisYear + n)} selected={targetYear === thisYear + n} onPress={() => setYear(String(thisYear + n))} />
          ))}
        </View>
      </View>
      <Field label={t('future.noteLabel')} value={note} onChangeText={setNote} maxLength={500} multiline placeholder={t('future.notePlaceholder')} testID="future-note" />
      <Button label={item ? t('common.save') : t('future.addIt')} icon={Check} full loading={save.isPending} disabled={!ready} onPress={submit} testID="future-save" />
    </Screen>
  );
}
