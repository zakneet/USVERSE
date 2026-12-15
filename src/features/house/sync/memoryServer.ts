import { applyOp } from '../model/ops';
import type { Batch, Conflict, HouseDoc, RemoteBatch, SubmitResult } from '../model/types';
import type { HouseTransport, TransportStatus } from './transport';

/**
 * In-process reference implementation of public.submit_house_ops().
 * Used by the test-suite to exercise the sync engine with several clients,
 * dropped connections and concurrent edits; the SQL function implements the
 * exact same rules.
 */
export class MemoryHouseServer {
  private projects = new Map<string, { doc: HouseDoc; revs: Record<string, Record<string, [number, string]>>; rev: number; log: RemoteBatch[] }>();
  private listeners = new Map<string, Set<(b: RemoteBatch) => void>>();
  trimmedBefore = 0;

  createProject(id: string, doc: HouseDoc = {}) {
    this.projects.set(id, { doc, revs: {}, rev: 0, log: [] });
  }

  state(id: string) {
    return this.projects.get(id)!;
  }

  submit(projectId: string, batch: Batch, author: string): SubmitResult {
    const p = this.projects.get(projectId);
    if (!p) throw new Error('not_found');
    const dup = p.log.find((b) => b.batchId === batch.id);
    if (dup) return { status: 'duplicate', rev: dup.rev };
    const rev = p.rev + 1;
    let doc = p.doc;
    const revs = structuredClone(p.revs);
    const conflicts: Conflict[] = [];
    for (const op of batch.ops) {
      if (op.k === 'create') {
        if (doc[op.id]) {
          conflicts.push({ id: op.id, reason: 'exists' });
          continue;
        }
        revs[op.id] = { _: [rev, author] };
      } else if (op.k === 'update') {
        if (!doc[op.id]) {
          conflicts.push({ id: op.id, reason: 'missing' });
          continue;
        }
        for (const field of Object.keys(op.patch)) {
          const fr = revs[op.id]?.[field];
          if (fr && fr[0] > op.base && fr[1] !== author) {
            conflicts.push({ id: op.id, field, reason: 'modified', by: fr[1], rev: fr[0] });
          }
        }
        for (const field of Object.keys(op.patch)) {
          revs[op.id] = { ...(revs[op.id] ?? {}), [field]: [rev, author] };
        }
      } else {
        if (!doc[op.id]) continue;
        for (const [field, fr] of Object.entries(revs[op.id] ?? {})) {
          if (fr[0] > op.base && fr[1] !== author) {
            conflicts.push({ id: op.id, field, reason: 'modified', by: fr[1], rev: fr[0] });
          }
        }
        delete revs[op.id];
      }
      doc = applyOp(doc, op);
    }
    if (conflicts.length) return { status: 'conflict', rev: p.rev, conflicts };
    const remote: RemoteBatch = { rev, batchId: batch.id, authorId: author, ops: batch.ops, label: batch.label };
    p.doc = doc;
    p.revs = revs;
    p.rev = rev;
    p.log.push(remote);
    for (const l of this.listeners.get(projectId) ?? []) l(remote);
    return { status: 'ok', rev };
  }

  listen(projectId: string, fn: (b: RemoteBatch) => void) {
    const set = this.listeners.get(projectId) ?? new Set();
    set.add(fn);
    this.listeners.set(projectId, set);
    return () => set.delete(fn);
  }
}

/** A client connection to the memory server, with a simulated network switch. */
export class MemoryTransport implements HouseTransport {
  online = true;
  private statusFns = new Set<(s: TransportStatus) => void>();
  private unsubs: (() => void)[] = [];
  private onBatchFns = new Set<(b: RemoteBatch) => void>();

  constructor(
    private server: MemoryHouseServer,
    private author: string,
  ) {}

  private assertOnline() {
    if (!this.online) throw new Error('network_offline');
  }

  async load(projectId: string) {
    this.assertOnline();
    const s = this.server.state(projectId);
    return { doc: structuredClone(s.doc), rev: s.rev };
  }

  async fetchSince(projectId: string, afterRev: number) {
    this.assertOnline();
    if (afterRev < this.server.trimmedBefore) return null;
    return this.server
      .state(projectId)
      .log.filter((b) => b.rev > afterRev)
      .map((b) => structuredClone(b));
  }

  async submit(projectId: string, batch: Batch) {
    this.assertOnline();
    return this.server.submit(projectId, structuredClone(batch), this.author);
  }

  subscribe(projectId: string, onBatch: (b: RemoteBatch) => void, onStatus: (s: TransportStatus) => void) {
    this.statusFns.add(onStatus);
    this.onBatchFns.add(onBatch);
    const off = this.server.listen(projectId, (b) => {
      if (this.online) onBatch(structuredClone(b));
    });
    this.unsubs.push(off);
    queueMicrotask(() => onStatus(this.online ? 'live' : 'offline'));
    return () => {
      off();
      this.statusFns.delete(onStatus);
      this.onBatchFns.delete(onBatch);
    };
  }

  setOnline(online: boolean) {
    this.online = online;
    for (const fn of this.statusFns) fn(online ? 'live' : 'offline');
  }
}
