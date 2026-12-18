import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import {
  BufferGeometry,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  RGBAFormat,
  ShaderChunk,
  Vector2,
  type Material,
  type WebGLRenderer,
  type Matrix4,
  type Object3D,
  type Scene,
  type Texture,
  type WebGLCubeRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { DenoiseMaterial, WebGLPathTracer } from 'three-gpu-pathtracer';
import type { LightingPreset } from '../model/types';
import { despeckle, grain, meter } from './develop';
import { LIGHTING } from './lighting';
import { PHOTO_PIXELS, PHOTO_SAMPLES, PHOTO_SECONDS, usePhoto } from './photo';
import { skyCube } from './sky';

// three r187 dropped this chunk. The path tracer's cube-to-panorama step still
// includes it without using anything from it, so an empty one is enough.
const chunks = ShaderChunk as unknown as Record<string, string | undefined>;
chunks.cube_uv_reflection_fragment ??= '';

type Job = { tracer: WebGLPathTracer; started: number; view: Matrix4; restore: () => void };

const traceable = (m: Material) => (m as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial === true;

/**
 * Develops a photo of the current view with a GPU path tracer: light bounces
 * between surfaces, soft shadows, real reflections and glass. Runs over many
 * frames (it takes over drawing while it works) and hands back a JPEG.
 */
export function PhotoRender({ preset }: { preset: LightingPreset }) {
  const { gl, scene, camera, invalidate } = useThree();
  const job = useRef<Job | null>(null);

  // Mounted only while a photo develops (a priority frame callback takes over drawing).
  useEffect(() => {
    let restore = () => undefined as void;
    try {
      // Only physically based surfaces can be traced: hide helpers, outlines and the shader sky.
      const hidden: Object3D[] = [];
      const multi: Mesh[] = [];
      scene.traverse((o) => {
        const mesh = o as Mesh;
        const helper = (o as { isLine?: boolean }).isLine || (o as { isPoints?: boolean }).isPoints || (o as { isSprite?: boolean }).isSprite;
        const untraceable = mesh.isMesh && (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some((m) => !traceable(m));
        if (o.visible && (helper || untraceable)) {
          o.visible = false;
          hidden.push(o);
        } else if (o.visible && mesh.isMesh && Array.isArray(mesh.material)) multi.push(mesh);
      });
      // The tracer pairs each mesh with one material: a mesh with several (the pool) would
      // shift every later mesh onto its neighbour's material. Stand-ins with one each.
      const standIns: Mesh[] = [];
      for (const mesh of multi) {
        for (const part of splitByMaterial(mesh)) {
          mesh.parent?.add(part);
          standIns.push(part);
        }
        mesh.visible = false;
        hidden.push(mesh);
      }
      const spec = LIGHTING[preset];
      const cube: WebGLCubeRenderTarget = skyCube(gl, spec, spec.atmosphere);
      const prev = { environment: scene.environment, background: scene.background, fog: scene.fog };
      const s = scene as Scene & { environment: Texture | null };
      s.environment = cube.texture;
      s.background = cube.texture;
      s.fog = null;

      const tracer = new WebGLPathTracer(gl);
      tracer.renderDelay = 0;
      tracer.fadeDuration = 0;
      tracer.minSamples = 1;
      tracer.bounces = 6;
      tracer.transmissiveBounces = 6;
      tracer.filterGlossyFactor = 0.5;
      tracer.multipleImportanceSampling = true;
      // Small tiles keep each frame short, so the page stays responsive on phones.
      tracer.tiles.set(3, 3);
      // Surface textures are painted at 256 px; packing them larger only costs memory.
      tracer.textureSize.set(256, 256);
      // Trace at most PHOTO_PIXELS: on a phone's dense screen that buys several times more samples per pixel.
      const screen = gl.getDrawingBufferSize(new Vector2());
      tracer.renderScale = Math.min(1, Math.sqrt(PHOTO_PIXELS / (screen.x * screen.y)));
      tracer.setScene(scene, camera);

      restore = () => {
        for (const o of hidden) o.visible = true;
        for (const part of standIns) {
          part.removeFromParent();
          part.geometry.dispose();
        }
        s.environment = prev.environment;
        s.background = prev.background;
        s.fog = prev.fog;
        tracer.dispose();
        cube.dispose();
        invalidate();
      };
      job.current = { tracer, started: performance.now(), view: camera.matrixWorld.clone(), restore };
      invalidate();
    } catch (e) {
      if (__DEV__) console.warn('photo: setup failed', e);
      restore();
      job.current = null;
      usePhoto.getState().fail();
    }
    return () => {
      job.current?.restore();
      job.current = null;
    };
  }, [gl, scene, camera, preset, invalidate]);

  // Priority 2: draws after (and over) the regular frame while a photo develops.
  useFrame(() => {
    const j = job.current;
    if (!j) return;
    // The camera may still be easing to its last position: start over from there.
    if (!j.view.equals(camera.matrixWorld)) {
      j.view.copy(camera.matrixWorld);
      j.tracer.updateCamera();
      j.started = performance.now();
    }
    try {
      j.tracer.renderSample();
    } catch (e) {
      if (__DEV__) console.warn('photo: sample failed', e);
      j.restore();
      job.current = null;
      usePhoto.getState().fail();
      return;
    }
    const seconds = (performance.now() - j.started) / 1000;
    const budget = (__DEV__ && (window as unknown as { __photoBudget?: { samples: number; seconds: number } }).__photoBudget) || { samples: PHOTO_SAMPLES, seconds: PHOTO_SECONDS };
    const progress = Math.min(1, Math.max(j.tracer.samples / budget.samples, seconds / budget.seconds));
    if (progress >= 1 && j.tracer.samples >= 8) {
      let url: string | null = null;
      try {
        url = develop(gl, j.tracer);
      } catch (e) {
        if (__DEV__) console.warn('photo: develop failed', e);
      }
      j.restore();
      job.current = null;
      if (url) usePhoto.getState().finish(url);
      else usePhoto.getState().fail();
      return;
    }
    usePhoto.getState().setProgress(Math.min(progress, 0.99));
    invalidate();
  }, 2);
  return null;
}

/** Middle grey a well-exposed photo lands on (linear, before tone mapping). */
const KEY = 0.2;

/**
 * Like a camera's light meter: measures the average brightness of the traced
 * image, picks an exposure (dim interiors get a longer one), smooths leftover
 * grain with an edge-aware filter and returns a JPEG.
 */
function develop(gl: WebGLRenderer, tracer: WebGLPathTracer): string {
  const target = tracer.target;
  const { width, height } = target;
  const px = new Float32Array(width * height * 4);
  gl.readRenderTargetPixels(target, 0, 0, width, height, px);
  const average = meter(px, width, height);
  const base = gl.toneMappingExposure;
  const exposure = Math.min(base * 2.4, Math.max(base * 0.85, KEY / average));
  // Fewer samples leave more grain: speckles go first, then an edge-aware filter set from the grain left.
  const samples = tracer.samples;
  despeckle(px, width, height, samples >= 64, average);
  const noise = grain(px, width, height);
  const sigma = samples < 48 ? 5 : samples < 128 ? 3.5 : 2.5;
  // After the median the grain left is blotchy rather than per pixel, so neighbours understate it.
  const threshold = Math.max(0.02 * average, noise * (samples < 64 ? 2.5 : 1));
  // Half floats can be filtered everywhere, so a photo traced below screen resolution scales up smoothly.
  const half = new Uint16Array(px.length);
  for (let i = 0; i < px.length; i++) half[i] = DataUtils.toHalfFloat(px[i]);
  const image = new DataTexture(half, width, height, RGBAFormat, HalfFloatType);
  image.minFilter = image.magFilter = LinearFilter;
  image.needsUpdate = true;
  const quad = new FullScreenQuad(new DenoiseMaterial({ map: image, sigma, kSigma: 1, threshold }));
  try {
    gl.toneMappingExposure = exposure;
    gl.setRenderTarget(null);
    quad.render(gl);
    return gl.domElement.toDataURL('image/jpeg', 0.92);
  } finally {
    gl.toneMappingExposure = base;
    quad.dispose();
    (quad.material as DenoiseMaterial).dispose();
    image.dispose();
  }
}

/** One mesh per material group, sharing the original's vertex buffers. */
function splitByMaterial(mesh: Mesh): Mesh[] {
  const mats = mesh.material as Material[];
  const src = mesh.geometry;
  const groups = src.groups.length ? src.groups : [{ start: 0, count: src.index ? src.index.count : src.getAttribute('position').count, materialIndex: 0 }];
  return groups.map((g) => {
    const geo = new BufferGeometry();
    for (const [name, attr] of Object.entries(src.attributes)) geo.setAttribute(name, attr);
    const ids: number[] = [];
    for (let i = g.start; i < g.start + g.count; i++) ids.push(src.index ? src.index.getX(i) : i);
    geo.setIndex(ids);
    const part = new Mesh(geo, mats[g.materialIndex ?? 0]);
    part.matrixAutoUpdate = false;
    part.matrix.copy(mesh.matrix);
    return part;
  });
}
