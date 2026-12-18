import {
  Color,
  DataTexture,
  DoubleSide,
  FrontSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Vector2,
} from 'three';
import { materialOf, type MaterialDef } from '../catalog/materials';
import type { Finish } from '../model/types';
import type { Quality } from './build';
import { hasRelief, needsTexture, paintPattern, reliefMaps } from './patterns';

const TEX_SIZE: Record<Quality, number> = { low: 64, medium: 128, high: 256 };

type TextureSet = { map: DataTexture; normalMap: DataTexture | null; roughnessMap: DataTexture | null };

const textures = new Map<string, TextureSet>();
const materials = new Map<string, MeshStandardMaterial>();
const glowing = new Set<MeshStandardMaterial>();

function dataTexture(data: Uint8Array, size: number, def: MaterialDef, q: Quality, color: boolean) {
  const tex = new DataTexture(data, size, size, RGBAFormat);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(1 / def.scale, 1 / def.scale);
  tex.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = q === 'high' ? 8 : 2;
  tex.needsUpdate = true;
  return tex;
}

/** Colour, plus relief (normal and roughness) maps above low quality. */
function textureSet(def: MaterialDef, tint: string | null | undefined, q: Quality): TextureSet {
  const key = `${def.id}|${tint ?? ''}|${q}`;
  let set = textures.get(key);
  if (!set) {
    const size = TEX_SIZE[q];
    const color = paintPattern(def, size, tint);
    const relief = q !== 'low' && hasRelief(def) ? reliefMaps(def, color, size) : null;
    set = {
      map: dataTexture(color, size, def, q, true),
      normalMap: relief ? dataTexture(relief.normal, size, def, q, false) : null,
      roughnessMap: relief ? dataTexture(relief.rough, size, def, q, false) : null,
    };
    textures.set(key, set);
  }
  return set;
}

export type MaterialVariant = 'default' | 'double' | 'structure' | 'ghost';

/**
 * Shared material per finish. Physical (clearcoat, sheen) on high quality,
 * standard elsewhere. Materials are cached forever: the library is finite.
 */
export function materialFor(finish: Finish | string | null | undefined, q: Quality, variant: MaterialVariant = 'default'): MeshStandardMaterial {
  const f: Finish = typeof finish === 'string' ? { mat: finish } : (finish ?? { mat: 'paint-warm-white' });
  const def = materialOf(variant === 'structure' ? 'concrete-raw' : f.mat);
  const tint = variant === 'structure' ? null : f.tint;
  const key = `${def.id}|${tint ?? ''}|${q}|${variant}`;
  const hit = materials.get(key);
  if (hit) return hit;
  const physical = q === 'high' && ((def.coat ?? 0) > 0 || (def.sheen ?? 0) > 0);
  const mat = physical ? new MeshPhysicalMaterial() : new MeshStandardMaterial();
  mat.roughness = def.rough;
  mat.metalness = def.metal;
  if (needsTexture(def)) {
    const set = textureSet(def, tint, q);
    mat.map = set.map;
    mat.color = new Color('#ffffff');
    if (set.normalMap && set.roughnessMap) {
      mat.normalMap = set.normalMap;
      mat.normalScale = new Vector2(1, 1);
      mat.roughnessMap = set.roughnessMap;
      mat.roughness = 1;
    }
  } else {
    mat.color = new Color(tint || def.base);
  }
  if (physical) {
    const pm = mat as MeshPhysicalMaterial;
    pm.clearcoat = def.coat ?? 0;
    pm.clearcoatRoughness = 0.15;
    if (def.sheen) {
      pm.sheen = def.sheen;
      pm.sheenRoughness = 0.6;
      pm.sheenColor = new Color(tint || def.base).lerp(new Color('#ffffff'), 0.3);
    }
  }
  if (def.opacity != null && def.opacity < 1) {
    mat.transparent = true;
    mat.opacity = def.opacity;
    mat.depthWrite = false;
    mat.side = DoubleSide;
  }
  if (def.emissive) {
    mat.emissive = new Color(def.emissive);
    mat.emissiveIntensity = 0.25;
    glowing.add(mat);
  }
  if (variant === 'double') mat.side = DoubleSide;
  if (variant === 'ghost') {
    mat.transparent = true;
    mat.opacity = 0.18;
    mat.depthWrite = false;
  }
  if (variant !== 'double' && !(def.opacity != null && def.opacity < 1)) mat.side = FrontSide;
  materials.set(key, mat);
  return mat;
}

/** Lamps glow brighter as the light fades. */
export function setGlow(intensity: number) {
  for (const m of glowing) m.emissiveIntensity = intensity;
}

export function disposeMaterialCache() {
  for (const m of materials.values()) m.dispose();
  for (const t of textures.values()) {
    t.map.dispose();
    t.normalMap?.dispose();
    t.roughnessMap?.dispose();
  }
  materials.clear();
  textures.clear();
  glowing.clear();
}

export type { Material };
