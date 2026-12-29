import { type Card, letterOf, LIVING, suitOf, worth } from './rules';

/** The pack, drawn on one picture: forty faces, then the back. Units are millimetres of a real card, 63 by 88. */
export const ATLAS = { cols: 7, rows: 6, w: 292, h: 341 };
export const BACK = 40;
const [W, H] = [63, 88];
const TAU = Math.PI * 2;
const INK = { red: '#c01f30', black: '#1f2430', ivory: '#fdf9ef', gold: '#d8a13a', blue: '#1d5aa9', skin: '#e9b78f', shade: '#c98f68' };
type Pen = CanvasRenderingContext2D;

/** Where a picture lies: left, top, right, bottom, from 0 to 1. */
export function cellOf(i: number): [number, number, number, number] {
  const x = i % ATLAS.cols;
  const y = Math.floor(i / ATLAS.cols);
  // A hair inside, so that neighbours never shine through from afar.
  const e = 0.006;
  return [(x + e) / ATLAS.cols, (y + e) / ATLAS.rows, (x + 1 - e) / ATLAS.cols, (y + 1 - e) / ATLAS.rows];
}

const shape = (g: Pen, x: number, y: number, s: number, turn: boolean, draw: () => void) => {
  g.save();
  g.translate(x, y);
  g.scale(turn ? -s : s, turn ? -s : s);
  g.beginPath();
  draw();
  g.fill();
  g.restore();
};
/** One mark of a suit, `s` high, around (x, y). */
export function pip(g: Pen, suit: number, x: number, y: number, s: number, turn = false) {
  shape(g, x, y, s, turn, () => {
    if (suit === 0) {
      g.moveTo(0, -0.54);
      g.quadraticCurveTo(0.13, -0.24, 0.39, 0);
      g.quadraticCurveTo(0.13, 0.24, 0, 0.54);
      g.quadraticCurveTo(-0.13, 0.24, -0.39, 0);
      g.quadraticCurveTo(-0.13, -0.24, 0, -0.54);
    } else if (suit === 1) {
      g.moveTo(0, 0.52);
      g.bezierCurveTo(-0.12, 0.27, -0.5, 0.1, -0.5, -0.2);
      g.bezierCurveTo(-0.5, -0.58, -0.08, -0.56, 0, -0.24);
      g.bezierCurveTo(0.08, -0.56, 0.5, -0.58, 0.5, -0.2);
      g.bezierCurveTo(0.5, 0.1, 0.12, 0.27, 0, 0.52);
    } else {
      if (suit === 2) {
        g.moveTo(0, -0.54);
        g.bezierCurveTo(0.12, -0.3, 0.48, -0.12, 0.48, 0.13);
        g.bezierCurveTo(0.48, 0.41, 0.14, 0.42, 0.05, 0.2);
      } else {
        for (const [cx, cy] of [
          [0, -0.27],
          [-0.255, 0.09],
          [0.255, 0.09],
        ]) {
          g.moveTo(cx + 0.24, cy);
          g.arc(cx, cy, 0.24, 0, TAU);
        }
        g.moveTo(0.05, -0.1);
        g.lineTo(0.05, 0.2);
      }
      g.quadraticCurveTo(0.06, 0.42, 0.2, 0.52);
      g.lineTo(-0.2, 0.52);
      g.quadraticCurveTo(-0.06, 0.42, -0.05, 0.2);
      if (suit === 2) {
        g.bezierCurveTo(-0.14, 0.42, -0.48, 0.41, -0.48, 0.13);
        g.bezierCurveTo(-0.48, -0.12, -0.12, -0.3, 0, -0.54);
      } else g.lineTo(-0.05, -0.1);
    }
  });
}
const inkOf = (suit: number) => (suit < 2 ? INK.red : INK.black);

const PLACES: [number, number][][] = [
  [[31.5, 44]],
  [
    [31.5, 18.5],
    [31.5, 69.5],
  ],
  [
    [31.5, 18.5],
    [31.5, 44],
    [31.5, 69.5],
  ],
  [
    [21, 18.5],
    [42, 18.5],
    [21, 69.5],
    [42, 69.5],
  ],
  [
    [21, 18.5],
    [42, 18.5],
    [31.5, 44],
    [21, 69.5],
    [42, 69.5],
  ],
  [
    [21, 18.5],
    [42, 18.5],
    [21, 44],
    [42, 44],
    [21, 69.5],
    [42, 69.5],
  ],
  [
    [21, 18.5],
    [42, 18.5],
    [31.5, 31.25],
    [21, 44],
    [42, 44],
    [21, 69.5],
    [42, 69.5],
  ],
];

/** Eight points, as on the tiles of Tunis. */
function star(g: Pen, x: number, y: number, r: number, inner = 0.62) {
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + TAU / 16;
    const q = i % 2 ? r : r * inner;
    g[i ? 'lineTo' : 'moveTo'](x + Math.sin(a) * q, y + Math.cos(a) * q);
  }
  g.closePath();
}
const path = (g: Pen, d: string, fill: string | null, stroke?: string, width = 0.5) => {
  const p = new Path2D(d);
  if (fill) {
    g.fillStyle = fill;
    g.fill(p);
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.stroke(p);
  }
};
const dot = (g: Pen, x: number, y: number, r: number, fill: string) => {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
};
/** A handful of jasmine buds. */
function jasmine(g: Pen, x: number, y: number, s: number) {
  path(g, `M ${x} ${y + 6 * s} L ${x} ${y}`, null, '#4d7f45', 1.1 * s);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4;
    const q = Math.sqrt(i / 12) * 2.9 * s;
    dot(g, x + Math.cos(a) * q, y + Math.sin(a) * q * 0.85, 1.05 * s, '#c9d2b0');
    dot(g, x + Math.cos(a) * q - 0.15 * s, y + Math.sin(a) * q * 0.85 - 0.2 * s, 0.82 * s, '#fffdf4');
  }
}

const ROBES = [
  { robe: '#b3222d', dark: '#7f141f', trim: '#e9b94e', cloth: '#f6ead0' },
  { robe: '#c4476f', dark: '#8d2a4c', trim: '#f0c661', cloth: '#fdf1e4' },
  { robe: '#22457f', dark: '#142b55', trim: '#d9b25a', cloth: '#e9eef6' },
  { robe: '#1f6d59', dark: '#124637', trim: '#e2b44f', cloth: '#eef3e4' },
];

function face(g: Pen, kind: 8 | 9 | 10) {
  // Neck, face, a little shade on one side.
  path(g, 'M -2.4 -15 L 2.4 -15 L 3 -10 Q 0 -7.6 -3 -10 Z', INK.shade);
  path(g, 'M -5.5 -21.5 C -5.7 -16.5 -3 -12.6 0 -12.6 C 3 -12.6 5.7 -16.5 5.5 -21.5 C 5.4 -27.5 -5.4 -27.5 -5.5 -21.5 Z', INK.skin);
  path(g, 'M 2.4 -26 C 5.6 -24.6 5.7 -21 5.45 -19.4 C 5 -15.4 2.9 -12.6 0 -12.6 C 2.6 -15.4 3.4 -20 2.4 -26 Z', 'rgba(170,100,62,0.28)');
  for (const s of [-1, 1]) {
    path(g, `M ${s * 1.05} -20.2 Q ${s * 2.35} -21.6 ${s * 3.75} -20.4 Q ${s * 2.4} -19.3 ${s * 1.05} -20.2 Z`, '#fffaf0');
    dot(g, s * 2.4, -20.35, 0.72, '#33190f');
    dot(g, s * 2.4 - 0.22, -20.6, 0.2, '#ffffff');
    path(g, `M ${s * 0.95} -20.3 Q ${s * 2.35} -21.95 ${s * 4} -20.55`, null, '#2a1510', kind === 8 ? 0.55 : 0.36);
    path(g, `M ${s * 1.1} -22.5 Q ${s * 2.6} -23.6 ${s * 4.1} -22.4`, null, '#3a2016', kind === 8 ? 0.45 : 0.75);
  }
  path(g, 'M 0.1 -20 Q 0.9 -17.8 0.2 -17.3 Q -0.3 -17.1 -0.7 -17.4', null, '#b77a55', 0.4);
  if (kind !== 10) {
    path(g, 'M -1.7 -15.5 Q -0.6 -16.2 0 -15.8 Q 0.6 -16.2 1.7 -15.5 Q 0 -14.2 -1.7 -15.5 Z', kind === 8 ? '#b3202c' : '#b9654f');
    path(g, 'M -1.8 -15.5 Q 0 -15 1.8 -15.5', null, '#7c2a22', 0.25);
  }
  if (kind === 8) for (const s of [-1, 1]) dot(g, s * 3.6, -17.4, 1.05, 'rgba(222,96,86,0.28)');
}

function lady(g: Pen, c: (typeof ROBES)[number]) {
  // Hair and the veil behind.
  path(g, 'M -8.2 -21 C -9.4 -31 9.4 -31 8.2 -21 C 8.6 -14 11.5 -9 14.5 0 L -14.5 0 C -11.5 -9 -8.6 -14 -8.2 -21 Z', c.cloth, 'rgba(90,70,60,0.35)', 0.35);
  path(g, 'M -6.6 -20 C -7.6 -29 7.6 -29 6.6 -20 C 6.6 -15 7.6 -11 8.4 -7 L -8.4 -7 C -7.6 -11 -6.6 -15 -6.6 -20 Z', '#2b1812');
  face(g, 8);
  path(g, 'M -5.6 -21 C -5.2 -25.4 -2 -25.6 0 -23.9 C 2 -25.6 5.2 -25.4 5.6 -21 C 6.2 -28.4 -6.2 -28.4 -5.6 -21 Z', '#2b1812');
  // Robe with its golden breastplate.
  path(g, 'M -16.5 0 C -15.5 -6 -10.5 -8.6 -4.6 -9.6 Q 0 -5.2 4.6 -9.6 C 10.5 -8.6 15.5 -6 16.5 0 Z', c.robe, c.dark, 0.4);
  path(g, 'M -5.6 -9.4 Q 0 -4 5.6 -9.4 L 6.8 -7.6 Q 0 -0.8 -6.8 -7.6 Z', c.trim);
  for (let i = -3; i <= 3; i++) dot(g, i * 1.75, -4.6 + Math.abs(i) * -0.92, 0.5, c.dark);
  for (const s of [-1, 1]) path(g, `M ${s * 9} -7.6 Q ${s * 11.5} -4 ${s * 11} 0`, null, c.trim, 0.8);
  // A band of coins on her forehead, big earrings.
  path(g, 'M -6 -23.4 Q 0 -26.6 6 -23.4', null, c.trim, 1.1);
  for (let i = -3; i <= 3; i++) dot(g, i * 1.75, -24 + Math.abs(i) * 0.3 + 0.55 - (3 - Math.abs(i)) * 0.18, 0.72, '#f3cf74');
  dot(g, 0, -26, 1.15, c.trim);
  dot(g, 0, -26, 0.6, c.robe);
  for (const s of [-1, 1]) {
    g.strokeStyle = c.trim;
    g.lineWidth = 0.7;
    g.beginPath();
    g.arc(s * 6.3, -15.8, 1.6, 0, TAU);
    g.stroke();
  }
  jasmine(g, 11.4, -9.4, 1.05);
  path(g, 'M 8.2 -1 C 8.4 -4 10 -5.2 12.2 -4.8 C 13.6 -4.4 13.6 -2.4 12.6 -1.4 L 11.4 0 L 8 0 Z', INK.skin, INK.shade, 0.3);
}

function lad(g: Pen, c: (typeof ROBES)[number]) {
  path(g, 'M -6 -19 C -6.6 -25 6.6 -25 6 -19 L 5.4 -23 L -5.4 -23 Z', '#241510');
  face(g, 9);
  path(g, 'M -5.9 -19.4 L -5.5 -24 L -4.4 -24 L -4.9 -20.6 Z M 5.9 -19.4 L 5.5 -24 L 4.4 -24 L 4.9 -20.6 Z', '#241510');
  // The chechia: soft red felt with a tassel.
  path(g, 'M -6.3 -23.2 C -6.7 -27.6 -5.8 -31.4 0 -31.6 C 5.8 -31.4 6.7 -27.6 6.3 -23.2 Q 0 -25.6 -6.3 -23.2 Z', '#bd1f2b', '#7d101a', 0.4);
  path(g, 'M -6.3 -23.2 Q 0 -25.6 6.3 -23.2 L 6.35 -24.6 Q 0 -27 -6.35 -24.6 Z', '#96141f');
  path(g, 'M 0.4 -31.4 C -3.6 -31.8 -6.9 -30 -7.2 -26', null, '#1a2340', 0.8);
  path(g, 'M -8.1 -26.2 L -6.3 -26.2 L -5.9 -21.4 L -8.5 -21.4 Z', '#1a2340');
  // A bud of jasmine behind the ear, as men wear it on summer evenings.
  jasmine(g, 6.9, -21.6, 0.5);
  // White shirt, embroidered waistcoat.
  path(g, 'M -16.5 0 C -15.5 -6 -10.5 -8.8 -4 -10 L 0 -5 L 4 -10 C 10.5 -8.8 15.5 -6 16.5 0 Z', '#f8f4ea', 'rgba(80,70,60,0.4)', 0.35);
  path(g, 'M -11.5 -7.6 L -3.8 -9.6 L -1.1 0 L -11 0 Z M 11.5 -7.6 L 3.8 -9.6 L 1.1 0 L 11 0 Z', c.robe, c.dark, 0.35);
  for (const s of [-1, 1]) {
    path(g, `M ${s * 3.9} -9.4 L ${s * 1.3} 0`, null, c.trim, 0.9);
    path(g, `M ${s * 10.6} -7.4 Q ${s * 8.6} -3.4 ${s * 9.8} 0`, null, c.trim, 0.55);
    for (let i = 0; i < 3; i++) dot(g, s * (4.6 - i * 0.75), -6.2 + i * 2.5, 0.55, c.trim);
  }
}

function lord(g: Pen, c: (typeof ROBES)[number]) {
  face(g, 10);
  // Beard and moustache.
  path(g, 'M -5.6 -20 C -6 -13 -4.4 -7.6 0 -6.6 C 4.4 -7.6 6 -13 5.6 -20 C 5 -16.4 3 -16.6 0 -16.7 C -3 -16.6 -5 -16.4 -5.6 -20 Z', '#4a3c38', '#2f2523', 0.3);
  path(g, 'M 0 -16.6 C -1.4 -17.6 -3.6 -17 -4.3 -15.4 C -2.6 -15.7 -1 -15.4 0 -15.5 C 1 -15.4 2.6 -15.7 4.3 -15.4 C 3.6 -17 1.4 -17.6 0 -16.6 Z', '#2f2523');
  path(g, 'M -1.5 -14.7 Q 0 -14 1.5 -14.7 Q 0 -13.4 -1.5 -14.7 Z', '#a5493f');
  for (const x of [-2.6, -1, 1, 2.6]) path(g, `M ${x} -13 Q ${x * 0.8} -10.4 ${x * 0.55} -8.4`, null, '#6d5b55', 0.3);
  // A turban wound around a red cap, a jewel with its plume.
  path(g, 'M -3.4 -29.4 Q 0 -33.4 3.4 -29.4 Z', '#b3202c');
  path(g, 'M -7.4 -22.6 C -9.4 -27.4 -5.4 -31 0 -30.8 C 5.4 -31 9.4 -27.4 7.4 -22.6 C 4 -25.2 -4 -25.2 -7.4 -22.6 Z', c.cloth, 'rgba(80,70,70,0.45)', 0.35);
  for (const d of ['M -7.6 -24.4 C -4 -29 2 -30.4 6 -29', 'M -7.9 -26.4 C -5 -29.8 -1 -31 2.6 -30.5', 'M 7.6 -24.2 C 4 -27.4 -1 -28.4 -5.4 -27', 'M 7.9 -26.4 C 5 -28.8 1 -29.6 -2.6 -29.2'])
    path(g, d, null, 'rgba(110,100,110,0.5)', 0.35);
  path(g, 'M 0 -28 C -1.6 -31.6 0.4 -34.6 2.4 -34.8 C 1.8 -32.8 1.8 -30.6 0.6 -28 Z', '#ffffff', c.dark, 0.3);
  dot(g, 0, -26.6, 1.7, c.trim);
  dot(g, 0, -26.6, 1.0, c.robe);
  // Brocade.
  path(g, 'M -17.5 0 C -16.5 -7 -11 -9.4 -5 -10.4 Q 0 -4 5 -10.4 C 11 -9.4 16.5 -7 17.5 0 Z', c.robe, c.dark, 0.4);
  path(g, 'M -5.4 -10.3 Q -2.4 -5.4 0 -4.6 Q 2.4 -5.4 5.4 -10.3 L 8.2 -9.6 Q 4.4 -2.4 2.2 0 L -2.2 0 Q -4.4 -2.4 -8.2 -9.6 Z', c.trim, c.dark, 0.3);
  for (const s of [-1, 1]) {
    g.fillStyle = c.trim;
    for (const [x, y, r] of [
      [11.6, -4.6, 1.5],
      [14.4, -1.6, 1.1],
      [9, -1.7, 1.1],
    ]) {
      star(g, s * x, y, r);
      g.fill();
    }
  }
}

function court(g: Pen, card: Card) {
  const suit = suitOf(card);
  const c = ROBES[suit];
  const kind = worth(card) as 8 | 9 | 10;
  const [x0, y0, x1, y1] = [16.6, 8.5, 46.4, 79.5];
  g.fillStyle = '#f4ead3';
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  // Faint tiles behind the figure.
  g.save();
  g.beginPath();
  g.rect(x0, y0, x1 - x0, y1 - y0);
  g.clip();
  g.strokeStyle = 'rgba(29,90,169,0.17)';
  g.lineWidth = 0.35;
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 9; j++) {
      star(g, x0 + 1.5 + i * 8.6, y0 + 1.4 + j * 8.6, 4.4);
      g.stroke();
    }
  for (const turn of [false, true]) {
    g.save();
    g.translate(31.5, 44);
    if (turn) g.rotate(Math.PI);
    g.beginPath();
    g.rect(-15, -36, 30, 36);
    g.clip();
    g.scale(0.9, 0.98);
    if (kind === 8) lady(g, c);
    else if (kind === 9) lad(g, c);
    else lord(g, c);
    g.restore();
  }
  // The sash that hides where the two halves meet.
  g.fillStyle = c.dark;
  g.fillRect(x0, 42.3, x1 - x0, 3.4);
  g.fillStyle = c.trim;
  g.fillRect(x0, 42.3, x1 - x0, 0.5);
  g.fillRect(x0, 45.2, x1 - x0, 0.5);
  for (let i = 0; i < 7; i++) {
    star(g, x0 + 2.9 + i * 4, 44, 1.1);
    g.fill();
  }
  g.restore();
  g.strokeStyle = INK.blue;
  g.lineWidth = 0.7;
  g.strokeRect(x0, y0, x1 - x0, y1 - y0);
  g.strokeStyle = INK.gold;
  g.lineWidth = 0.4;
  g.strokeRect(x0 - 0.9, y0 - 0.9, x1 - x0 + 1.8, y1 - y0 + 1.8);
}

function front(g: Pen, card: Card) {
  const paper = g.createLinearGradient(0, 0, W, H);
  paper.addColorStop(0, '#fffdf6');
  paper.addColorStop(1, '#f6efdf');
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  const suit = suitOf(card);
  const w = worth(card);
  const ink = inkOf(suit);
  if (w > 7) court(g, card);
  else if (w === 1) {
    g.strokeStyle = suit < 2 ? 'rgba(192,31,48,0.35)' : 'rgba(31,36,48,0.35)';
    g.lineWidth = 0.6;
    star(g, 31.5, 44, 21, 0.8);
    g.stroke();
    star(g, 31.5, 44, 18.6, 0.8);
    g.stroke();
    g.fillStyle = ink;
    pip(g, suit, 31.5, 44, 24);
  } else {
    if (card === LIVING) {
      // The one everybody wants.
      const glow = g.createRadialGradient(31.5, 44, 4, 31.5, 44, 40);
      glow.addColorStop(0, 'rgba(240,190,70,0.42)');
      glow.addColorStop(1, 'rgba(240,190,70,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, W, H);
    }
    for (const [x, y] of PLACES[w - 1]) {
      if (card === LIVING) {
        g.fillStyle = INK.gold;
        pip(g, suit, x, y, 16.4, y > 44);
      }
      g.fillStyle = ink;
      pip(g, suit, x, y, 13, y > 44);
    }
  }
  for (const turn of [false, true]) {
    g.save();
    if (turn) {
      g.translate(W, H);
      g.rotate(Math.PI);
    }
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = 'bold 17.5px Georgia, "Times New Roman", serif';
    g.fillText(letterOf(card), 8.5, 16.6, 14);
    pip(g, suit, 8.5, 25, 10.6);
    if (w > 7) {
      // The queen comes before the jack here: her worth is written down.
      g.font = 'bold 7.6px Georgia, "Times New Roman", serif';
      g.fillStyle = INK.blue;
      g.fillText(String(w), 8.5, 40);
      g.strokeStyle = INK.blue;
      g.lineWidth = 0.55;
      g.beginPath();
      g.arc(8.5, 37.4, 5.1, 0, TAU);
      g.stroke();
    }
    g.restore();
  }
}

function back(g: Pen) {
  g.fillStyle = INK.ivory;
  g.fillRect(0, 0, W, H);
  g.fillStyle = INK.blue;
  g.fillRect(3.6, 3.6, W - 7.2, H - 7.2);
  g.save();
  g.beginPath();
  g.rect(5, 5, W - 10, H - 10);
  g.clip();
  const s = 10.6;
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 9; j++) {
      const [x, y] = [5 + i * s, 1.6 + j * s];
      g.strokeStyle = '#dfe9f7';
      g.lineWidth = 0.55;
      star(g, x, y, 5.1, 0.76);
      g.stroke();
      g.fillStyle = (i + j) % 2 ? '#e9b94e' : '#ffffff';
      star(g, x, y, 1.5, 0.6);
      g.fill();
      g.fillStyle = '#5d95d8';
      star(g, x + s / 2, y + s / 2, 2.1, 0.55);
      g.fill();
    }
  g.restore();
  // The blue door of Sidi Bou Saïd, with a heart for a keyhole.
  g.fillStyle = INK.ivory;
  g.beginPath();
  g.ellipse(31.5, 44, 17.4, 23.6, 0, 0, TAU);
  g.fill();
  g.strokeStyle = INK.gold;
  g.lineWidth = 0.9;
  g.beginPath();
  g.ellipse(31.5, 44, 15.7, 21.9, 0, 0, TAU);
  g.stroke();
  path(g, 'M 22 59 L 22 41.5 C 18.6 32 26 27.4 31.5 27.4 C 37 27.4 44.4 32 41 41.5 L 41 59 Z', '#ecd9ae', '#b98a3c', 0.5);
  path(g, 'M 24.4 59 L 24.4 41 C 21.6 33.4 27 30 31.5 30 C 36 30 41.4 33.4 38.6 41 L 38.6 59 Z', INK.blue, '#123c73', 0.5);
  path(g, 'M 31.5 30 L 31.5 59', null, '#123c73', 0.6);
  for (const x of [26, 28.8, 34.2, 37]) for (const y of [44, 48.5, 53, 57]) dot(g, x, y, 0.55, '#0c2748');
  for (const [x, y] of [
    [27, 36.5],
    [36, 36.5],
    [28.6, 33.6],
    [34.4, 33.6],
  ])
    dot(g, x, y, 0.55, '#0c2748');
  g.fillStyle = '#f4c65f';
  pip(g, 1, 31.5, 41, 5);
  g.strokeStyle = '#bcd2ee';
  g.lineWidth = 0.5;
  g.strokeRect(4.8, 4.8, W - 9.6, H - 9.6);
}

/** The whole pack; `scale` 1 is 2044 by 2046 dots. */
export function drawPack(scale = 1): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const [cw, ch] = [Math.round(ATLAS.w * scale), Math.round(ATLAS.h * scale)];
  canvas.width = cw * ATLAS.cols;
  canvas.height = ch * ATLAS.rows;
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (let i = 0; i < ATLAS.cols * ATLAS.rows; i++) {
    g.save();
    g.translate((i % ATLAS.cols) * cw, Math.floor(i / ATLAS.cols) * ch);
    g.beginPath();
    g.rect(0, 0, cw, ch);
    g.clip();
    g.scale(cw / W, ch / H);
    if (i < BACK) front(g, i);
    else if (i === BACK) back(g);
    else {
      g.fillStyle = '#efe6d2';
      g.fillRect(0, 0, W, H);
    }
    g.restore();
  }
  return canvas;
}
