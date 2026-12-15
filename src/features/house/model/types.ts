/**
 * Our Dream House — project schema (v1).
 *
 * All lengths are metres. Plan coordinates are [x, z] (z grows "down" on the
 * 2D plan, i.e. towards the viewer in 3D). y is height.
 * The project document is a flat map of entities keyed by id so that every
 * edit is a small, independently mergeable operation.
 */

export const HOUSE_SCHEMA_VERSION = 1;

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

/** A surface finish: material id from the library + optional tint override. */
export type Finish = { mat: string; tint?: string | null };

export type Level = {
  type: 'level';
  name: string;
  index: number; // 0 = ground floor
  elevation: number; // floor top, metres above ground
  height: number; // floor-to-ceiling
  slab: number; // slab thickness under this level
};

export type Wall = {
  type: 'wall';
  level: string;
  a: Vec2;
  b: Vec2;
  thickness: number;
  height: number;
  /** Finish on the left side when walking from a to b. */
  left: Finish;
  /** Finish on the right side when walking from a to b. */
  right: Finish;
};

export type OpeningKind =
  | 'door'
  | 'double-door'
  | 'sliding-door'
  | 'french-door'
  | 'window'
  | 'full-window'
  | 'bay-window'
  | 'arch';

export type Opening = {
  type: 'opening';
  wall: string;
  kind: OpeningKind;
  /** Distance from wall.a to the opening centre, along the wall axis. */
  offset: number;
  width: number;
  height: number;
  sill: number;
  frame: Finish;
  /** Door swing side / hinge flip. */
  flip?: boolean;
};

export type Item = {
  type: 'item';
  level: string;
  cat: string; // catalog id
  pos: Vec3; // y relative to the level floor
  rot: number; // radians around Y
  /** Size override [w, h, d]; defaults to catalog size. */
  size?: Vec3 | null;
  /** Material per slot (fabric, wood, metal, ...). */
  mats?: Record<string, Finish> | null;
  locked?: boolean | null;
  group?: string | null;
  name?: string | null;
};

export type RoomTag = {
  type: 'room';
  level: string;
  /** A point inside the room polygon; binds the tag to the detected room. */
  at: Vec2;
  name: string;
  kind?: RoomKind | null;
  floor: Finish;
  ceiling?: boolean | null;
};

export type RoomKind =
  | 'living'
  | 'kitchen'
  | 'dining'
  | 'bedroom'
  | 'bathroom'
  | 'office'
  | 'hall'
  | 'kids'
  | 'laundry'
  | 'garage'
  | 'other';

export type RoofKind = 'flat' | 'gable' | 'hip' | 'shed';

export type Roof = {
  type: 'roof';
  level: string; // sits on top of this level
  kind: RoofKind;
  pitch: number; // degrees
  overhang: number;
  finish: Finish;
  /** Footprint; when absent the roof covers the bounding box of the level walls. */
  poly?: Vec2[] | null;
};

export type AreaKind = 'terrace' | 'pool' | 'driveway' | 'lawn' | 'path' | 'balcony' | 'deck' | 'garden-bed';

export type Area = {
  type: 'area';
  level: string;
  kind: AreaKind;
  poly: Vec2[];
  finish: Finish;
  /** Pools: water depth. Balconies: slab thickness. */
  depth?: number | null;
};

export type StairKind = 'straight' | 'l-shape' | 'spiral';

export type Stair = {
  type: 'stair';
  level: string; // from this level up to the next
  kind: StairKind;
  pos: Vec2;
  rot: number;
  width: number;
  length: number;
  finish: Finish;
};

export type LightingPreset = 'morning' | 'afternoon' | 'golden' | 'sunset' | 'evening' | 'night';

export type Meta = {
  type: 'meta';
  lighting: LightingPreset;
  plot: Vec2; // plot size [width, depth]
  northDeg?: number | null;
};

export type Bookmark = {
  type: 'bookmark';
  name: string;
  pos: Vec3;
  target: Vec3;
};

export type Entity = Level | Wall | Opening | Item | RoomTag | Roof | Area | Stair | Meta | Bookmark;
export type EntityType = Entity['type'];
export type EntityOf<T extends EntityType> = Extract<Entity, { type: T }>;

export type HouseDoc = Record<string, Entity>;

/** Operations — the only way the document changes. */
export type CreateOp = { k: 'create'; id: string; data: Entity; base: number };
export type UpdateOp = { k: 'update'; id: string; patch: Record<string, unknown>; base: number };
export type DeleteOp = { k: 'delete'; id: string; base: number };
export type HouseOp = CreateOp | UpdateOp | DeleteOp;

export type Batch = {
  id: string; // batch uuid (idempotency key)
  ops: HouseOp[];
  label?: string;
};

export type RemoteBatch = {
  rev: number;
  batchId: string;
  authorId: string | null;
  ops: HouseOp[];
  label?: string | null;
};

export type Conflict = {
  id: string;
  field?: string;
  reason: 'exists' | 'missing' | 'modified';
  by?: string;
  rev?: number;
};

export type SubmitResult =
  | { status: 'ok' | 'duplicate'; rev: number }
  | { status: 'conflict'; rev: number; conflicts: Conflict[] };
