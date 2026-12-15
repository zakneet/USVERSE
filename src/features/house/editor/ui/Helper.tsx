import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Eye, Sparkles, X } from 'lucide-react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Surface, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { LevelInfo, RoomInfo } from '../../model/derive';
import type { HouseDoc, HouseOp } from '../../model/types';
import { furnishRoomOps } from '../actions';

export type Proposal = { id: string; author_id: string; title: string; ops: HouseOp[]; status: 'pending' | 'approved' | 'declined'; created_at: string };

/**
 * The Dream helper runs on this device (rules about clearances, walls,
 * doors and windows) — nothing about the couple's home is sent to an AI
 * service. Its layouts are proposals: the other partner approves them first.
 */
export function helperFurnish(doc: HouseDoc, info: LevelInfo, rooms: RoomInfo[]) {
  const ops: HouseOp[] = [];
  for (const r of rooms) ops.push(...furnishRoomOps(doc, info, r));
  return ops.slice(0, 400);
}

export function useProposals(projectId: string) {
  const qc = useQueryClient();
  const key = ['house-proposals', projectId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('house_proposals')
        .select('id, author_id, title, ops, status, created_at')
        .eq('project_id', projectId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Proposal[];
    },
  });
  useEffect(() => {
    const ch = supabase
      .channel(`proposals:${projectId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'house_proposals', filter: `project_id=eq.${projectId}` }, () => void qc.invalidateQueries({ queryKey: key }))
      .subscribe();
    return () => void supabase.removeChannel(ch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, qc]);
  return q;
}

/** My draft (shown as a live preview) before it goes to my partner. */
export function DraftCard({ title, count, onSend, onDiscard, sending }: { title: string; count: number; onSend: () => void; onDiscard: () => void; sending: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Surface lift="lifted" style={{ gap: space[2] }}>
      <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
        <Sparkles size={18} color={colors.love} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {title}
        </Text>
      </View>
      <Text variant="caption" tone="muted">
        {t('house.helper.draftBody', { count })}
      </Text>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label={t('house.helper.send')} size="sm" variant="love" loading={sending} onPress={onSend} testID="helper-send" />
        <Button label={t('house.helper.discard')} size="sm" variant="ghost" onPress={onDiscard} />
      </View>
    </Surface>
  );
}

/** A pending proposal: my partner can preview, approve or decline; I can withdraw mine. */
export function ProposalCard({
  proposal,
  mine,
  partnerName,
  previewing,
  onPreview,
  onApproved,
}: {
  proposal: Proposal;
  mine: boolean;
  partnerName: string;
  previewing: boolean;
  onPreview: (ops: HouseOp[] | null) => void;
  onApproved: (ops: HouseOp[], title: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const decide = useMutation({
    mutationFn: async (approve: boolean) => {
      const { data, error } = await supabase.rpc('decide_house_proposal', { p_id: proposal.id, p_approve: approve });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (status, approve) => {
      onPreview(null);
      if (approve && status === 'approved') onApproved(proposal.ops, proposal.title);
      void qc.invalidateQueries({ queryKey: ['house-proposals'] });
    },
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });
  const withdraw = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('house_proposals').delete().eq('id', proposal.id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['house-proposals'] }),
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });
  const pieces = proposal.ops.filter((o) => o.k === 'create').length;
  return (
    <Surface lift="lifted" style={{ gap: space[2], borderWidth: previewing ? 2 : 0, borderColor: colors.love }}>
      <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
        <Sparkles size={18} color={colors.love} />
        <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>
          {mine ? t('house.helper.waiting', { name: partnerName }) : t('house.helper.suggests', { name: partnerName })}
        </Text>
      </View>
      <Text variant="caption" tone="muted">
        {proposal.title} · {t('house.helper.pieces', { count: pieces })}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        <Button label={previewing ? t('house.helper.hide') : t('house.helper.preview')} icon={Eye} size="sm" variant="soft" onPress={() => onPreview(previewing ? null : proposal.ops)} />
        {mine ? (
          <Button label={t('house.helper.withdraw')} size="sm" variant="ghost" loading={withdraw.isPending} onPress={() => withdraw.mutate()} />
        ) : (
          <>
            <Button
              label={t('house.helper.approve')}
              icon={Check}
              size="sm"
              variant="love"
              loading={decide.isPending && decide.variables === true}
              onPress={() => decide.mutate(true)}
              testID="helper-approve"
            />
            <Button label={t('house.helper.decline')} icon={X} size="sm" variant="ghost" loading={decide.isPending && decide.variables === false} onPress={() => decide.mutate(false)} />
          </>
        )}
      </View>
    </Surface>
  );
}
