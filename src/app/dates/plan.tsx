import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarHeart, Check, Sparkles } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Chip, Field, haptic, OrbitLoader, Screen, Segmented, Sheet, Text, toast } from '@/design/components';
import { DateInput } from '@/design/components/DateInput';
import { space } from '@/design/tokens';
import { deviceCurrency } from '@/i18n';
import { formatCurrency } from '@/i18n/format';
import { usePlannedDates, useSaveDate } from '@/features/datelab/api';
import { IDEAS, parseBudget, type PlannedDate } from '@/features/datelab/model';
import { errorKey } from '@/lib/errors';

const CURRENCY_KEY = 'usverse.currency';
const COMMON = ['EUR', 'USD', 'GBP', 'TND', 'MAD', 'DZD', 'EGP', 'AED', 'SAR', 'QAR', 'CAD', 'CHF', 'AUD', 'JPY', 'TRY', 'XOF'];

/** Plan a date, or edit a planned one (either partner can). */
export default function PlanDate() {
  const params = useLocalSearchParams<{ id?: string; idea?: string }>();
  const { t } = useTranslation();
  const dates = usePlannedDates();
  if (params.id && dates.isPending)
    return (
      <Screen back title={t('dates.editTitle')}>
        <OrbitLoader />
      </Screen>
    );
  const existing = params.id ? (dates.data ?? []).find((d) => d.id === params.id) : undefined;
  if (params.id && !existing)
    return (
      <Screen back title={t('dates.editTitle')}>
        <Text tone="muted">{t('dates.gone')}</Text>
      </Screen>
    );
  const ideaParam = params.idea !== undefined && /^\d+$/.test(params.idea) && Number(params.idea) < IDEAS.length ? Number(params.idea) : null;
  return <PlanForm existing={existing} ideaParam={ideaParam} />;
}

function PlanForm({ existing, ideaParam }: { existing: PlannedDate | undefined; ideaParam: number | null }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const save = useSaveDate();
  const idea = existing ? existing.idea : ideaParam;

  const [title, setTitle] = useState(
    existing?.title ??
      (ideaParam !== null
        ? t(`dates.idea.${ideaParam}`)
            .replace(/[.。]$/, '')
            .slice(0, 80)
        : ''),
  );
  const [when, setWhen] = useState<'day' | 'someday'>(existing && !existing.planned_on ? 'someday' : 'day');
  const [day, setDay] = useState<string | null>(existing?.planned_on ?? null);
  const [place, setPlace] = useState(existing?.place ?? '');
  const [budget, setBudget] = useState(existing?.budget != null ? String(existing.budget) : '');
  const [currency, setCurrency] = useState(existing?.currency ?? deviceCurrency());
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [pickCurrency, setPickCurrency] = useState(false);

  // Remember the couple's last currency on this device.
  useEffect(() => {
    if (existing?.currency) return;
    void AsyncStorage.getItem(CURRENCY_KEY).then((c) => c && /^[A-Z]{3}$/.test(c) && setCurrency(c));
  }, [existing?.currency]);

  const amount = parseBudget(budget);
  const badBudget = amount !== null && (Number.isNaN(amount) || amount >= 1e9);
  const ready = title.trim().length > 0 && !badBudget && (when === 'someday' || day !== null);

  function submit() {
    if (!ready) return;
    save.mutate(
      { id: existing?.id ?? null, title: title.trim(), idea, notes: notes.trim(), plannedOn: when === 'day' ? day : null, place: place.trim(), budget: amount, currency },
      {
        onSuccess: () => {
          if (amount !== null) void AsyncStorage.setItem(CURRENCY_KEY, currency);
          haptic('success');
          toast({ title: existing ? t('dates.saved') : t('dates.planned'), tone: 'love' });
          router.canGoBack() ? router.back() : router.replace('/dates');
        },
        onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
      },
    );
  }

  const options = [...new Set([deviceCurrency(), ...COMMON])];
  return (
    <Screen back title={existing ? t('dates.editTitle') : t('dates.planTitle')}>
      {idea !== null ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <Sparkles size={16} />
          <Text variant="caption" tone="muted" style={{ flex: 1 }}>
            {t('dates.fromIdea', { idea: t(`dates.idea.${idea}`) })}
          </Text>
        </View>
      ) : null}
      <Field label={t('dates.titleLabel')} value={title} onChangeText={setTitle} maxLength={80} placeholder={t('dates.titlePlaceholder')} testID="date-title" />
      <Segmented
        value={when}
        onChange={setWhen}
        options={[
          { value: 'day', label: t('dates.onADay'), icon: CalendarHeart },
          { value: 'someday', label: t('dates.someday') },
        ]}
      />
      {when === 'day' ? <DateInput label={t('dates.dayLabel')} value={day} onChange={setDay} /> : null}
      <Field label={t('dates.placeLabel')} value={place} onChangeText={setPlace} maxLength={120} placeholder={t('dates.placePlaceholder')} testID="date-place" />
      <View style={{ flexDirection: 'row', gap: space[3], alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field
            label={t('dates.budgetLabel')}
            value={budget}
            onChangeText={setBudget}
            keyboardType="decimal-pad"
            placeholder={t('dates.budgetPlaceholder')}
            error={badBudget ? t('dates.budgetInvalid') : null}
            hint={amount !== null && !badBudget ? formatCurrency(amount, currency, i18n.language) : undefined}
            testID="date-budget"
          />
        </View>
        <View style={{ paddingBottom: amount !== null || badBudget ? 26 : 4 }}>
          <Chip label={currency} onPress={() => setPickCurrency(true)} />
        </View>
      </View>
      <Field label={t('dates.notesLabel')} value={notes} onChangeText={setNotes} maxLength={1000} multiline placeholder={t('dates.notesPlaceholder')} testID="date-notes" />
      <Button label={existing ? t('common.save') : t('dates.planIt')} icon={Check} full loading={save.isPending} disabled={!ready} onPress={submit} testID="date-save" />

      <Sheet open={pickCurrency} onClose={() => setPickCurrency(false)} title={t('dates.currency')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {options.map((c) => (
            <Chip
              key={c}
              label={`${c} · ${formatCurrency(10, c, i18n.language)}`}
              selected={c === currency}
              onPress={() => {
                setCurrency(c);
                setPickCurrency(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}
