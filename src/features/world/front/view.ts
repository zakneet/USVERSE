import type { NudgeKind } from '@/lib/types';
import type { Game } from '../hud';
import { floorHeight, groundHeight, NUMBERS, POST, seatsFor } from '../island/map';

/** What the world shows behind a screen of the app, while nobody walks in it. */
export type View = { at: 'home' } | { at: 'gift'; kind: NudgeKind } | { at: 'place'; game: Game };

type V3 = readonly [number, number, number];
/**
 * A picture taken by a camera, drawn once for a screen of `w` × `h`: `f` is how
 * many pixels one step sideways at one step away takes, (cx, cy) the point the
 * camera looks at. Everything above `low` must stay in sight.
 */
export type Shot = { at: V3; to: V3; f: number; cx: number; cy: number; w: number; h: number; low: number };

export const HOME: { tall: Shot; wide: Shot } = {
  tall: { at: [1.68, 2.5, -11.7], to: [1.68, 3.05, -20.8], f: 777, cx: 195, cy: 422, w: 390, h: 844, low: 716 },
  wide: { at: [0.9, 2.3, -9.5], to: [0.9, 2.4, -20.6], f: 660, cx: 412, cy: 195, w: 844, h: 390, low: 326 },
};
export const isWide = (w: number, h: number) => w > h * 1.05;

/** How a shot lies on this screen, beside what covers its edges: as large as fits, never stretched. */
export type Margins = { bottom: number; left: number; right: number };
export function fit(shot: Shot, w: number, h: number, { bottom, left, right }: Margins) {
  const room = Math.max(120, w - left - right);
  const s = Math.min(Math.max(120, h - bottom) / shot.low, room / shot.w);
  const x = (v: number) => left + room / 2 + (v - shot.w / 2) * s;
  const y = (v: number) => h - bottom - (shot.low - v) * s;
  return { s, x, y };
}
export type Fit = ReturnType<typeof fit>;

/** The flight from above the clouds down to the swing: where the camera is, and what it looks at. */
const PATH: V3[] = [
  [25, 31, 62],
  [15, 17, 33],
  [7.4, 8.2, 8.5],
  [2.7, 3.7, -6.2],
];
const AIM: V3[] = [
  [0, 0, 4],
  [0, 1.4, -5],
  [0.9, 3, -18],
  [1.6, 3.25, -20.8],
];
export const FLIGHT = 5.4;
export function flight(t: number, end: Shot): { at: V3; to: V3 } {
  const x = Math.min(1, Math.max(0, t));
  const u = x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2;
  const along = (line: readonly V3[]): V3 => {
    const n = line.length - 1;
    const p = Math.min(n - 1e-6, u * n);
    const i = Math.floor(p);
    const k = p - i;
    const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((j) => line[Math.min(n, Math.max(0, j))]);
    const one = (c0: number) => 0.5 * (2 * b[c0] + (c[c0] - a[c0]) * k + (2 * a[c0] - 5 * b[c0] + 4 * c[c0] - d[c0]) * k * k + (3 * b[c0] - a[c0] - 3 * c[c0] + d[c0]) * k ** 3);
    return [one(0), one(1), one(2)];
  };
  return { at: along([...PATH, end.at]), to: along([...AIM, end.to]) };
}

/** Where a point of the island falls on the drawn screen of a shot. */
export function project(shot: Shot, [x, y, z]: V3): { x: number; y: number } {
  const norm = (v: V3): V3 => {
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const ahead = norm([shot.to[0] - shot.at[0], shot.to[1] - shot.at[1], shot.to[2] - shot.at[2]]);
  const right = norm([-ahead[2], 0, ahead[0]]);
  const up: V3 = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]];
  const d: V3 = [x - shot.at[0], y - shot.at[1], z - shot.at[2]];
  const far = dot(d, ahead);
  return { x: shot.cx + (shot.f * dot(d, right)) / far, y: shot.cy - (shot.f * dot(d, up)) / far };
}

/** Where the papers of the first page belong, on the drawn screens. */
const SEAT = seatsFor().find((s) => s.id === 'swingb')!;
const anchors = (shot: Shot, branch: { x: number; y: number }) => ({
  /** The top of the mailbox. */
  box: project(shot, [POST.x, groundHeight(POST.x, POST.z) + 0.92, POST.z]),
  /** The top of my partner's head. */
  you: project(shot, [SEAT.x, groundHeight(SEAT.x, SEAT.z) + 1.42, SEAT.z]),
  /** Just under the numbers. */
  numbers: project(shot, [NUMBERS.x, floorHeight(NUMBERS.x, NUMBERS.z) - 0.08, NUMBERS.z]),
  /** Where the question hangs: its top left corner. */
  branch,
});
export const ANCHORS = { tall: anchors(HOME.tall, { x: 34, y: 172 }), wide: anchors(HOME.wide, { x: 120, y: 84 }) };
