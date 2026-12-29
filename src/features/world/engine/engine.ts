import { LinearSRGBColorSpace, NoToneMapping, type Object3D, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { shared } from './gl';
import { Post } from './post';
import { guessTier, type Quality, qualityFor, type Tier } from './quality';
import { Sky } from './sky';
import { Surfaces } from './surfaces';

/** A place one can be in: the island, the kitchen, a race... */
export interface Level {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly sky: Sky;
  /** Extra light on the picture, for rooms. */
  exposure?: number;
  update(dt: number, time: number): void;
  resize?(aspect: number): void;
  dispose(): void;
}

const TIER_KEY = 'usverse.world.tier';

/**
 * Owns the canvas and the graphics card: draws whichever place is open, and
 * lowers the detail by itself when a device cannot keep up.
 */
export class Engine {
  readonly gl: WebGLRenderer;
  readonly surfaces: Surfaces;
  readonly quality: Quality;
  post: Post;
  level: Level | null = null;
  paused = false;
  /** A calm picture is drawn thirty times a second: half the work, and the phone stays cool. */
  calm = false;
  onFrame: ((dt: number) => void) | null = null;
  onDrawn: (() => void) | null = null;
  private raf = 0;
  private last = 0;
  private slow = 0;
  private quick = 0;
  private scale = 1;
  private frames = 0;
  private w = 2;
  private h = 2;
  fps = 60;

  constructor(
    readonly canvas: HTMLCanvasElement,
    tier?: Tier,
  ) {
    const gl = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.gl = gl;
    gl.outputColorSpace = LinearSRGBColorSpace;
    gl.toneMapping = NoToneMapping;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = PCFShadowMap;
    gl.info.autoReset = false;
    const c = gl.getContext();
    const ext = c.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER));
    const nav = navigator as Navigator & { deviceMemory?: number };
    const stored = Number(localStorage.getItem(TIER_KEY) ?? NaN);
    const guess = guessTier(gpu, matchMedia('(pointer: coarse)').matches, nav.deviceMemory);
    this.quality = qualityFor(tier ?? (Number.isInteger(stored) && stored >= 0 && stored <= 3 ? (Math.min(stored, guess) as Tier) : guess));
    this.surfaces = new Surfaces(gl, this.quality.detail);
    this.post = new Post(gl, this.quality);
  }

  sky(scene: Scene, azimuth: number) {
    const s = new Sky(this.gl, scene, this.quality.detail, azimuth);
    s.sun.shadow.mapSize.set(this.quality.shadow, this.quality.shadow);
    s.sun.shadow.camera.far = this.quality.shadowFar;
    s.sun.shadow.camera.near = 0.5;
    s.sun.shadow.bias = -0.0004;
    s.sun.shadow.normalBias = 0.035;
    s.sun.shadow.radius = this.quality.tier >= 2 ? 2.2 : 1.6;
    return s;
  }

  resize(width: number, height: number) {
    this.w = Math.max(2, width);
    this.h = Math.max(2, height);
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.dpr) * this.scale;
    this.gl.setPixelRatio(1);
    this.gl.setSize(Math.round(this.w * dpr), Math.round(this.h * dpr), false);
    this.post.size(Math.round(this.w * dpr), Math.round(this.h * dpr));
    this.fit();
  }

  /** The picture in pixels of the page. */
  get size() {
    return { w: this.w, h: this.h };
  }

  private fit() {
    const l = this.level;
    if (!l) return;
    l.camera.aspect = this.w / this.h;
    l.camera.updateProjectionMatrix();
    l.resize?.(l.camera.aspect);
  }

  open(level: Level) {
    this.level = level;
    level.sky.again();
    this.post.exposure = level.exposure ?? 1;
    this.fit();
  }

  /** Prepares every shader before the place is shown, so that nothing stutters. */
  async warm(level: Level) {
    await this.gl.compileAsync(level.scene, level.camera);
  }

  start() {
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const real = (now - this.last) / 1000;
      if (this.calm && real < 0.03) return;
      this.last = now;
      if (this.paused || document.hidden) return;
      this.pace(real);
      this.frame(Math.min(real, 0.1));
    };
    this.raf = requestAnimationFrame(loop);
  }

  frame(dt: number) {
    const l = this.level;
    if (!l) return;
    shared.uTime.value += dt;
    this.onFrame?.(dt);
    l.update(dt, shared.uTime.value);
    l.sky.update(dt);
    this.gl.info.reset();
    this.post.render(l.scene, l.camera, l.sky.mood);
    this.onDrawn?.();
  }

  /** Watches the frame rate: first a slightly smaller picture, then, next time, a lighter world. */
  private pace(dt: number) {
    if (dt > 0.4) return;
    this.frames++;
    // Thirty on purpose counts as sixty.
    this.fps += ((this.calm ? 2 : 1) / Math.max(dt, 1e-3) - this.fps) * 0.05;
    if (this.frames < 90) return;
    this.slow = this.fps < 42 ? this.slow + dt : 0;
    this.quick = this.fps > 57 ? this.quick + dt : 0;
    if (this.slow > 2.2) {
      this.slow = 0;
      this.frames = 40;
      if (this.scale > 0.62) {
        this.scale *= 0.86;
        this.resize(this.w, this.h);
      } else if (this.quality.tier > 0) {
        localStorage.setItem(TIER_KEY, String(this.quality.tier - 1));
      }
    } else if (this.quick > 12 && this.scale < 1) {
      this.quick = 0;
      this.scale = Math.min(1, this.scale * 1.08);
      this.resize(this.w, this.h);
    }
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  dispose() {
    this.stop();
    this.level?.dispose();
    this.level = null;
    this.post.dispose();
    this.surfaces.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}

/** Frees everything a branch of the scene owns. */
export function scrap(root: Object3D) {
  root.traverse((o) => {
    const m = o as Object3D & { geometry?: { dispose(): void }; material?: { dispose(): void } | { dispose(): void }[] };
    m.geometry?.dispose();
    if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
    else m.material?.dispose();
  });
}
