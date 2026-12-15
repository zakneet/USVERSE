import { describe, expect, it } from 'vitest';
import { HouseSyncEngine } from './engine';
import { MemoryHouseServer, MemoryTransport } from './memoryServer';
import type { EngineEvent } from './engine';
import type { Item, Wall } from '../model/types';

const flush = () => new Promise((r) => setTimeout(r, 5));

async function setup() {
  const server = new MemoryHouseServer();
  server.createProject('p1');
  const ta = new MemoryTransport(server, 'alice');
  const tb = new MemoryTransport(server, 'bob');
  const a = new HouseSyncEngine(ta, 'p1');
  const b = new HouseSyncEngine(tb, 'p1');
  await a.start();
  await b.start();
  return { server, ta, tb, a, b };
}

const wall: Wall = {
  type: 'wall',
  level: 'L0',
  a: [0, 0],
  b: [4, 0],
  thickness: 0.2,
  height: 2.7,
  left: { mat: 'paint-warm-white' },
  right: { mat: 'paint-warm-white' },
};
const sofa: Item = { type: 'item', level: 'L0', cat: 'sofa-l', pos: [1, 0, 1], rot: 0, mats: { fabric: { mat: 'linen-sand' } } };

describe('collaborative house sync', () => {
  it('TEST 2/3 — an edit on one device appears on the other', async () => {
    const { a, b } = await setup();
    a.apply([{ k: 'create', id: 'w1', data: wall, base: 0 }], 'wall');
    await flush();
    expect(b.view.w1).toEqual(wall);
    b.apply([{ k: 'create', id: 's1', data: sofa, base: 0 }], 'sofa');
    await flush();
    expect((a.view.s1 as Item).pos).toEqual([1, 0, 1]);
    expect(a.rev).toBe(2);
    expect(b.rev).toBe(2);
  });

  it('TEST 4 — material change propagates', async () => {
    const { a, b } = await setup();
    b.apply([{ k: 'create', id: 's1', data: sofa, base: 0 }]);
    await flush();
    a.apply([{ k: 'update', id: 's1', patch: { mats: { fabric: { mat: 'velvet-berry' } } }, base: 0 }]);
    await flush();
    expect((b.view.s1 as Item).mats!.fabric.mat).toBe('velvet-berry');
  });

  it('TEST 5 — simultaneous edits in different rooms are both kept', async () => {
    const { a, b, ta, tb, server } = await setup();
    ta.setOnline(false);
    tb.setOnline(false);
    a.apply([{ k: 'create', id: 'wa', data: wall, base: 0 }]);
    b.apply([{ k: 'create', id: 'wb', data: { ...wall, a: [0, 5], b: [4, 5] }, base: 0 }]);
    ta.setOnline(true);
    tb.setOnline(true);
    a.reconnect();
    b.reconnect();
    await flush();
    await flush();
    expect(Object.keys(server.state('p1').doc).sort()).toEqual(['wa', 'wb']);
    expect(Object.keys(a.view).sort()).toEqual(['wa', 'wb']);
    expect(Object.keys(b.view).sort()).toEqual(['wa', 'wb']);
  });

  it('TEST 5b — concurrent edits of different fields of the same object both apply', async () => {
    const { a, b, ta } = await setup();
    a.apply([{ k: 'create', id: 's1', data: sofa, base: 0 }]);
    await flush();
    ta.setOnline(false);
    a.apply([{ k: 'update', id: 's1', patch: { pos: [3, 0, 3] }, base: 0 }]);
    b.apply([{ k: 'update', id: 's1', patch: { mats: { fabric: { mat: 'velvet-berry' } } }, base: 0 }]);
    await flush();
    ta.setOnline(true);
    a.reconnect();
    await flush();
    await flush();
    for (const e of [a, b]) {
      const s = e.view.s1 as Item;
      expect(s.pos).toEqual([3, 0, 3]);
      expect(s.mats!.fabric.mat).toBe('velvet-berry');
    }
  });

  it('TEST 6 — conflicting edit of the same field is rejected predictably, never silently', async () => {
    const { a, b, ta, server } = await setup();
    a.apply([{ k: 'create', id: 's1', data: sofa, base: 0 }]);
    await flush();
    const events: EngineEvent[] = [];
    a.on((e) => events.push(e));
    ta.setOnline(false);
    a.apply([{ k: 'update', id: 's1', patch: { pos: [9, 0, 9] }, base: 0 }], 'move');
    b.apply([{ k: 'update', id: 's1', patch: { pos: [2, 0, 2] }, base: 0 }], 'move');
    await flush();
    ta.setOnline(true);
    a.reconnect();
    await flush();
    await flush();
    // the first committed edit wins; the later one receives explicit feedback
    expect((server.state('p1').doc.s1 as Item).pos).toEqual([2, 0, 2]);
    expect((a.view.s1 as Item).pos).toEqual([2, 0, 2]);
    expect(events.some((e) => e.type === 'conflict' && e.conflicts[0].field === 'pos')).toBe(true);
  });

  it('TEST 9 — a device that was offline catches up and flushes its own edits', async () => {
    const { a, b, ta } = await setup();
    ta.setOnline(false);
    b.apply([{ k: 'create', id: 'w1', data: wall, base: 0 }]);
    b.apply([{ k: 'create', id: 'w2', data: { ...wall, a: [4, 0], b: [4, 4] }, base: 0 }]);
    a.apply([{ k: 'create', id: 's1', data: sofa, base: 0 }]);
    await flush();
    expect(a.view.w1).toBeUndefined();
    expect(a.status).toBe('offline');
    ta.setOnline(true);
    a.reconnect();
    await flush();
    await flush();
    expect(Object.keys(a.view).sort()).toEqual(['s1', 'w1', 'w2']);
    expect(a.rev).toBe(b.rev);
    expect(a.pending).toHaveLength(0);
  });

  it('undo/redo travel through the server and reach the partner', async () => {
    const { a, b } = await setup();
    a.apply([{ k: 'create', id: 's1', data: sofa, base: 0 }]);
    await flush();
    a.apply([{ k: 'update', id: 's1', patch: { rot: Math.PI / 2 }, base: 0 }]);
    await flush();
    a.undo();
    await flush();
    expect((b.view.s1 as Item).rot).toBe(0);
    a.redo();
    await flush();
    expect((b.view.s1 as Item).rot).toBeCloseTo(Math.PI / 2);
    a.undo();
    a.undo();
    await flush();
    expect(b.view.s1).toBeUndefined();
  });

  it('undo does not erase a change the partner made afterwards', async () => {
    const { a, b } = await setup();
    const events: EngineEvent[] = [];
    a.on((e) => events.push(e));
    a.apply([{ k: 'create', id: 's1', data: sofa, base: 0 }]);
    await flush();
    a.apply([{ k: 'update', id: 's1', patch: { pos: [5, 0, 5] }, base: 0 }]);
    await flush();
    b.apply([{ k: 'update', id: 's1', patch: { pos: [7, 0, 7] }, base: 0 }]);
    await flush();
    a.undo();
    await flush();
    expect((b.view.s1 as Item).pos).toEqual([7, 0, 7]);
    expect(events.some((e) => e.type === 'conflict')).toBe(true);
  });

  it('TEST 8 — reopening loads the complete saved house', async () => {
    const { a, server } = await setup();
    a.apply([
      { k: 'create', id: 'w1', data: wall, base: 0 },
      { k: 'create', id: 's1', data: sofa, base: 0 },
    ]);
    await flush();
    a.dispose();
    const again = new HouseSyncEngine(new MemoryTransport(server, 'alice'), 'p1');
    await again.start();
    expect(Object.keys(again.view).sort()).toEqual(['s1', 'w1']);
  });

  it('reloads the full document when the op history was trimmed', async () => {
    const { a, b, tb, server } = await setup();
    tb.setOnline(false);
    for (let i = 0; i < 5; i++) a.apply([{ k: 'create', id: `w${i}`, data: wall, base: 0 }]);
    await flush();
    server.trimmedBefore = 3;
    tb.setOnline(true);
    b.reconnect();
    await flush();
    expect(Object.keys(b.view)).toHaveLength(5);
    expect(b.rev).toBe(5);
  });

  it('retries a batch after a lost response without duplicating it', async () => {
    const { a, b, ta } = await setup();
    const original = ta.submit.bind(ta);
    let first = true;
    ta.submit = async (pid, batch) => {
      const res = await original(pid, batch);
      if (first) {
        first = false;
        throw new Error('response lost');
      }
      return res;
    };
    a.apply([{ k: 'create', id: 'w1', data: wall, base: 0 }]);
    await new Promise((r) => setTimeout(r, 700));
    expect(a.pending).toHaveLength(0);
    expect(b.rev).toBe(1);
  });
});
