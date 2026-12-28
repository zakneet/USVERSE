import { useEffect, useState } from 'react';
import { BufferAttribute, BufferGeometry, Color, type Material, type Mesh, type MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assetBytes } from '@/features/house/scene/assetBytes';

/**
 * The island's models (tools/blender/island.py). Each object becomes one
 * geometry with its colours baked in the vertices, so a whole cottage is a
 * single draw call. Slots that shine at night are kept apart.
 */
const SOURCES = {
  character: require('../../../../assets/models/island/character.glb'),
  cottage: require('../../../../assets/models/island/cottage.glb'),
  tree: require('../../../../assets/models/island/tree.glb'),
  'love-tree': require('../../../../assets/models/island/love-tree.glb'),
  pine: require('../../../../assets/models/island/pine.glb'),
  bush: require('../../../../assets/models/island/bush.glb'),
  rock: require('../../../../assets/models/island/rock.glb'),
  flower: require('../../../../assets/models/island/flower.glb'),
  mushroom: require('../../../../assets/models/island/mushroom.glb'),
  campfire: require('../../../../assets/models/island/campfire.glb'),
  log: require('../../../../assets/models/island/log.glb'),
  lantern: require('../../../../assets/models/island/lantern.glb'),
  mailbox: require('../../../../assets/models/island/mailbox.glb'),
  easel: require('../../../../assets/models/island/easel.glb'),
  swing: require('../../../../assets/models/island/swing.glb'),
  gift: require('../../../../assets/models/island/gift.glb'),
  star: require('../../../../assets/models/island/star.glb'),
  heart: require('../../../../assets/models/island/heart.glb'),
  cloud: require('../../../../assets/models/island/cloud.glb'),
  balloon: require('../../../../assets/models/island/balloon.glb'),
} as const;
export type AssetName = keyof typeof SOURCES;

type Slot = { slot: string; color: Color; geometry: BufferGeometry };
export type Part = { name: string; pivot: Vector3; slots: Slot[] };
export type Baked = { solid: BufferGeometry | null; glow: BufferGeometry | null };
export type Assets = { parts: Record<AssetName, Part[]>; baked: (name: AssetName, part?: string) => Baked };

const GLOW = new Set(['glow', 'flame', 'flameCore']);

function readPart(o: Object3D): Part {
  const pivot = o.getWorldPosition(new Vector3());
  const slots: Slot[] = [];
  o.traverse((c) => {
    const mesh = c as Mesh;
    if (!mesh.isMesh) return;
    const g = new BufferGeometry();
    g.setAttribute('position', mesh.geometry.getAttribute('position').clone());
    g.setAttribute('normal', mesh.geometry.getAttribute('normal').clone());
    if (mesh.geometry.index) g.setIndex(mesh.geometry.index.clone());
    g.applyMatrix4(mesh.matrixWorld);
    g.translate(-pivot.x, -pivot.y, -pivot.z);
    const m = mesh.material as Material as MeshStandardMaterial;
    slots.push({ slot: m.name.replace(/\.\d+$/, ''), color: m.color.clone(), geometry: g });
  });
  return { name: o.name, pivot, slots };
}

/** Merges parts sharing a pivot into one geometry, coloured per vertex. `paint` replaces the colour of some slots. */
export function bake(parts: readonly Part[], paint: Record<string, string> = {}, only?: (slot: string) => boolean): BufferGeometry | null {
  const list = parts
    .flatMap((p) => p.slots)
    .filter((s) => !only || only(s.slot))
    .map((s) => {
      const g = s.geometry.clone();
      const c = paint[s.slot] ? new Color(paint[s.slot]) : s.color;
      const n = g.getAttribute('position').count;
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new BufferAttribute(colors, 3));
      return g;
    });
  if (!list.length) return null;
  const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
  merged?.computeBoundingSphere();
  return merged;
}

let loading: Promise<Assets> | null = null;
let ready: Assets | null = null;

async function load(): Promise<Assets> {
  const names = Object.keys(SOURCES) as AssetName[];
  const loader = new GLTFLoader();
  const lists = await Promise.all(
    names.map(async (name) => {
      const { scene } = await loader.parseAsync(await assetBytes(SOURCES[name]), '');
      scene.updateMatrixWorld(true);
      return scene.children.map(readPart);
    }),
  );
  const parts = Object.fromEntries(names.map((n, i) => [n, lists[i]])) as Record<AssetName, Part[]>;
  const cache = new Map<string, Baked>();
  return {
    parts,
    baked: (name, part) => {
      const key = `${name}/${part ?? ''}`;
      let hit = cache.get(key);
      if (!hit) {
        const from = part ? parts[name].filter((p) => p.name === part) : parts[name];
        hit = { solid: bake(from, {}, (s) => !GLOW.has(s)), glow: bake(from, {}, (s) => GLOW.has(s)) };
        cache.set(key, hit);
      }
      return hit;
    },
  };
}

/** All the island's models, or null while they load. */
export function useAssets() {
  const [assets, setAssets] = useState<Assets | null>(ready);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (ready) return;
    let alive = true;
    setFailed(false);
    loading ??= load();
    loading
      .then((a) => {
        ready = a;
        if (alive) setAssets(a);
      })
      .catch(() => {
        loading = null;
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);
  return { assets, failed, retry: () => setAttempt((n) => n + 1) };
}
