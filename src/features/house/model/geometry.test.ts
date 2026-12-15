import { describe, expect, it } from 'vitest';
import { computeFootprints, detectRooms, fitOpening, mainBuilding, polygonArea, rectCorners, snapPoint, wallPieces } from './geometry';
import type { Opening, Vec2, Wall } from './types';

const wall = (a: Vec2, b: Vec2, t = 0.2): Wall => ({ type: 'wall', level: 'L0', a, b, thickness: t, height: 2.7, left: { mat: 'paint-warm-white' }, right: { mat: 'paint-warm-white' } });

const loop = (pts: Vec2[]) => pts.map((p, i) => wall(p, pts[(i + 1) % pts.length]));

describe('room detection', () => {
  it('finds one room in a closed rectangle with the correct area', () => {
    const rooms = detectRooms(loop(rectCorners([0, 0], [5, 4])));
    expect(rooms).toHaveLength(1);
    expect(rooms[0].area).toBeCloseTo(20, 5);
  });

  it('splits a rectangle with a dividing wall into two rooms (T-junctions)', () => {
    const walls = [...loop(rectCorners([0, 0], [6, 4])), wall([2, 0], [2, 4])];
    const rooms = detectRooms(walls);
    expect(rooms.map((r) => Math.round(r.area)).sort()).toEqual([16, 8]);
  });

  it('handles crossing walls and L-shaped (concave) rooms', () => {
    const L: Vec2[] = [
      [0, 0],
      [6, 0],
      [6, 3],
      [3, 3],
      [3, 6],
      [0, 6],
    ];
    const rooms = detectRooms(loop(L));
    expect(rooms).toHaveLength(1);
    expect(rooms[0].area).toBeCloseTo(27, 5);
    // label point lies inside the concave polygon
    const [x, z] = rooms[0].label;
    expect(x < 3 || z < 3).toBe(true);
  });

  it('ignores open (non-enclosing) walls', () => {
    expect(detectRooms([wall([0, 0], [5, 0]), wall([5, 0], [5, 5])])).toHaveLength(0);
  });

  it('is independent of drawing direction', () => {
    const cw = detectRooms(loop(rectCorners([0, 0], [3, 3])));
    const ccw = detectRooms(loop([...rectCorners([0, 0], [3, 3])].reverse()));
    expect(cw[0].area).toBeCloseTo(ccw[0].area, 6);
  });
});

describe('wall joints', () => {
  it('mitres an L corner so outer corners meet exactly', () => {
    const walls: [string, Wall][] = [
      ['w1', wall([0, 0], [4, 0])],
      ['w2', wall([4, 0], [4, 3])],
    ];
    const { footprints } = computeFootprints(walls);
    const f1 = footprints.get('w1')!;
    const f2 = footprints.get('w2')!;
    // the two footprints share both corner points at the joint
    const pts1 = [f1.Lb, f1.Rb].map((p) => p.map((v) => +v.toFixed(4)).join(','));
    const pts2 = [f2.La, f2.Ra].map((p) => p.map((v) => +v.toFixed(4)).join(','));
    expect(new Set([...pts1, ...pts2]).size).toBe(2);
    expect(pts1).toContain('4.1,-0.1');
    expect(pts1).toContain('3.9,0.1');
  });

  it('produces a joint cap where three walls meet', () => {
    const walls: [string, Wall][] = [
      ['a', wall([0, 0], [2, 0])],
      ['b', wall([2, 0], [4, 0])],
      ['c', wall([2, 0], [2, 3])],
    ];
    expect(computeFootprints(walls).caps).toHaveLength(1);
  });
});

describe('openings', () => {
  const w = wall([0, 0], [5, 0]);
  const door: Opening = { type: 'opening', wall: 'w', kind: 'door', offset: 2.5, width: 0.9, height: 2.1, sill: 0, frame: { mat: 'wood-oak' } };

  it('cuts a real hole: pieces leave the opening volume empty', () => {
    const { footprints } = computeFootprints([['w', w]]);
    const pieces = wallPieces(w, footprints.get('w')!, [door]);
    // left solid, above-door lintel, right solid (no piece below a door)
    expect(pieces).toHaveLength(3);
    const inside = pieces.filter((p) => p.t0 < 2.5 && p.t1 > 2.5);
    expect(inside).toHaveLength(1);
    expect(inside[0].y0).toBeCloseTo(2.1);
  });

  it('windows produce a sill piece and a lintel piece', () => {
    const win: Opening = { ...door, kind: 'window', sill: 0.9, height: 1.2 };
    const { footprints } = computeFootprints([['w', w]]);
    const pieces = wallPieces(w, footprints.get('w')!, [win]);
    expect(pieces).toHaveLength(4);
  });

  it('refuses overlapping openings and clamps to the wall', () => {
    expect(fitOpening(w, { ...door, offset: 2.9 }, [door])).toBeNull();
    const clamped = fitOpening(w, { ...door, offset: 0 }, []);
    expect(clamped!.offset).toBeGreaterThan(0.45);
  });
});

describe('snapping', () => {
  const walls: [string, Wall][] = [['w', wall([0, 0], [4, 0])]];
  it('snaps to existing wall endpoints first', () => {
    expect(snapPoint([3.93, 0.05], walls, { grid: 0.25, radius: 0.2 }).p).toEqual([4, 0]);
  });
  it('falls back to the grid', () => {
    expect(snapPoint([1.13, 2.62], walls, { grid: 0.25, radius: 0.2 }).p).toEqual([1.25, 2.5]);
  });
  it('locks to 15° angles from the anchor', () => {
    const r = snapPoint([3, 0.08], [], { grid: 0.1, radius: 0.2, anchor: [0, 0], angleStepDeg: 15 });
    expect(r.kind).toBe('angle');
    expect(r.p[1]).toBeCloseTo(0, 6);
  });
});

describe('areas', () => {
  it('computes polygon area', () => {
    expect(polygonArea(rectCorners([1, 1], [4, 3]))).toBeCloseTo(6);
  });
});

describe('main building', () => {
  const w = (a: Vec2, b: Vec2): Wall => ({ type: 'wall', level: 'L', a, b, thickness: 0.2, height: 2.7, left: { mat: 'paint' }, right: { mat: 'paint' } }) as Wall;
  it('keeps the house with its T-junction partitions and drops a detached shed', () => {
    const house = [w([0, 0], [10, 0]), w([10, 0], [10, 8]), w([10, 8], [0, 8]), w([0, 8], [0, 0]), w([4, 0], [4, 8])];
    const partition = w([4, 4], [10, 4]); // ends on the middle of another wall
    const shed = [w([14, 0], [17, 0]), w([17, 0], [17, 2]), w([17, 2], [14, 2]), w([14, 2], [14, 0])];
    const main = mainBuilding([...shed, ...house, partition]);
    expect(main).toHaveLength(house.length + 1);
    expect(main).toContain(partition);
    expect(main.some((x) => shed.includes(x))).toBe(false);
  });
});
