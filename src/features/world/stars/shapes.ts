import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, ExtrudeGeometry, MeshBasicMaterial, Shape } from 'three';
import { dress } from '../engine/dress';
import { floorHeight, type Point } from '../island/map';
import type { StarKind } from './rules';

export const COLORS: Record<StarKind, string> = { star: '#bfe0ff', gold: '#ffc24a', heart: '#ff5f8c', comet: '#8effd8' };

function outline(kind: StarKind): Shape {
  const s = new Shape();
  if (kind === 'heart') {
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const x = (16 * Math.sin(a) ** 3) / 17;
      const y = (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.5) / 17;
      if (i) s.lineTo(x, y);
      else s.moveTo(x, y);
    }
    return s;
  }
  const n = kind === 'comet' ? 4 : 5;
  for (let i = 0; i <= n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? (kind === 'comet' ? 0.3 : 0.46) : 1;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
}
/** A soft little shape that shines by itself. */
export function shine(kind: StarKind) {
  const g = new ExtrudeGeometry(outline(kind), { depth: 0.16, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.13, bevelSegments: 5, curveSegments: 10 });
  g.center();
  g.scale(0.25, 0.25, 0.25);
  g.computeVertexNormals();
  return dress(g, { layer: 'marble', tint: COLORS[kind], rough: 0.4, glow: 0.98, size: 0.5 });
}

const c = new Color();
export const light = (opacity = 1) => new MeshBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide, opacity, fog: false });

/** Light standing over a place, seen from afar, and a ring on the ground: both follow the slope. */
export function beam(at: Point, color: string, r: number, high: number) {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  c.set(color);
  const y0 = floorHeight(at.x, at.z);
  const n = 28;
  const add = (x: number, y: number, z: number, k: number) => {
    pos.push(x - at.x, y - y0, z - at.z);
    col.push(c.r * k, c.g * k, c.b * k);
  };
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    for (const [k, w] of [
      [0.8, 0],
      [0.93, 1.5],
      [1, 0.9],
      [1.12, 0],
    ] as const) {
      const [x, z] = [at.x + sx * r * k, at.z + sz * r * k];
      add(x, floorHeight(x, z) + 0.07, z, w);
    }
    const [x, z] = [at.x + sx * r * 0.42, at.z + sz * r * 0.42];
    add(x, floorHeight(x, z), z, 0.34);
    add(x, y0 + high * 0.4, z, 0.13);
    add(x, y0 + high, z, 0);
    if (i === n) continue;
    const b = i * 7;
    for (const j of [0, 1, 2, 4, 5]) idx.push(b + j, b + j + 1, b + j + 7, b + j + 1, b + j + 8, b + j + 7);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  return g;
}
