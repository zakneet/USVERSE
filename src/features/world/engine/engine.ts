import { LinearSRGBColorSpace, NoToneMapping, type Object3D, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Picture } from '@/lib/picture';
import { shared } from './gl';
import { Post } from './post';
import { Pace } from './pace';
import { guessTier, type Quality, qualityFor, type Tier } from './quality';
import { gathers, moving, posed, Rest, resting, type Screen } from './sharp';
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
  /** Shows only a part of the grass, from 0 to 1, when the device has too much to do. */
  thin?(part: number): void;
  /** Nobody is moving much: there is time for a sharper picture. */
  restful?(dt: number): boolean;
  /** Looked at, not walked in: how it is shown behind the pages of the app. */
  posed?(): boolean;
  dispose(): void;
}

const TIER_KEY = 'usverse.world.tier';
/** Set once this device was too slow to draw a resting picture in full. */
const REST_KEY = 'usverse.world.rest';
const PACE_KEY = 'usverse.world.pace.';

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
  /** What this device has turned out to manage; it starts from there next time. */
  pace: Pace;
  /** Sharper while nobody walks. */
  readonly rest = new Rest();
  /** The same for the opening picture. Tried anew each time: the first seconds of a start say little. */
  private readonly pose = new Rest(2, 2.5);
  private readonly phone = matchMedia('(pointer: coarse)').matches;
  private w = 2;
  private h = 2;

  constructor(
    readonly canvas: HTMLCanvasElement,
    tier?: Tier,
    private picture: Picture = 'balanced',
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
    const guess = guessTier(gpu, this.phone, nav.deviceMemory);
    this.quality = qualityFor(tier ?? (Number.isInteger(stored) && stored >= 0 && stored <= 3 ? (Math.min(stored, guess) as Tier) : guess));
    this.pace = new Pace(Number(localStorage.getItem(PACE_KEY + picture)), picture === 'balanced' && this.phone ? 40 : 50);
    this.rest.step = localStorage.getItem(REST_KEY) ? 1 : 0;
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
    const { picture, pace, rest, quality, gl, post } = this;
    const s: Screen = { side: Math.min(this.w, this.h), dpr: window.devicePixelRatio || 1, phone: this.phone, cap: quality.dpr };
    const px = (k: number) => [Math.round(this.w * k), Math.round(this.h * k)] as const;
    const go = moving(picture, pace.step, s);
    this.front = !!this.level?.posed?.();
    const calm = this.front ? posed(this.pose.step, s) : resting(picture, rest.step, pace.step, s);
    // The canvas is as fine as the sharpest picture and stays so: changing it would be felt.
    const [cw, ch] = px(Math.max(go, calm ?? 0, this.phone ? Math.min(s.dpr, 1080 / s.side) : 0));
    gl.setPixelRatio(1);
    if (gl.domElement.width !== cw || gl.domElement.height !== ch) gl.setSize(cw, ch, false);
    post.size(...px(go), Math.min(quality.msaa, picture === 'full' ? 2 : pace.now.smooth));
    this.sharper = calm !== null && calm > 0;
    this.gathers = !this.front && gathers(picture, rest.step, s);
    post.scatter();
    post.calmSize(...(calm ? px(calm) : ([0, 0] as const)));
    post.resting = (this.front || rest.on) && this.sharper;
    this.tell();
    this.fit();
  }
  /** How fine the picture is right now, for whoever looks into it. */
  private tell() {
    const { w, h } = this.post.drawn;
    this.canvas.dataset.drawn = `${w}x${h}${this.post.resting ? ' rest' : this.post.gathering ? ' gather' : ''} step ${this.pace.step}`;
  }
  private sharper = false;
  private gathers = false;
  private front = false;

  private learnt = () => (localStorage.getItem(REST_KEY) ? 1 : 0);

  /** Another wish: smooth, balanced, or as sharp as the screen. */
  look(picture: Picture) {
    if (picture === this.picture) return;
    this.picture = picture;
    this.pace = new Pace(Number(localStorage.getItem(PACE_KEY + picture)), picture === 'balanced' && this.phone ? 40 : 50);
    this.rest.again(this.learnt());
    this.post.gathering = false;
    this.level?.thin?.(this.pace.now.grass);
    this.resize(this.w, this.h);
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
    level.thin?.(this.pace.now.grass);
    this.post.exposure = level.exposure ?? 1;
    this.fit();
  }

  /** Prepares every shader before the place is shown, so that nothing stutters. */
  async warm(level: Level) {
    await this.gl.compileAsync(level.scene, level.camera);
    // One picture of everything, also of what is behind us: nothing has to reach the graphics card during a walk.
    const hidden: Object3D[] = [];
    level.scene.traverse((o) => {
      if (!o.frustumCulled) return;
      o.frustumCulled = false;
      hidden.push(o);
    });
    this.post.render(level.scene, level.camera, level.sky.mood);
    for (const o of hidden) o.frustumCulled = true;
  }

  start() {
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const real = (now - this.last) / 1000;
      // Sixty pictures a second are plenty for a phone whose screen could show twice as many.
      if (real < (this.calm || this.post.resting ? 0.03 : this.quality.tier < 2 ? 0.0095 : 0)) return;
      this.last = now;
      if (this.paused || document.hidden) return;
      const was = this.post.resting;
      const gone = this.post.gathering;
      if (this.front !== !!this.level?.posed?.()) {
        this.rest.again(this.learnt());
        this.post.gathering = false;
        this.resize(this.w, this.h);
      }
      if (this.front) {
        const { step } = this.pose;
        this.pose.tick(real, true);
        if (this.pose.step !== step) this.resize(this.w, this.h);
      } else if (this.sharper || this.gathers || this.rest.on) {
        const { step } = this.rest;
        this.rest.tick(real, !this.calm && !!this.level?.restful?.(real));
        if (this.rest.step !== step) {
          localStorage.setItem(REST_KEY, '1');
          this.resize(this.w, this.h);
        }
        this.post.resting = this.rest.on && this.sharper;
        this.post.gathering = this.rest.on && this.gathers;
        if (was !== this.post.resting || gone !== this.post.gathering) this.tell();
      }
      if (was || this.post.resting) this.pace.hold();
      else if (this.pace.tick(real, this.calm)) this.adapt();
      else if (this.pace.spent && this.quality.tier > 0 && this.picture !== 'full') localStorage.setItem(TIER_KEY, String(this.quality.tier - 1));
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

  /** Less grass, then a slightly smaller picture, or a little more again. */
  private adapt() {
    localStorage.setItem(PACE_KEY + this.picture, String(this.pace.step));
    this.level?.thin?.(this.pace.now.grass);
    this.resize(this.w, this.h);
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
