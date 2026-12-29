import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { random } from '../island/map';

/** A woven margoum cloth on the round table: wine red, with diamonds and teeth along the edge. */
const TAU = Math.PI * 2;
const TOP = 0.628;
const DROP = 0.17;
const REACH = TOP + DROP;

function weave(size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const k = size / 1024;
  g.scale(k, k);
  g.fillStyle = '#7a1c29';
  g.fillRect(0, 0, 1024, 1024);
  g.translate(512, 512);
  const at = (r: number) => (r / REACH) * 512;
  const ring = (r: number, width: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.stroke();
  };
  /** The same small shape all around: drawn in its own frame, x along the ring and y outwards. */
  const around = (n: number, r: number, draw: (i: number, w: number) => void) => {
    const w = (TAU * r) / n;
    for (let i = 0; i < n; i++) {
      g.save();
      g.rotate((i / n) * TAU);
      g.translate(0, r);
      draw(i, w);
      g.restore();
    }
  };
  const shape = (color: string, ...p: number[]) => {
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.fill();
  };
  // The middle stays calm: cards are read there.
  g.globalAlpha = 0.5;
  for (const [r, color] of [
    [250, '#6b1522'],
    [178, '#7f2231'],
    [104, '#6b1522'],
  ] as const) {
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < 32; i++) {
      const q = i % 2 ? r * 0.8 : r;
      const a = (i / 32) * TAU;
      g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    g.fill();
  }
  g.globalAlpha = 1;
  const edge = at(TOP);
  ring(edge - 78, 2.5, '#d9a441');
  around(84, edge - 68, (_, w) => shape('#efe0c2', -w * 0.24, 0, 0, w * 0.24, w * 0.24, 0, 0, -w * 0.24));
  ring(edge - 57, 2.5, '#d9a441');
  around(44, edge - 34, (i, w) => {
    const h = 19;
    shape(i % 2 ? '#1d2f5c' : '#efe0c2', -w / 2, 0, 0, h, w / 2, 0, 0, -h);
    shape(i % 2 ? '#d9a441' : '#7a1c29', -w * 0.26, 0, 0, h * 0.52, w * 0.26, 0, 0, -h * 0.52);
    shape(i % 2 ? '#1d2f5c' : '#efe0c2', -w * 0.1, 0, 0, h * 0.2, w * 0.1, 0, 0, -h * 0.2);
  });
  ring(edge - 11, 3, '#d9a441');
  ring(edge + 4, 9, '#1d2f5c');
  around(66, edge + 14, (_, w) => shape('#efe0c2', -w / 2, 0, 0, 26, w / 2, 0));
  around(66, edge + 14, (_, w) => shape('#7a1c29', -w * 0.24, 0, 0, 12, w * 0.24, 0));
  ring(edge + 48, 4, '#d9a441');
  around(33, edge + 68, (i, w) => shape(i % 2 ? '#efe0c2' : '#d9a441', -w * 0.3, 0, 0, 12, w * 0.3, 0, 0, -12));
  ring(at(REACH) - 17, 6, '#1d2f5c');
  around(220, at(REACH) - 6, (_, w) => shape('#efe0c2', -w * 0.3, -9, w * 0.3, -9, w * 0.3, 9, -w * 0.3, 9));
  // Threads, over everything.
  g.setTransform(k, 0, 0, k, 0, 0);
  const rnd = random(5);
  for (let i = 0; i < 1024; i += 3) {
    g.fillStyle = `rgba(${rnd() > 0.5 ? '255,236,210' : '24,4,10'},${0.03 + rnd() * 0.07})`;
    g.fillRect(0, i, 1024, 1.6);
    g.fillStyle = `rgba(20,2,8,${0.02 + rnd() * 0.06})`;
    g.fillRect(i, 0, 1.3, 1024);
  }
  return c;
}

export function tablecloth(small: boolean) {
  const n = small ? 72 : 144;
  // Rings from the middle to the edge, then down in folds.
  const rows = [0.0001, 0.3, 0.55, 0.61, TOP, ...[0.02, 0.05, 0.09, 0.13, DROP].map((d) => TOP + d)];
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const s of rows)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU;
      const down = Math.max(0, s - TOP);
      const fold = Math.sin(a * 13 + Math.sin(a * 3) * 1.4) * 0.5 + Math.sin(a * 7 + 1) * 0.3;
      const t = down / DROP;
      const r = s <= TOP ? s : TOP + 0.007 + (0.012 + 0.034 * fold) * t ** 0.8;
      const y = s <= 0.61 ? 0 : s <= TOP ? -0.002 : -0.006 - down * (0.985 + 0.02 * fold);
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uv.push(0.5 + (Math.cos(a) * s * 0.5) / REACH, 0.5 + (Math.sin(a) * s * 0.5) / REACH);
    }
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      const b = a + n + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const map = new CanvasTexture(weave(small ? 1024 : 2048));
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const material = new MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.96, side: 2 });
  const mesh = new Mesh(g, material);
  mesh.receiveShadow = mesh.castShadow = true;
  return {
    mesh,
    /** Read by night as well. */
    light: (own: number) => {
      material.emissiveIntensity = own;
    },
    dispose() {
      g.dispose();
      map.dispose();
      material.dispose();
    },
  };
}
