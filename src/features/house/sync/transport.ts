import type { Batch, HouseDoc, RemoteBatch, SubmitResult } from '../model/types';

export type TransportStatus = 'connecting' | 'live' | 'offline';

/** Contract the sync engine needs from a backend. */
export interface HouseTransport {
  load(projectId: string): Promise<{ doc: HouseDoc; rev: number }>;
  /** Batches with rev > afterRev, ascending. Returns null when history was trimmed. */
  fetchSince(projectId: string, afterRev: number): Promise<RemoteBatch[] | null>;
  submit(projectId: string, batch: Batch): Promise<SubmitResult>;
  subscribe(
    projectId: string,
    onBatch: (batch: RemoteBatch) => void,
    onStatus: (status: TransportStatus) => void,
  ): () => void;
}
