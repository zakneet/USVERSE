import type { Packet } from '../net/flow';

/** The paint box; the last one is the paper itself, for the eraser. */
export const INKS = ['#2B1A22', '#8C8A94', '#8A5A3B', '#F2C6A0', '#E23B3B', '#F2913A', '#FFD13B', '#3E9C5A', '#5BB6FF', '#2F5FD9', '#7B4FD9', '#F27BA5'] as const;
export const SHEET = '#FBF6EC';
export const ERASER = INKS.length;
export const SIZES = [8, 18, 44] as const;
export const WIDE = 1320;
export const HIGH = 1000;
/** Points are whole thousandths of the sheet, both ways. */
const FULL = 1000;
const MOST = 1400;
/** How far the other half shows across the fold. */
export const FOLD = 34;

export type Stroke = { id: string; mine: boolean; c: number; w: number; p: number[]; off: boolean; drawn: number };
const colorOf = (c: number) => (c === ERASER ? SHEET : (INKS[c] ?? INKS[0]));

/** What we paint: strokes, and the picture made of them. The same on both phones. */
export class Paper {
  readonly canvas = document.createElement('canvas');
  strokes: Stroke[] = [];
  /** Counts up whenever the picture changes. */
  version = 0;
  /** Only my half of the sheet is mine; of the other one I see the edge. 0 above, 1 below. */
  half: 0 | 1 | null = null;
  private readonly g: CanvasRenderingContext2D;
  private readonly byId = new Map<string, Stroke>();

  constructor() {
    this.canvas.width = WIDE;
    this.canvas.height = HIGH;
    this.g = this.canvas.getContext('2d')!;
    this.redraw();
  }

  begin(id: string, mine: boolean, c: number, w: number): Stroke | null {
    if (this.strokes.length >= MOST || this.byId.has(id)) return null;
    const s: Stroke = { id, mine, c, w, p: [], off: false, drawn: 0 };
    this.strokes.push(s);
    this.byId.set(id, s);
    return s;
  }
  get(id: string) {
    return this.byId.get(id) ?? null;
  }
  extend(s: Stroke, pts: readonly number[]) {
    s.p.push(...pts);
    if (s.off) return;
    this.trace(s, s.drawn);
    s.drawn = s.p.length / 2;
    this.version++;
  }
  hide(ids: readonly string[], off: boolean) {
    for (const id of ids) {
      const s = this.byId.get(id);
      if (s) s.off = off;
    }
    this.redraw();
  }
  wipe() {
    this.strokes = [];
    this.byId.clear();
    this.redraw();
  }
  redraw() {
    this.g.fillStyle = SHEET;
    this.g.fillRect(0, 0, WIDE, HIGH);
    for (const s of this.strokes) {
      if (s.off) continue;
      this.trace(s, 0);
      s.drawn = s.p.length / 2;
    }
    this.version++;
  }

  /** Draws a stroke from its n-th point on, as one soft line. */
  private trace(s: Stroke, from: number) {
    const { g } = this;
    const { p } = s;
    const n = p.length / 2;
    if (!n) return;
    const [kx, ky] = [WIDE / FULL, HIGH / FULL];
    const x = (i: number) => p[i * 2] * kx;
    const y = (i: number) => p[i * 2 + 1] * ky;
    g.save();
    if (this.half !== null) {
      const fold = HIGH / 2;
      const edge = FOLD * ky;
      g.beginPath();
      if (!s.mine) g.rect(0, fold - edge, WIDE, edge * 2);
      else if (this.half === 0) g.rect(0, 0, WIDE, fold + edge);
      else g.rect(0, fold - edge, WIDE, HIGH);
      g.clip();
    }
    g.strokeStyle = g.fillStyle = colorOf(s.c);
    g.lineWidth = SIZES[s.w] ?? SIZES[1];
    if (s.c === ERASER) g.lineWidth *= 1.6;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    if (n === 1) {
      g.arc(x(0), y(0), g.lineWidth / 2, 0, Math.PI * 2);
      g.fill();
    } else {
      // From the middle of one step to the middle of the next, so that no corner shows.
      const i0 = Math.max(0, from - 2);
      if (i0 === 0) g.moveTo(x(0), y(0));
      else g.moveTo((x(i0) + x(i0 + 1)) / 2, (y(i0) + y(i0 + 1)) / 2);
      for (let i = i0 + 1; i < n - 1; i++) g.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 1)) / 2, (y(i) + y(i + 1)) / 2);
      g.lineTo(x(n - 1), y(n - 1));
      g.stroke();
    }
    g.restore();
  }
}

const whole = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
/** A piece of a line from the other phone; null when it makes no sense. */
export function readInk(p: Packet): { id: string; c: number; w: number; p: number[] } | null {
  if (typeof p.i !== 'string' || p.i.length > 24 || !whole(p.c, ERASER) || !whole(p.w, SIZES.length - 1) || !Array.isArray(p.p) || p.p.length > 2000 || p.p.length % 2) return null;
  const pts = p.p as unknown[];
  return pts.every((n) => whole(n, FULL)) ? { id: p.i, c: p.c, w: p.w, p: pts as number[] } : null;
}
