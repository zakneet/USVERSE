import type { SupabaseClient } from '@supabase/supabase-js';
import type { Batch, HouseDoc, HouseOp, RemoteBatch, SubmitResult } from '../model/types';
import type { HouseTransport, TransportStatus } from './transport';

type OpRow = { rev: number; batch_id: string; author_id: string | null; ops: HouseOp[]; label: string | null };

const toRemote = (r: OpRow): RemoteBatch => ({
  rev: Number(r.rev),
  batchId: r.batch_id,
  authorId: r.author_id,
  ops: r.ops,
  label: r.label,
});

/** Supabase-backed transport: RPC for writes, op log + postgres_changes for reads. */
export class SupabaseHouseTransport implements HouseTransport {
  constructor(private client: SupabaseClient) {}

  async load(projectId: string) {
    const { data, error } = await this.client.from('house_projects').select('doc, rev').eq('id', projectId).single();
    if (error) throw error;
    return { doc: (data.doc ?? {}) as HouseDoc, rev: Number(data.rev) };
  }

  async fetchSince(projectId: string, afterRev: number) {
    const { data, error } = await this.client
      .from('house_ops')
      .select('rev, batch_id, author_id, ops, label')
      .eq('project_id', projectId)
      .gt('rev', afterRev)
      .order('rev', { ascending: true })
      .limit(1000);
    if (error) throw error;
    const rows = (data ?? []) as OpRow[];
    if (rows.length && Number(rows[0].rev) !== afterRev + 1) return null; // history trimmed
    if (rows.length === 1000) return null; // too far behind: reload the document
    return rows.map(toRemote);
  }

  async submit(projectId: string, batch: Batch): Promise<SubmitResult> {
    const { data, error } = await this.client.rpc('submit_house_ops', {
      p_project: projectId,
      p_batch: batch.id,
      p_ops: batch.ops,
      p_label: batch.label ?? null,
    });
    if (error) throw error;
    return data as SubmitResult;
  }

  subscribe(projectId: string, onBatch: (b: RemoteBatch) => void, onStatus: (s: TransportStatus) => void) {
    onStatus('connecting');
    const channel = this.client
      .channel(`house-ops:${projectId}:${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'house_ops', filter: `project_id=eq.${projectId}` },
        (payload) => onBatch(toRemote(payload.new as OpRow)),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') onStatus('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') onStatus('offline');
      });
    return () => {
      void this.client.removeChannel(channel);
    };
  }
}
