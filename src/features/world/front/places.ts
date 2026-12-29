import type { Act } from '../island/walk';
import { CAFE, DOCK, EASEL, PIZZERIA, PLAZA, type Placed, STAGE, TOWER } from '../island/map';
import type { Game } from '../hud';

/** Steps ahead of a place, sideways, and up from its ground. */
type Off = readonly [number, number, number];
/**
 * Where the two of us stand in front of a game, and the camera that shows it.
 * `up` is how many pixels of the drawn screen (390 × 844) the picture is pushed up,
 * for the words underneath.
 */
export type PlaceView = {
  on: Placed;
  me: readonly [number, number];
  you: readonly [number, number];
  turn: readonly [number, number];
  cam: Off;
  to: Off;
  fov: number;
  up: number;
  act: Act | null;
  key: number;
};

export const PLACES: Record<Game, PlaceView> = {
  chkobba: { on: CAFE, me: [3.3, 0.66], you: [3.3, -0.1], turn: [0.25, -0.2], cam: [9.6, 0.42, 1.95], to: [0, 0.26, 0.45], fov: 56, up: 0, act: 'wave', key: 1.6 },
  kitchen: { on: PIZZERIA, me: [6.0, 0.35], you: [5.9, -0.62], turn: [0.25, -0.2], cam: [11.6, -0.2, 1.75], to: [0, -0.15, 2.45], fov: 55, up: 128, act: null, key: 1.6 },
  escape: { on: TOWER, me: [4.4, 0.5], you: [4.4, -0.5], turn: [0.25, -0.2], cam: [13.4, 1.0, 1.6], to: [0, -0.05, 4.4], fov: 58, up: 216, act: null, key: 1.6 },
  race: { on: DOCK, me: [-0.2, 0.55], you: [-0.2, -0.45], turn: [Math.PI + 0.25, Math.PI - 0.25], cam: [-8.6, 1.1, 2.0], to: [6, -1.0, 1.4], fov: 56, up: 96, act: 'wave', key: 1.2 },
  duel: { on: STAGE, me: [0.4, 0.75], you: [0.4, -0.75], turn: [-0.5, 0.5], cam: [7.2, 0.4, 1.6], to: [0, 0, 1.6], fov: 56, up: 96, act: null, key: 1.2 },
  draw: { on: EASEL, me: [1.35, 0.95], you: [1.35, -0.95], turn: [-0.35, 0.35], cam: [7.6, 0.5, 1.8], to: [0, 0, 1.2], fov: 54, up: 100, act: null, key: 1.2 },
  stars: { on: { x: -6.2, z: 9.4, yaw: 0.5 }, me: [0, 0.6], you: [0, -0.5], turn: [0.3, -0.25], cam: [6.2, 0.4, 0.8], to: [0, 0, 2.3], fov: 60, up: 150, act: 'cheer' as Act, key: 1.0 },
  hunt: { on: { ...PLAZA, yaw: 0 }, me: [2.6, 0.6], you: [2.6, -0.5], turn: [0.3, -0.25], cam: [8.4, 0.9, 1.7], to: [0, 0, 1.6], fov: 56, up: 84, act: null, key: 1.2 },
};
