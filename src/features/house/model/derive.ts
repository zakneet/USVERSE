/**
 * Derived, read-only views of the document shared by the 3D scene, the 2D
 * plan and the editor (levels with their walls, openings, rooms, items...).
 * Expensive parts (mitres, room detection) are cached per level as long as
 * the wall objects are the same references.
 */
import { computeFootprints, detectRooms, polygonArea, pointInPolygon, type DetectedRoom, type JointCap, type WallFootprint } from './geometry';
import type { Area, HouseDoc, Item, Level, Meta, Opening, Roof, RoomTag, Stair, Vec2, Wall } from './types';

export type RoomInfo = DetectedRoom & { tagId: string | null; tag: RoomTag | null };

export type LevelInfo = {
  id: string;
  level: Level;
  walls: [string, Wall][];
  openings: Map<string, [string, Opening][]>;
  footprints: Map<string, WallFootprint>;
  caps: JointCap[];
  rooms: RoomInfo[];
  items: [string, Item][];
  areas: [string, Area][];
  stairs: [string, Stair][];
  roofs: [string, Roof][];
  tags: [string, RoomTag][];
};

export const DEFAULT_META: Meta = { type: 'meta', lighting: 'golden', plot: [30, 24], northDeg: 0 };

export function metaOf(doc: HouseDoc): [string | null, Meta] {
  for (const [id, e] of Object.entries(doc)) if (e.type === 'meta') return [id, e];
  return [null, DEFAULT_META];
}

const geoCache = new Map<string, { refs: Wall[]; footprints: Map<string, WallFootprint>; caps: JointCap[]; rooms: DetectedRoom[] }>();

function wallGeometryCached(levelId: string, walls: [string, Wall][]) {
  const refs = walls.map(([, w]) => w);
  const hit = geoCache.get(levelId);
  if (hit && hit.refs.length === refs.length && hit.refs.every((r, i) => r === refs[i])) return hit;
  const { footprints, caps } = computeFootprints(walls);
  const rooms = detectRooms(refs);
  const entry = { refs, footprints, caps, rooms };
  geoCache.set(levelId, entry);
  return entry;
}

export function deriveLevels(doc: HouseDoc): LevelInfo[] {
  const levels = new Map<string, LevelInfo>();
  for (const [id, e] of Object.entries(doc)) {
    if (e.type === 'level') {
      levels.set(id, { id, level: e, walls: [], openings: new Map(), footprints: new Map(), caps: [], rooms: [], items: [], areas: [], stairs: [], roofs: [], tags: [] });
    }
  }
  const wallLevel = new Map<string, string>();
  for (const [id, e] of Object.entries(doc)) {
    switch (e.type) {
      case 'wall':
        levels.get(e.level)?.walls.push([id, e]);
        wallLevel.set(id, e.level);
        break;
      case 'item':
        levels.get(e.level)?.items.push([id, e]);
        break;
      case 'area':
        levels.get(e.level)?.areas.push([id, e]);
        break;
      case 'stair':
        levels.get(e.level)?.stairs.push([id, e]);
        break;
      case 'roof':
        levels.get(e.level)?.roofs.push([id, e]);
        break;
      case 'room':
        levels.get(e.level)?.tags.push([id, e]);
        break;
    }
  }
  for (const [id, e] of Object.entries(doc)) {
    if (e.type !== 'opening') continue;
    const lv = wallLevel.get(e.wall);
    if (!lv) continue;
    const info = levels.get(lv)!;
    const list = info.openings.get(e.wall) ?? [];
    list.push([id, e]);
    info.openings.set(e.wall, list);
  }
  for (const info of levels.values()) {
    info.walls.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const g = wallGeometryCached(info.id, info.walls);
    info.footprints = g.footprints;
    info.caps = g.caps;
    info.rooms = g.rooms.map((r) => {
      const t = info.tags.find(([, tag]) => pointInPolygon(tag.at, r.poly));
      return { ...r, tagId: t?.[0] ?? null, tag: t?.[1] ?? null };
    });
    // Smaller rooms first so nested rooms win hit tests.
    info.rooms.sort((a, b) => polygonArea(a.poly) - polygonArea(b.poly));
  }
  return [...levels.values()].sort((a, b) => a.level.index - b.level.index);
}

/** Level directly above, if any. */
export function levelAbove(levels: readonly LevelInfo[], id: string) {
  const i = levels.findIndex((l) => l.id === id);
  return i >= 0 ? (levels[i + 1] ?? null) : null;
}

export function roomAt(info: LevelInfo, p: Vec2): RoomInfo | null {
  for (const r of info.rooms) if (pointInPolygon(p, r.poly)) return r;
  return null;
}

/** Highest wall top on a level (relative to its floor). */
export function wallTop(info: LevelInfo) {
  let h = 0;
  for (const [, w] of info.walls) h = Math.max(h, w.height);
  return h || info.level.height;
}
