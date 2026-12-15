import { useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarHeart, Eye } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import { Button, Chip, Field, OrbitLoader, Screen, Segmented, Surface, SwitchRow, Text, toast } from '@/design/components';
import { space } from '@/design/tokens';
import { keys, useReminderPrefs } from '@/features/couple/api';
import { askNotifications, notificationsAllowed } from '@/features/places/reminders';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { ReminderPrefs } from '@/lib/types';

/** Each partner sets their own rewind rhythm; nothing here is shared. */
export default function RemindersSettings() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const me = useSession((s) => s.profile)!;
  const patchProfile = useSession((s) => s.patchProfile);
  const { data, isLoading } = useReminderPrefs();
  const [draft, setDraft] = useState<ReminderPrefs | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);
  useEffect(() => {
    void notificationsAllowed().then(setAllowed);
  }, []);

  if (isLoading || !draft) {
    return (
      <Screen back title={t('reminders.title')}>
        <OrbitLoader />
      </Screen>
    );
  }
  const set = <K extends keyof ReminderPrefs>(k: K, v: ReminderPrefs[K]) => setDraft({ ...draft, [k]: v });
  const weekdays = Array.from({ length: 7 }, (_, i) => ({
    value: i + 1,
    label: new Intl.DateTimeFormat(i18n.language, { weekday: 'short' }).format(new Date(Date.UTC(2024, 0, 1 + i))),
  }));

  async function save() {
    if (!draft) return;
    setBusy(true);
    const { error } = await supabase
      .from('memory_reminders')
      .update({ enabled: draft.enabled, cadence: draft.cadence, hour: draft.hour, minute: draft.minute, weekday: draft.weekday, on_this_day: draft.on_this_day })
      .eq('user_id', me.id);
    setBusy(false);
    if (error) toast({ title: t(errorKey(error)), tone: 'danger' });
    else {
      toast({ title: t('common.saved') });
      void qc.invalidateQueries({ queryKey: keys.reminders });
    }
  }

  return (
    <Screen back eyebrow={t('settings.title')} title={t('reminders.title')}>
      <Text tone="muted">{t('reminders.body')}</Text>
      {Platform.OS === 'web' ? (
        <Surface tone="alt" lift="flat">
          <Text variant="caption">{t('reminders.webNote')}</Text>
        </Surface>
      ) : allowed === false ? (
        <Surface tone="accent" lift="flat" style={{ gap: space[3] }}>
          <Text>{t('reminders.permission')}</Text>
          <Button label={t('reminders.allow')} icon={Bell} onPress={async () => setAllowed(await askNotifications())} />
        </Surface>
      ) : null}
      <Surface style={{ gap: space[4] }}>
        <SwitchRow icon={Bell} title={t('reminders.enabled')} value={draft.enabled} onChange={(v) => set('enabled', v)} />
        {draft.enabled ? (
          <>
            <Segmented
              value={draft.cadence}
              onChange={(v) => set('cadence', v)}
              options={[
                { value: 'daily', label: t('reminders.daily') },
                { value: 'weekly', label: t('reminders.weekly') },
                { value: 'monthly', label: t('reminders.monthly') },
              ]}
            />
            {draft.cadence === 'weekly' ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
                {weekdays.map((w) => (
                  <Chip key={w.value} label={w.label} selected={draft.weekday === w.value} onPress={() => set('weekday', w.value)} />
                ))}
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: space[3] }}>
              <View style={{ flex: 1 }}>
                <Field
                  label={t('reminders.hour')}
                  value={String(draft.hour)}
                  keyboardType="number-pad"
                  maxLength={2}
                  onChangeText={(v) => set('hour', Math.min(23, Math.max(0, parseInt(v || '0', 10) || 0)))}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label={t('reminders.minute')}
                  value={String(draft.minute).padStart(2, '0')}
                  keyboardType="number-pad"
                  maxLength={2}
                  onChangeText={(v) => set('minute', Math.min(59, Math.max(0, parseInt(v || '0', 10) || 0)))}
                />
              </View>
            </View>
          </>
        ) : null}
        <SwitchRow icon={CalendarHeart} title={t('reminders.onThisDay')} subtitle={t('reminders.onThisDayHint')} value={draft.on_this_day} onChange={(v) => set('on_this_day', v)} />
      </Surface>
      <Surface>
        <SwitchRow
          icon={Eye}
          title={t('settings.previews')}
          subtitle={t('settings.previewsHint')}
          value={me.notification_previews}
          onChange={(v) => void patchProfile({ notification_previews: v }).catch((e) => toast({ title: t(errorKey(e)), tone: 'danger' }))}
        />
      </Surface>
      <Button label={t('common.save')} size="lg" onPress={save} loading={busy} />
    </Screen>
  );
}
