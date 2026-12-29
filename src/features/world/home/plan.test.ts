import { describe, expect, it } from 'vitest';
import { templateOps, type TemplateId, ROOM_KINDS } from '@/features/house/editor/templates';
import { applyOps } from '@/features/house/model/ops';
import type { HouseDoc } from '@/features/house/model/types';
import { random } from '../island/map';
import { floorOf, type Plan, planOf, roomOf, settleIn, storeyAt, viewOf } from './plan';

const names = { ground: 'g', upper: 'u', rooms: Object.fromEntries(ROOM_KINDS.map((k) => [k, k])) as never };
const doc = (id: TemplateId): HouseDoc => applyOps({}, templateOps(id, names));
type Blocks = Plan['walls'];
const inside = (blocks: Blocks, x: number, z: number) =>
  blocks.some((b) => {
    // Clearly inside a block that is the right way round.
    return b.poly.every((a, i) => {
      const c = b.poly[(i + 1) % b.poly.length];
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      return ((x - a[0]) * (c[1] - a[1]) - (z - a[1]) * (c[0] - a[0])) / l < -0.02;
    });
  });

describe.each(['cottage', 'villa'] as const)('walking through the %s', (id) => {
  const plan = planOf(doc(id));
  const start = plan.start;

  it('starts outside, in front of a door, and leads in', () => {
    const st = plan.storeys[0];
    expect(roomOf(st, start)).toBeNull();
    let p = { x: start.x, z: start.z };
    for (let i = 0; i < 60; i++) p = settleIn(plan, { x: p.x + Math.sin(start.yaw) * 0.09, z: p.z + Math.cos(start.yaw) * 0.09 }, p, st.y);
    expect(roomOf(st, p)).not.toBeNull();
  });

  it('never lets anyone into a wall or a cupboard, however they walk', () => {
    const rnd = random(3);
    for (const st of plan.storeys) {
      let p = st.index ? { ...plan.climbs[0].top } : { x: start.x, z: start.z };
      for (let i = 0; i < 1500; i++) {
        const a = rnd() * 6.3;
        for (let k = 0; k < 5; k++) p = { ...p, ...settleIn(plan, { x: p.x + Math.sin(a) * 0.4, z: p.z + Math.cos(a) * 0.4 }, p, st.y) };
        if (inside(storeyAt(plan, st.y).blocks, p.x, p.z)) throw new Error(`stuck at ${p.x.toFixed(2)} ${p.z.toFixed(2)} on ${st.index}`);
        if (st.index) expect(roomOf(st, p) ?? st.info.areas.length).toBeTruthy();
      }
    }
  });

  it('puts every chair and bed on a floor, with a short name both phones agree on', () => {
    expect(plan.seats.length).toBeGreaterThan(4);
    expect(new Set(plan.seats.map((s) => s.id)).size).toBe(plan.seats.length);
    for (const s of plan.seats) {
      expect(s.id.length).toBeLessThanOrEqual(12);
      expect(s.h).toBeGreaterThan(0.2);
      expect(s.h).toBeLessThan(1);
    }
    expect(planOf(doc(id)).seats.length).toBe(plan.seats.length);
  });

  it('keeps the camera on this side of the walls', () => {
    const rnd = random(8);
    const st = plan.storeys[0];
    for (const r of st.info.rooms) {
      const at: [number, number, number] = [r.label[0], st.y + 1.3, r.label[1]];
      for (let i = 0; i < 40; i++) {
        const a = rnd() * 6.3;
        const d = viewOf(plan, at, [Math.sin(a), 0.1, Math.cos(a)], 12);
        expect(d).toBeGreaterThan(0.1);
        const y = at[1] + 0.1 * d;
        const walls = plan.walls.filter((b) => b.y0 < y && b.y1 > y);
        expect(inside(walls, at[0] + Math.sin(a) * d, at[2] + Math.cos(a) * d)).toBe(false);
      }
    }
  });

  it('leads up and down when there is another floor', () => {
    if (plan.storeys.length < 2) return;
    expect(plan.climbs.length).toBeGreaterThan(0);
    const c = plan.climbs[0];
    const up = plan.storeys[c.to];
    expect(roomOf(up, c.top)).not.toBeNull();
    expect(roomOf(plan.storeys[c.from], c.foot)).not.toBeNull();
    expect(floorOf(plan, c.top.x, c.top.z, up.y)).toBeCloseTo(up.y);
    expect(floorOf(plan, c.foot.x, c.foot.z, 0)).toBeLessThan(up.y);
  });
});

it('copes with an empty piece of land', () => {
  const plan = planOf(doc('empty'));
  expect(floorOf(plan, 0, 0, 0)).toBe(0);
  expect(Number.isFinite(plan.start.x)).toBe(true);
});
