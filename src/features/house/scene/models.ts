import { useEffect, useState } from 'react';
import { BufferAttribute, BufferGeometry, type Material, type Mesh, type Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../model/types';
import { assetBytes } from './assetBytes';
import { boxUv, stretch } from './fit';

/**
 * Sculpted models made in Blender (tools/blender/models.py). Each is split by
 * material slot, so the house's own materials paint it. Pets keep their head
 * and tail as separate parts, turning around a joint.
 */
const SOURCES: Record<string, number> = {
  'sofa-modular': require('../../../../assets/models/sofa-modular.glb'),
  'sofa-curved': require('../../../../assets/models/sofa-curved.glb'),
  'lounge-chair': require('../../../../assets/models/lounge-chair.glb'),
  'lamp-arc': require('../../../../assets/models/lamp-arc.glb'),
  bed: require('../../../../assets/models/bed.glb'),
  'dining-chair': require('../../../../assets/models/dining-chair.glb'),
  'bar-stool': require('../../../../assets/models/bar-stool.glb'),
  'sun-lounger': require('../../../../assets/models/sun-lounger.glb'),
  'outdoor-sofa': require('../../../../assets/models/outdoor-sofa.glb'),
  parasol: require('../../../../assets/models/parasol.glb'),
  palm: require('../../../../assets/models/palm.glb'),
  monstera: require('../../../../assets/models/monstera.glb'),
  'pet-cat': require('../../../../assets/models/pet-cat.glb'),
  'pet-dog': require('../../../../assets/models/pet-dog.glb'),
};

export type ModelPart = { name: string; pivot: Vector3; slots: Map<string, BufferGeometry> };
export type Model = { id: string; size: Vec3; parts: ModelPart[] };

const loading = new Map<string, Promise<Model | null>>();
const ready = new Map<string, Model>();
const RIG = ['body', 'head', 'tail'];

const slotOf = (m: Material | Material[]) => (Array.isArray(m) ? m[0] : m).name.replace(/\.\d+$/, '');

async function parse(id: string): Promise<Model> {
  const bytes = await assetBytes(SOURCES[id]);
  const gltf = await new GLTFLoader().parseAsync(bytes, '');
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const tops = new Map<string, { pivot: Vector3; lists: Map<string, BufferGeometry[]> }>();
  root.traverse((o: Object3D) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    let top: Object3D = mesh;
    while (top.parent && top.parent !== root) top = top.parent;
    const rigged = RIG.includes(top.name);
    const name = rigged ? top.name : 'all';
    let part = tops.get(name);
    if (!part) {
      part = { pivot: rigged ? top.getWorldPosition(new Vector3()) : new Vector3(), lists: new Map() };
      tops.set(name, part);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', mesh.geometry.getAttribute('position').clone());
    g.setAttribute('normal', mesh.geometry.getAttribute('normal').clone());
    if (mesh.geometry.index) g.setIndex(mesh.geometry.index.clone());
    g.applyMatrix4(mesh.matrixWorld);
    // Pet parts are stored around their joint.
    g.translate(-part.pivot.x, -part.pivot.y, -part.pivot.z);
    const slot = slotOf(mesh.material);
    const list = part.lists.get(slot) ?? [];
    list.push(g);
    part.lists.set(slot, list);
  });
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = new Vector3(-Infinity, -Infinity, -Infinity);
  const parts: ModelPart[] = [];
  for (const [name, { pivot, lists }] of tops) {
    const slots = new Map<string, BufferGeometry>();
    for (const [slot, list] of lists) {
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!merged) continue;
      merged.computeBoundingBox();
      const b = merged.boundingBox!;
      lo.min(b.min.clone().add(pivot));
      hi.max(b.max.clone().add(pivot));
      slots.set(slot, merged);
    }
    parts.push({ name, pivot, slots });
  }
  const size: Vec3 = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z];
  return { id, size, parts };
}

/** The model, from the shelf when it was read before. */
export function loadModel(id: string): Promise<Model | null> {
  let p = loading.get(id);
  if (!p) {
    p = parse(id)
      .then((m) => {
        ready.set(id, m);
        return m;
      })
      .catch((e: unknown) => {
        // The piece keeps its simpler built-in shape.
        if (__DEV__) console.warn(`model ${id} failed`, e);
        return null;
      });
    loading.set(id, p);
  }
  return p;
}

export const hasModel = (id: string | undefined): id is string => !!id && id in SOURCES;

/** The model once it has loaded (null until then, and if it cannot load). */
export function useModel(id: string | undefined): Model | null {
  const known = hasModel(id);
  // Kept in state (not read from the module cache while rendering) so the compiler's memoisation sees it change.
  const [state, setState] = useState<{ id: string | undefined; model: Model | null }>(() => ({ id, model: known ? (ready.get(id) ?? null) : null }));
  useEffect(() => {
    if (!known) return;
    let alive = true;
    void loadModel(id).then((model) => {
      if (alive) setState((s) => (s.id === id && s.model === model ? s : { id, model }));
    });
    return () => {
      alive = false;
    };
  }, [id, known]);
  return known && state.id === id ? state.model : null;
}

export type FittedPart = { name: string; pivot: Vec3; slots: Map<string, BufferGeometry> };

const fitted = new Map<string, FittedPart[]>();

/**
 * The model resized to an item. `margin` is how much of each end (width,
 * depth) keeps its shape. Results are shared between items of the same size.
 */
export function fitModel(model: Model, size: Vec3, margin: [number, number] = [0, 0]): FittedPart[] {
  const key = `${model.id}|${size.map((v) => v.toFixed(3)).join(',')}`;
  const hit = fitted.get(key);
  if (hit) return hit;
  if (fitted.size > 200) {
    for (const parts of fitted.values()) for (const p of parts) for (const g of p.slots.values()) g.dispose();
    fitted.clear();
  }
  const [w0, h0, d0] = model.size;
  const [w1, h1, d1] = size;
  const map = (x: number, y: number, z: number): Vec3 => [stretch(x, w0, w1, margin[0]), (y * h1) / h0, stretch(z, d0, d1, margin[1])];
  const k: Vec3 = [w1 / w0, h1 / h0, d1 / d0];
  const out: FittedPart[] = model.parts.map((part) => {
    const pv = part.pivot;
    const pivot = map(pv.x, pv.y, pv.z);
    const slots = new Map<string, BufferGeometry>();
    for (const [slot, src] of part.slots) {
      const g = src.clone();
      const pos = g.getAttribute('position') as BufferAttribute;
      const nor = g.getAttribute('normal') as BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const [x, y, z] = map(pos.getX(i) + pv.x, pos.getY(i) + pv.y, pos.getZ(i) + pv.z);
        pos.setXYZ(i, x - pivot[0], y - pivot[1], z - pivot[2]);
        const n = new Vector3(nor.getX(i) / k[0], nor.getY(i) / k[1], nor.getZ(i) / k[2]).normalize();
        nor.setXYZ(i, n.x, n.y, n.z);
      }
      // Texture coordinates in metres, around the item (not the joint).
      const world = new Float32Array(pos.array.length);
      for (let i = 0; i < pos.count; i++) {
        world[i * 3] = pos.getX(i) + pivot[0];
        world[i * 3 + 1] = pos.getY(i) + pivot[1];
        world[i * 3 + 2] = pos.getZ(i) + pivot[2];
      }
      g.setAttribute('uv', new BufferAttribute(boxUv(world, nor.array as Float32Array), 2));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      slots.set(slot, g);
    }
    return { name: part.name, pivot, slots };
  });
  fitted.set(key, out);
  return out;
}
