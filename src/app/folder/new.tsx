import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { haptic, Screen, Text, toast } from '@/design/components';
import { keys } from '@/features/couple/api';
import { FOLDER_TINTS } from '@/features/places/FolderCard';
import { FolderForm, type FolderDraft } from '@/features/places/FolderForm';
import { useSession } from '@/features/session/store';
import { todayIn } from '@/i18n/format';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { announce } from '@/features/notifications/push';

export default function NewFolder() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ title?: string }>();
  const couple = useSession((s) => s.couple)!;
  const me = useSession((s) => s.profile)!;
  const [busy, setBusy] = useState(false);

  async function create(d: FolderDraft) {
    setBusy(true);
    const { data, error } = await supabase
      .from('memory_folders')
      .insert({
        couple_id: couple.id,
        title: d.title.trim(),
        place_name: d.place_name?.trim() || null,
        place_detail: d.place_detail,
        latitude: d.latitude,
        longitude: d.longitude,
        visited_on: d.visited_on,
        emoji: d.emoji,
        tint: d.tint,
      })
      .select()
      .single();
    if (!error && d.is_private) await supabase.rpc('set_folder_privacy', { p_folder: data.id, p_private: true });
    setBusy(false);
    if (error) {
      toast({ title: t(errorKey(error)), tone: 'danger' });
      return;
    }
    haptic('success');
    if (!d.is_private) announce('place', data.id);
    void qc.invalidateQueries({ queryKey: keys.folders });
    router.replace(`/folder/${data.id}`);
  }

  return (
    <Screen back eyebrow={t('places.eyebrow')} title={t('places.newTitle')}>
      <Text tone="muted">{t('places.newBody')}</Text>
      <FolderForm
        submitLabel={t('places.create')}
        busy={busy}
        onSubmit={create}
        initial={{
          title: typeof params.title === 'string' ? params.title.slice(0, 80) : '',
          place_name: null,
          place_detail: null,
          latitude: null,
          longitude: null,
          visited_on: todayIn(me.timezone),
          emoji: '📍',
          tint: FOLDER_TINTS[Math.floor(Math.random() * FOLDER_TINTS.length)],
          is_private: false,
        }}
      />
    </Screen>
  );
}
