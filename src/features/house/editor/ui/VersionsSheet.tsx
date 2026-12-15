import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, History, RotateCcw, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Divider, EmptyState, Field, IconButton, OrbitLoader, Sheet, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { formatCalendarDate, formatTime } from '@/i18n/format';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { diffDocs } from '../../model/ops';
import type { HouseDoc, HouseOp } from '../../model/types';

type VersionRow = { id: string; name: string; rev: number; created_by: string | null; created_at: string };

/** Named snapshots of the shared house: save, preview (before / after) and restore. */
export function VersionsSheet({
  open,
  onClose,
  projectId,
  doc,
  unsaved,
  apply,
  onCompare,
  names,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  doc: HouseDoc;
  unsaved: number;
  apply: (ops: HouseOp[], label?: string) => void;
  onCompare: (name: string, doc: HouseDoc) => void;
  names: (userId: string | null) => string;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const key = ['house-versions', projectId];
  const versions = useQuery({
    queryKey: key,
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from('house_versions').select('id, name, rev, created_by, created_at').eq('project_id', projectId).order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      return data as VersionRow[];
    },
  });
  const loadDoc = async (id: string) => {
    const { data, error } = await supabase.from('house_versions').select('doc').eq('id', id).single();
    if (error) throw error;
    return (data as { doc: HouseDoc }).doc;
  };

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('save_house_version', { p_project: projectId, p_name: name.trim() || t('house.versions.defaultName') });
      if (error) throw error;
    },
    onSuccess: () => {
      setName('');
      toast({ title: t('house.versions.saved'), tone: 'love' });
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });
  const restore = useMutation({
    mutationFn: async (v: VersionRow) => {
      const target = await loadDoc(v.id);
      const ops = diffDocs(doc, target);
      // Restoring is itself an edit: it syncs to my partner and can be undone.
      for (let i = 0; i < ops.length; i += 500) apply(ops.slice(i, i + 500), 'restore');
      return ops.length;
    },
    onSuccess: (n, v) => {
      toast({ title: n ? t('house.versions.restored', { name: v.name }) : t('house.versions.same') });
      onClose();
    },
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });
  const preview = useMutation({
    mutationFn: async (v: VersionRow) => ({ name: v.name, doc: await loadDoc(v.id) }),
    onSuccess: (r) => {
      onCompare(r.name, r.doc);
      onClose();
    },
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('house_versions').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });

  return (
    <Sheet open={open} onClose={onClose} title={t('house.versions.title')}>
      <Field label={t('house.versions.name')} placeholder={t('house.versions.defaultName')} value={name} onChangeText={setName} maxLength={80} />
      <Button label={t('house.versions.save')} icon={History} loading={save.isPending} disabled={unsaved > 0} onPress={() => save.mutate()} />
      {unsaved > 0 ? (
        <Text variant="caption" tone="muted">
          {t('house.versions.waitSync')}
        </Text>
      ) : null}
      <Divider />
      {versions.isLoading ? (
        <OrbitLoader />
      ) : !versions.data?.length ? (
        <EmptyState art="house" title={t('house.versions.emptyTitle')} body={t('house.versions.emptyBody')} />
      ) : (
        versions.data.map((v) => {
          const d = new Date(v.created_at);
          return (
            <View key={v.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], paddingVertical: space[1] }}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {v.name}
                </Text>
                <Text variant="caption" tone="muted">
                  {formatCalendarDate(v.created_at.slice(0, 10), i18n.language, 'medium')} · {formatTime(d, i18n.language)} · {names(v.created_by)}
                </Text>
              </View>
              <IconButton icon={Eye} label={t('house.versions.compare')} size={36} onPress={() => preview.mutate(v)} disabled={preview.isPending} />
              <IconButton icon={RotateCcw} label={t('house.versions.restore')} size={36} onPress={() => restore.mutate(v)} disabled={restore.isPending} />
              <IconButton icon={Trash2} label={t('common.delete')} size={36} tone="plain" color={colors.textMuted} onPress={() => remove.mutate(v.id)} />
            </View>
          );
        })
      )}
    </Sheet>
  );
}
