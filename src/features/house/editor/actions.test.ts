import { describe, expect, it } from 'vitest';
import { deriveLevels } from '../model/derive';
import { applyOps } from '../model/ops';
import type { HouseDoc, Item } from '../model/types';
import { pointInPolygon, wallLength } from '../model/geometry';
import { addLevelOps, deleteOps, dragItemTarget, furnishRoomOps, moveNodeOps, moveWallOps, openingOps, roomRectOps, snapToWall, splitWallOps, defaultWallStyle } from './actions';
import { templateOps, type TemplateNames } from './templates';

const names: TemplateNames = {
  ground: 'Ground',
  upper: 'Upper',
  rooms: {
    living: 'Living',
    kitchen: 'Kitchen',
    dining: 'Dining',
    bedroom: 'Bedroom',
    bathroom: 'Bath',
    office: 'Office',
    hall: 'Hall',
    kids: 'Kids',
    laundry: 'Laundry',
    garage: 'Garage',
    other: 'Room',
  },
};

function base() {
  let doc: HouseDoc = {};
  const l = addLevelOps([], 'G', false);
  doc = applyOps(doc, l.ops);
  return { doc, level: l.id };
}

describe('room & wall editing', () => {
  it('a rectangle room creates four joined walls and a detected, tagged room', () => {
    let { doc, level } = base();
    const info = deriveLevels(doc)[0];
    doc = applyOps(doc, roomRectOps(info, [0, 0], [4, 3], defaultWallStyle(info.level), 'living', 'Living', { mat: 'oak-natural' }));
    const lv = deriveLevels(doc)[0];
    expect(lv.walls).toHaveLength(4);
    expect(lv.rooms).toHaveLength(1);
    expect(lv.rooms[0].tag?.name).toBe('Living');
    expect(lv.rooms[0].area).toBeCloseTo(12, 5);
    expect(level).toBeTruthy();
  });

  it('an adjacent room reuses the shared wall instead of doubling it', () => {
    let { doc } = base();
    let info = deriveLevels(doc)[0];
    doc = applyOps(doc, roomRectOps(info, [0, 0], [4, 3], defaultWallStyle(info.level), 'living', 'A', { mat: 'oak-natural' }));
    info = deriveLevels(doc)[0];
    doc = applyOps(doc, roomRectOps(info, [4, 0], [7, 3], defaultWallStyle(info.level), 'kitchen', 'B', { mat: 'tile-white' }));
    const lv = deriveLevels(doc)[0];
    expect(lv.walls).toHaveLength(7);
    expect(lv.rooms).toHaveLength(2);
  });

  it('dragging a corner keeps both walls joined', () => {
    let { doc } = base();
    let info = deriveLevels(doc)[0];
    doc = applyOps(doc, roomRectOps(info, [0, 0], [4, 3], defaultWallStyle(info.level), 'living', 'A', { mat: 'oak-natural' }));
    info = deriveLevels(doc)[0];
    const ops = moveNodeOps(info, [4, 3], [5, 4]);
    expect(ops).toHaveLength(2);
    doc = applyOps(doc, ops);
    expect(deriveLevels(doc)[0].rooms).toHaveLength(1);
  });

  it('moving a wall stretches its neighbours', () => {
    let { doc } = base();
    let info = deriveLevels(doc)[0];
    doc = applyOps(doc, roomRectOps(info, [0, 0], [4, 3], defaultWallStyle(info.level), 'living', 'A', { mat: 'oak-natural' }));
    info = deriveLevels(doc)[0];
    const east = info.walls.find(([, w]) => w.a[0] === 4 && w.b[0] === 4)!;
    doc = applyOps(doc, moveWallOps(info, east[0], [1, 0]));
    expect(deriveLevels(doc)[0].rooms[0].area).toBeCloseTo(15, 5);
  });

  it('openings never overlap and slide to a free spot', () => {
    let { doc } = base();
    const info = deriveLevels(doc)[0];
    doc = applyOps(doc, roomRectOps(info, [0, 0], [4, 3], defaultWallStyle(info.level), 'living', 'A', { mat: 'oak-natural' }));
    const wid = deriveLevels(doc)[0].walls.find(([, w]) => wallLength(w) === 4)![0];
    const a = openingOps(doc, wid, 'window', 2)!;
    doc = applyOps(doc, a.ops);
    const b = openingOps(doc, wid, 'window', 2)!;
    expect(b).not.toBeNull();
    doc = applyOps(doc, b.ops);
    const ops = Object.values(doc).filter((e) => e.type === 'opening');
    expect(ops).toHaveLength(2);
    const [o1, o2] = ops as { offset: number; width: number }[];
    expect(Math.abs(o1.offset - o2.offset)).toBeGreaterThanOrEqual((o1.width + o2.width) / 2);
  });

  it('splitting a wall keeps openings on the right piece; deleting a wall removes its openings', () => {
    let { doc } = base();
    const info = deriveLevels(doc)[0];
    doc = applyOps(doc, roomRectOps(info, [0, 0], [6, 3], defaultWallStyle(info.level), 'living', 'A', { mat: 'oak-natural' }));
    const wid = deriveLevels(doc)[0].walls.find(([, w]) => wallLength(w) === 6 && w.a[1] === 0)![0];
    doc = applyOps(doc, openingOps(doc, wid, 'door', 4.5)!.ops);
    doc = applyOps(doc, splitWallOps(doc, wid, [3, 0]));
    const door = Object.values(doc).find((e) => e.type === 'opening')!;
    expect(door.type === 'opening' && door.wall !== wid).toBe(true);
    const del = deleteOps(doc, [door.type === 'opening' ? door.wall : '']);
    expect(del).toHaveLength(2);
  });
});

describe('furniture placement', () => {
  it('wall-mounted items sit flush against the wall and face the room', () => {
    let { doc } = base();
    const info = deriveLevels(doc)[0];
    doc = applyOps(doc, roomRectOps(info, [0, 0], [4, 3], defaultWallStyle(info.level), 'living', 'A', { mat: 'oak-natural' }));
    const lv = deriveLevels(doc)[0];
    const s = snapToWall(lv, [2, 0.5], 0.06, 1)!;
    expect(s.pos[1]).toBeCloseTo(0.1 + 0.03 + 0.005, 3);
    expect(Math.abs(Math.sin(s.rot))).toBeLessThan(1e-6); // facing +z (into the room)
    const item: Item = { type: 'item', level: lv.id, cat: 'tv', pos: [2, 1.05, 1], rot: 0 };
    const t = dragItemTarget(lv, item, [2, 2.6]);
    expect(t.pos[2]).toBeCloseTo(3 - 0.1 - 0.03 - 0.005, 3);
    expect(Math.abs(Math.cos(t.rot) + 1)).toBeLessThan(1e-6); // facing -z
  });

  it('the furnishing helper keeps every floor piece inside the room', () => {
    for (const kind of ['living', 'bedroom', 'kitchen', 'dining', 'bathroom', 'office', 'kids'] as const) {
      let { doc } = base();
      const info = deriveLevels(doc)[0];
      doc = applyOps(doc, roomRectOps(info, [0, 0], [5, 4], defaultWallStyle(info.level), kind, kind, { mat: 'oak-natural' }));
      const lv = deriveLevels(doc)[0];
      const ops = furnishRoomOps(doc, lv, lv.rooms[0]);
      expect(ops.length, kind).toBeGreaterThan(2);
      for (const op of ops) {
        if (op.k !== 'create' || op.data.type !== 'item') continue;
        expect(pointInPolygon([op.data.pos[0], op.data.pos[2]], lv.rooms[0].poly), `${kind} ${op.data.cat}`).toBe(true);
      }
    }
  });
});

describe('templates', () => {
  it.each(['empty', 'cottage', 'villa'] as const)('%s builds a coherent house', (id) => {
    const ops = templateOps(id, names);
    expect(ops.length).toBeLessThanOrEqual(800);
    const doc = applyOps({}, ops);
    const levels = deriveLevels(doc);
    expect(levels.length).toBeGreaterThanOrEqual(1);
    if (id !== 'empty') {
      const tagged = levels[0].rooms.filter((r) => r.tag);
      expect(tagged.length).toBeGreaterThanOrEqual(5);
      expect(Object.values(doc).filter((e) => e.type === 'item').length).toBeGreaterThan(30);
      expect(Object.values(doc).filter((e) => e.type === 'opening').length).toBeGreaterThan(10);
    }
    if (id === 'villa') expect(levels).toHaveLength(2);
  });
});
