import { applyOps, invertOps, withBase } from '../model/ops';
import type { Batch, Conflict, HouseDoc, HouseOp, RemoteBatch } from '../model/types';
import type { HouseTransport, TransportStatus } from './transport';

export type SyncStatus = 'loading' | 'live' | 'saving' | 'offline' | 'error';

type Pending = {
  batch: Batch;
  /** Undo entry this batch created (resolved when acknowledged). */
  undo?: UndoEntry;
};

type UndoEntry = {
  ops: HouseOp[]; // inverse ops
  label?: string;
  /** Server revision at which the original edit landed (base for undo). */
  ackRev: number | null;
};

export type EngineEvent =
  | { type: 'change' }
  | { type: 'conflict'; conflicts: Conflict[]; label?: string }
  | { type: 'remote'; batch: RemoteBatch }
  | { type: 'error'; message: string };

export interface PendingStore {
  load(projectId: string): Promise<{ doc: HouseDoc; rev: number; pending: Batch[] } | null>;
  save(projectId: string, state: { doc: HouseDoc; rev: number; pending: Batch[] }): Promise<void>;
}

const newId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/**
 * Client side of the collaborative house editor.
 *
 *  confirmed  — the server document at `rev` (source of truth)
 *  pending    — local batches not yet acknowledged, in order
 *  view       — confirmed + pending: what the user sees
 *
 * Batches are sent one at a time. Remote batches arrive through the realtime
 * subscription; any gap triggers a catch-up fetch, and a trimmed history
 * triggers a full reload, so a reconnecting device always converges on the
 * latest valid server state.
 */
export class HouseSyncEngine {
  confirmed: HouseDoc = {};
  rev = 0;
  view: HouseDoc = {};
  status: SyncStatus = 'loading';
  pending: Pending[] = [];
  undoStack: UndoEntry[] = [];
  redoStack: UndoEntry[] = [];

  private inFlight = false;
  private unsubscribe: (() => void) | null = null;
  private listeners = new Set<(e: EngineEvent) => void>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 500;
  private catchingUp: Promise<void> | null = null;
  private disposed = false;
  private transportStatus: TransportStatus = 'connecting';

  constructor(
    private transport: HouseTransport,
    readonly projectId: string,
    private store?: PendingStore,
  ) {}

  on(fn: (e: EngineEvent) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: EngineEvent) {
    for (const fn of this.listeners) fn(e);
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }
  get hasUnsaved() {
    return this.pending.length > 0;
  }

  async start() {
    const cached = await this.store?.load(this.projectId).catch(() => null);
    if (cached) {
      this.confirmed = cached.doc;
      this.rev = cached.rev;
      this.pending = cached.pending.map((batch) => ({ batch }));
      this.recompute();
    }
    const off = this.transport.subscribe(
      this.projectId,
      (b) => this.onRemote(b),
      (s) => this.onTransportStatus(s),
    );
    // Safety net: realtime payloads can be dropped (size limits, sleeping
    // radios). A periodic catch-up guarantees convergence regardless.
    const heartbeat = setInterval(() => {
      if (!this.inFlight && this.transportStatus === 'live') void this.catchUp().catch(() => undefined);
    }, 20000);
    this.unsubscribe = () => {
      off();
      clearInterval(heartbeat);
    };
    try {
      if (cached) await this.catchUp();
      else {
        const { doc, rev } = await this.transport.load(this.projectId);
        this.confirmed = doc;
        this.rev = rev;
        await this.catchUp();
      }
      this.setStatus(this.pending.length ? 'saving' : 'live');
    } catch (err) {
      this.setStatus(cached ? 'offline' : 'error');
      if (!cached) this.emit({ type: 'error', message: errorMessage(err) });
    }
    this.recompute();
    void this.flush();
  }

  dispose() {
    this.disposed = true;
    this.unsubscribe?.();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.listeners.clear();
  }

  /** Make a local edit. Returns the batch id. */
  apply(ops: HouseOp[], label?: string): string | null {
    if (!ops.length) return null;
    const based = withBase(ops, this.rev);
    const undo: UndoEntry = { ops: invertOps(this.view, based), label, ackRev: null };
    const batch: Batch = { id: newId(), ops: based, label };
    this.pending.push({ batch, undo });
    this.undoStack.push(undo);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.recompute();
    void this.persist();
    void this.flush();
    return batch.id;
  }

  undo() {
    return this.replay(this.undoStack, this.redoStack, 'undo');
  }

  redo() {
    return this.replay(this.redoStack, this.undoStack, 'redo');
  }

  private replay(from: UndoEntry[], to: UndoEntry[], label: string) {
    const entry = from.pop();
    if (!entry) return false;
    // Base the undo on the revision where the original edit landed: if the
    // partner changed the same fields since, the server rejects the undo
    // instead of silently erasing their work.
    const base = entry.ackRev ?? this.rev;
    const ops = withBase(entry.ops, base);
    const inverse: UndoEntry = { ops: invertOps(this.view, ops), label: entry.label, ackRev: null };
    const batch: Batch = { id: newId(), ops, label: `${label}:${entry.label ?? ''}` };
    this.pending.push({ batch, undo: inverse });
    to.push(inverse);
    this.recompute();
    void this.persist();
    void this.flush();
    return true;
  }

  private onTransportStatus(s: TransportStatus) {
    const was = this.transportStatus;
    this.transportStatus = s;
    if (s === 'offline') this.setStatus('offline');
    if (s === 'live' && was !== 'live') {
      void this.catchUp().then(() => this.flush());
    }
  }

  private onRemote(b: RemoteBatch) {
    if (b.rev <= this.rev) return;
    if (b.rev === this.rev + 1) {
      this.applyRemote(b);
      this.recompute();
      this.emit({ type: 'remote', batch: b });
      void this.persist();
    } else {
      void this.catchUp();
    }
  }

  private applyRemote(b: RemoteBatch) {
    this.confirmed = applyOps(this.confirmed, b.ops);
    this.rev = b.rev;
    const i = this.pending.findIndex((p) => p.batch.id === b.batchId);
    if (i >= 0) {
      const [p] = this.pending.splice(i, 1);
      if (p.undo) p.undo.ackRev = b.rev;
    }
  }

  async catchUp(): Promise<void> {
    if (this.catchingUp) return this.catchingUp;
    this.catchingUp = (async () => {
      try {
        const batches = await this.transport.fetchSince(this.projectId, this.rev);
        if (batches === null) {
          const { doc, rev } = await this.transport.load(this.projectId);
          this.confirmed = doc;
          this.rev = rev;
        } else {
          for (const b of batches) if (b.rev === this.rev + 1) this.applyRemote(b);
        }
        this.recompute();
        void this.persist();
      } finally {
        this.catchingUp = null;
      }
    })();
    return this.catchingUp;
  }

  async flush(): Promise<void> {
    if (this.inFlight || this.disposed) return;
    const next = this.pending[0];
    if (!next) {
      if (this.status !== 'offline' || this.transportStatus === 'live') this.setStatus('live');
      return;
    }
    this.inFlight = true;
    this.setStatus('saving');
    try {
      const result = await this.transport.submit(this.projectId, next.batch);
      this.retryDelay = 500;
      if (result.status === 'conflict') {
        const i = this.pending.indexOf(next);
        if (i >= 0) this.pending.splice(i, 1);
        const ui = this.undoStack.indexOf(next.undo!);
        if (ui >= 0) this.undoStack.splice(ui, 1);
        const ri = this.redoStack.indexOf(next.undo!);
        if (ri >= 0) this.redoStack.splice(ri, 1);
        this.emit({ type: 'conflict', conflicts: result.conflicts, label: next.batch.label });
      } else if (next.undo) {
        next.undo.ackRev = result.rev;
      }
      // Pull everything up to (and including) our committed batch; applying
      // it from the log removes it from `pending`, so it is never applied twice.
      await this.catchUp();
    } catch {
      this.setStatus('offline');
      this.scheduleRetry();
      this.inFlight = false;
      return;
    }
    this.inFlight = false;
    this.recompute();
    void this.persist();
    if (this.pending.length) void this.flush();
    else this.setStatus('live');
  }

  private scheduleRetry() {
    if (this.retryTimer || this.disposed) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.catchUp()
        .catch(() => undefined)
        .then(() => this.flush());
    }, this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 15000);
  }

  /** Ask the engine to retry now (e.g. network came back). */
  reconnect() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.retryDelay = 500;
    void this.catchUp()
      .catch(() => undefined)
      .then(() => this.flush());
  }

  private recompute() {
    let view = this.confirmed;
    for (const p of this.pending) view = applyOps(view, p.batch.ops);
    this.view = view;
    this.emit({ type: 'change' });
  }

  private setStatus(s: SyncStatus) {
    if (this.status === s) return;
    this.status = s;
    this.emit({ type: 'change' });
  }

  private async persist() {
    if (!this.store) return;
    try {
      await this.store.save(this.projectId, {
        doc: this.confirmed,
        rev: this.rev,
        pending: this.pending.map((p) => p.batch),
      });
    } catch {
      // Cache persistence is best-effort; the server stays authoritative.
    }
  }
}

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}
