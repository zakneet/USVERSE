import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, EmptyState, ErrorState, Field, IconButton, OrbitLoader, Screen, Surface, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { formatCalendarDate } from '@/i18n/format';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type Note = { id: string; body: string; created_at: string; updated_at: string };
const notesKey = ['private-notes'] as const;

/** A notebook only its author can ever read (owner-only RLS, never shared). */
export default function PrivateNotes() {
  const { t, i18n } = useTranslation();
  const { accent } = useTheme();
  const qc = useQueryClient();
  const [draft, setDraft] = useState('');
  const notes = useQuery({
    queryKey: notesKey,
    queryFn: async () => {
      const { data, error } = await supabase.from('private_notes').select('id, body, created_at, updated_at').order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      return data as Note[];
    },
  });
  const add = useMutation({
    mutationFn: async (body: string) => {
      const { error } = await supabase.from('private_notes').insert({ body });
      if (error) throw error;
    },
    onSuccess: () => {
      setDraft('');
      void qc.invalidateQueries({ queryKey: notesKey });
    },
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('private_notes').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: notesKey }),
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });

  return (
    <Screen back eyebrow={t('settings.title')} title={t('notes.title')} sticker="🕯️">
      <Surface tone="alt" lift="flat" style={{ flexDirection: 'row', gap: space[3], alignItems: 'center' }}>
        <Lock size={18} color={accent.ink} />
        <Text variant="caption" style={{ flex: 1 }}>
          {t('notes.privacy')}
        </Text>
      </Surface>
      <Field label={t('notes.new')} value={draft} onChangeText={setDraft} multiline maxLength={8000} placeholder={t('notes.placeholder')} />
      <Button label={t('notes.keep')} disabled={!draft.trim()} loading={add.isPending} onPress={() => add.mutate(draft.trim())} />
      {notes.isLoading ? (
        <OrbitLoader />
      ) : notes.error ? (
        <ErrorState message={t(errorKey(notes.error))} retryLabel={t('common.retry')} onRetry={() => notes.refetch()} />
      ) : !notes.data?.length ? (
        <EmptyState sticker="🕯️" title={t('notes.emptyTitle')} body={t('notes.emptyBody')} />
      ) : (
        notes.data.map((n) => (
          <Surface key={n.id} tone="paper" style={{ gap: space[2] }}>
            <Text style={{ lineHeight: 24 }}>{n.body}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text variant="caption" tone="muted">
                {formatCalendarDate(n.created_at.slice(0, 10), i18n.language)}
              </Text>
              <IconButton icon={Trash2} label={t('common.delete')} tone="plain" size={36} onPress={() => remove.mutate(n.id)} />
            </View>
          </Surface>
        ))
      )}
    </Screen>
  );
}
