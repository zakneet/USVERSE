import type { Entity, HouseDoc, HouseOp, UpdateOp } from './types';

/** JSON merge semantics shared with the server: a null field means "unset". */
function merge(entity: Entity, patch: Record<string, unknown>): Entity {
  const next: Record<string, unknown> = { ...entity };
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'type') continue;
    next[key] = value;
  }
  return next as Entity;
}

/** Applies one op immutably. Unknown targets are ignored (server is authoritative). */
export function applyOp(doc: HouseDoc, op: HouseOp): HouseDoc {
  switch (op.k) {
    case 'create':
      if (doc[op.id]) return doc;
      return { ...doc, [op.id]: op.data };
    case 'update': {
      const current = doc[op.id];
      if (!current) return doc;
      return { ...doc, [op.id]: merge(current, op.patch) };
    }
    case 'delete': {
      if (!doc[op.id]) return doc;
      const next = { ...doc };
      delete next[op.id];
      return next;
    }
  }
}

export function applyOps(doc: HouseDoc, ops: readonly HouseOp[]): HouseDoc {
  let next = doc;
  for (const op of ops) next = applyOp(next, op);
  return next;
}

/** The op that undoes `op` when applied to the document produced by `op`. */
export function invertOp(before: HouseDoc, op: HouseOp): HouseOp | null {
  switch (op.k) {
    case 'create':
      return before[op.id] ? null : { k: 'delete', id: op.id, base: 0 };
    case 'delete': {
      const prev = before[op.id];
      return prev ? { k: 'create', id: op.id, data: prev, base: 0 } : null;
    }
    case 'update': {
      const prev = before[op.id] as Record<string, unknown> | undefined;
      if (!prev) return null;
      const patch: Record<string, unknown> = {};
      for (const key of Object.keys(op.patch)) patch[key] = key in prev ? prev[key] : null;
      return { k: 'update', id: op.id, patch, base: 0 };
    }
  }
}

/** Inverse of a whole batch, in reverse order. */
export function invertOps(before: HouseDoc, ops: readonly HouseOp[]): HouseOp[] {
  const inverses: HouseOp[] = [];
  let doc = before;
  for (const op of ops) {
    const inv = invertOp(doc, op);
    if (inv) inverses.push(inv);
    doc = applyOp(doc, op);
  }
  return inverses.reverse();
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return (a ?? null) === (b ?? null);
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as object);
  const kb = Object.keys(b as object);
  const keys = new Set([...ka, ...kb]);
  for (const k of keys) {
    if (!deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  }
  return true;
}

/**
 * Ops that transform `from` into `to`. Used to restore a saved version or
 * accept an AI proposal *through* the collaborative pipeline, so restoring
 * never silently overwrites a partner's concurrent work.
 */
export function diffDocs(from: HouseDoc, to: HouseDoc): HouseOp[] {
  const ops: HouseOp[] = [];
  for (const [id, entity] of Object.entries(to)) {
    const prev = from[id];
    if (!prev) {
      ops.push({ k: 'create', id, data: entity, base: 0 });
    } else if (prev.type !== entity.type) {
      ops.push({ k: 'delete', id, base: 0 }, { k: 'create', id, data: entity, base: 0 });
    } else {
      const patch: Record<string, unknown> = {};
      const p = prev as Record<string, unknown>;
      const n = entity as Record<string, unknown>;
      for (const key of new Set([...Object.keys(p), ...Object.keys(n)])) {
        if (key === 'type') continue;
        if (!deepEqual(p[key], n[key])) patch[key] = key in n ? n[key] : null;
      }
      if (Object.keys(patch).length) ops.push({ k: 'update', id, patch, base: 0 } satisfies UpdateOp);
    }
  }
  for (const id of Object.keys(from)) if (!to[id]) ops.push({ k: 'delete', id, base: 0 });
  return ops;
}

export function withBase(ops: readonly HouseOp[], base: number): HouseOp[] {
  return ops.map((op) => ({ ...op, base }));
}

/** Entities that must be removed together with `id` (openings on a wall, ...). */
export function dependents(doc: HouseDoc, id: string): string[] {
  const entity = doc[id];
  if (!entity) return [];
  const out: string[] = [];
  if (entity.type === 'wall') {
    for (const [oid, e] of Object.entries(doc)) if (e.type === 'opening' && e.wall === id) out.push(oid);
  }
  if (entity.type === 'level') {
    for (const [eid, e] of Object.entries(doc)) {
      if ('level' in e && e.level === id) out.push(eid, ...dependents(doc, eid));
    }
  }
  return out;
}

export function entitiesOf<T extends Entity['type']>(doc: HouseDoc, type: T) {
  const out: [string, Extract<Entity, { type: T }>][] = [];
  for (const [id, e] of Object.entries(doc)) if (e.type === type) out.push([id, e as Extract<Entity, { type: T }>]);
  return out;
}
