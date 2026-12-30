import {
  type Camera,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  type Material,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  RawShaderMaterial,
  GLSL3,
  type Scene,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { shared } from './gl';
import type { Quality } from './quality';
import type { Mood } from './sky';

/** The lens: glow of bright things, rays of the low sun, soft shade in corners, film colours. */
const VERT = /* glsl */ `precision highp float; in vec3 position; out vec2 v; void main() { v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
const HEAD = /* glsl */ `precision highp float; precision highp sampler2D; in vec2 v; out vec4 o;`;

const DOWN = `${HEAD}
uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 d) { vec3 c = min(texture(t, v + d * px).rgb, vec3(60.)); return first > .5 ? c / (1. + dot(c, vec3(.3, .5, .2)) * .35) : c; }
void main() {
  vec3 a = s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1));
  vec3 b = s(vec2(-2, 0)) + s(vec2(2, 0)) + s(vec2(0, -2)) + s(vec2(0, 2));
  vec3 c = s(vec2(-2, -2)) + s(vec2(2, -2)) + s(vec2(-2, 2)) + s(vec2(2, 2));
  vec3 r = s(vec2(0)) * .125 + a * .125 + b * .0625 + c * .03125;
  if (first > .5) { float l = max(r.r, max(r.g, r.b)); r *= smoothstep(.55, 1.5, l); }
  o = vec4(r, 1.);
}`;
const UP = `${HEAD}
uniform sampler2D t; uniform vec2 px;
void main() {
  vec3 r = texture(t, v).rgb * 4.;
  r += (texture(t, v + vec2(px.x, 0)).rgb + texture(t, v - vec2(px.x, 0)).rgb + texture(t, v + vec2(0, px.y)).rgb + texture(t, v - vec2(0, px.y)).rgb) * 2.;
  r += texture(t, v + px).rgb + texture(t, v - px).rgb + texture(t, v + vec2(px.x, -px.y)).rgb + texture(t, v - vec2(px.x, -px.y)).rgb;
  o = vec4(r / 16., 1.);
}`;
const RAYS = `${HEAD}
uniform sampler2D t; uniform vec2 sun; uniform float reach;
void main() {
  vec2 d = (sun - v) * reach; vec3 c = vec3(0.); float w = 0.;
  for (int i = 0; i < 8; i++) { float f = float(i) / 7.; float k = 1. - f * .55; c += texture(t, v + d * f).rgb * k; w += k; }
  o = vec4(c / w, 1.);
}`;
const MASK = `${HEAD}
uniform sampler2D t; uniform sampler2D depth; uniform vec2 sun; uniform float aspect;
void main() {
  vec3 c = min(texture(t, v).rgb, vec3(8.));
  float far = step(.99999, texture(depth, v).r);
  float r = length((v - sun) * vec2(aspect, 1.));
  o = vec4(c * far * smoothstep(.85, .0, r), 1.);
}`;
const SHADE = `${HEAD}
uniform sampler2D depth; uniform vec2 px; uniform mat4 inv; uniform vec2 range; uniform float scale;
float lin(float d) { return range.x * range.y / (range.y - d * (range.y - range.x)); }
vec3 at(vec2 u) { float d = texture(depth, u).r; vec4 p = inv * vec4(u * 2. - 1., d * 2. - 1., 1.); return p.xyz / p.w; }
void main() {
  float d0 = texture(depth, v).r;
  if (d0 > .99999) { o = vec4(1.); return; }
  vec3 p = at(v);
  vec3 r1 = at(v + vec2(px.x, 0)) - p, r2 = p - at(v - vec2(px.x, 0)), u1 = at(v + vec2(0, px.y)) - p, u2 = p - at(v - vec2(0, px.y));
  vec3 n = normalize(cross(abs(r1.z) < abs(r2.z) ? r1 : r2, abs(u1.z) < abs(u2.z) ? u1 : u2));
  float R = .55, z = -p.z, sr = clamp(R * scale / z, 3. * px.y, .12);
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831;
  float occ = 0.;
  for (int i = 0; i < 10; i++) {
    float f = (float(i) + .5) / 10.; float th = a + float(i) * 2.399963;
    vec2 q = v + vec2(cos(th) * px.x / px.y, sin(th)) * f * sr;
    vec3 k = at(q) - p; float l = length(k);
    occ += max(dot(n, k / max(l, 1e-4)) - .08, 0.) * smoothstep(R * 1.6, R * .2, l);
  }
  o = vec4(clamp(1. - occ / 10. * 2.1, 0., 1.), z, 0., 1.);
}`;
const SOFT = `${HEAD}
uniform sampler2D t; uniform vec2 px;
void main() {
  vec2 c = texture(t, v).rg; float s = 0., w = 0.;
  for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
    vec2 q = texture(t, v + vec2(x, y) * px).rg; float k = exp(-abs(q.y - c.y) / (.03 * c.y + .02)); s += q.x * k; w += k;
  }
  o = vec4(s / w, c.y, 0., 1.);
}`;
const FINAL = `${HEAD}
uniform sampler2D t, bloom, rays, shade; uniform float exposure, kBloom, kRays, kShade, sat, vig, time, fade, warmth, lens; uniform vec3 lift, gam, gain, flash;
vec3 film(vec3 x) {
  // Filmic curve with rich middle tones; bright colours ease towards white.
  const mat3 A = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
  const mat3 B = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  x = A * x; x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081); return clamp(B * x, 0., 1.);
}
void main() {
  vec2 c = v - .5;
  float r2 = dot(c, c);
  vec3 col = texture(t, v).rgb;
  if (lens > 0.) { vec2 ca = c * r2 * lens; col = vec3(texture(t, v - ca).r, col.g, texture(t, v + ca).b); }
  if (kShade > 0.) { float a = texture(shade, v).r; col *= mix(1., a, kShade * (1. - smoothstep(1., 4., max(col.r, col.g)))); }
  col += texture(bloom, v).rgb * kBloom;
  if (kRays > 0.) col += texture(rays, v).rgb * kRays;
  col *= exposure * (1. - vig * smoothstep(.08, .62, r2));
  col = film(col * 1.62);
  col = pow(max(col * gain + lift * (1. - col), 0.), 1. / gam);
  float l = dot(col, vec3(.2126, .7152, .0722));
  col = max(mix(vec3(l), col, sat), 0.);
  col = mix(col, flash, fade);
  col = mix(col * 12.92, 1.055 * pow(max(col, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, col));
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + mod(time * 60., 97.) * 5.588, vec2(.06711056, .00583715)))) - .5;
  o = vec4(col + n * (.012 - .006 * l), 1.);
}`;

/** Lays one more picture, a hair beside the last, onto what has been gathered; what has moved since gives way. */
const GATHER = `${HEAD}
uniform sampler2D t, was; uniform vec2 px, off; uniform float part;
void main() {
  vec2 at = (v + off) / px, mid = floor(at) + .5;
  vec3 near = texture(t, mid * px).rgb, lo = near, hi = near, soft = vec3(0.); float w = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 q = mid + vec2(x, y), d = q - at; vec3 c = texture(t, q * px).rgb; float k = exp(-dot(d, d) * 2.2);
    lo = min(lo, c); hi = max(hi, c); soft += c * k; w += k;
  }
  soft /= w;
  if (part >= 1.) { o = vec4(soft, 1.); return; }
  vec3 old = texture(was, v).rgb, kept = clamp(old, lo - .03, hi + .03);
  vec2 d = mid - at; float k = exp(-dot(d, d) * 5.);
  float moved = smoothstep(.0, .12, length(old - kept));
  o = vec4(mix(kept, mix(near, soft, moved), clamp(max(part * k, moved * .5), 0., 1.)), 1.);
}`;
/** Enlarges the finished picture along smooth curves instead of blocks, with firm edges and no halos. */
const LARGER = `${HEAD}
uniform sampler2D t; uniform vec2 px;
void main() {
  vec2 at = v / px, mid = floor(at - .5) + .5, f = at - mid;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w12 = w1 + w2, p0 = (mid - 1.) * px, p3 = (mid + 2.) * px, p12 = (mid + w2 / w12) * px;
  vec3 c = texture(t, p12).rgb, l = texture(t, vec2(p0.x, p12.y)).rgb, r = texture(t, vec2(p3.x, p12.y)).rgb, d = texture(t, vec2(p12.x, p0.y)).rgb, u = texture(t, vec2(p12.x, p3.y)).rgb;
  float kc = w12.x * w12.y, kl = w0.x * w12.y, kr = w3.x * w12.y, kd = w12.x * w0.y, ku = w12.x * w3.y;
  vec3 s = (c * kc + l * kl + r * kr + d * kd + u * ku) / (kc + kl + kr + kd + ku);
  s += (s - (l + r + d + u) * .25) * .12;
  o = vec4(clamp(s, min(c, min(min(l, r), min(d, u))), max(c, max(max(l, r), max(d, u)))), 1.);
}`;
const SHOW = `${HEAD}
uniform sampler2D t; uniform vec2 px;
void main() {
  vec3 c = texture(t, v).rgb, a = texture(t, v + vec2(px.x, 0)).rgb, b = texture(t, v - vec2(px.x, 0)).rgb, d = texture(t, v + vec2(0, px.y)).rgb, e = texture(t, v - vec2(0, px.y)).rgb;
  o = vec4(clamp(c + (c - (a + b + d + e) * .25) * .35, min(c, min(min(a, b), min(d, e))), max(c, max(max(a, b), max(d, e)))), 1.);
}`;
/** Where each of sixteen pictures looks within a pixel, evenly spread. */
const radical = (n: number, base: number) => {
  let [r, f] = [0, 1];
  for (let i = n; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
  return r;
};
const SPOTS = Array.from({ length: 16 }, (_, i) => [radical(i + 1, 2) - 0.5, radical(i + 1, 3) - 0.5] as const);

type U = Record<string, { value: unknown }>;
const quad = new PlaneGeometry(2, 2);
const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

function pass(fragmentShader: string, uniforms: U) {
  const m = new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
  const mesh = new Mesh(quad, m);
  mesh.frustumCulled = false;
  return { mesh, u: uniforms };
}

export class Post {
  /** What the world is drawn on while we move, and a sharper one for when we rest. */
  private readonly walk: WebGLRenderTarget;
  private calm: WebGLRenderTarget | null = null;
  /** Which of the two is drawn on. */
  resting = false;
  /** Gathers a sharp picture from several, while nothing much moves. */
  gathering = false;
  private pile: { a: WebGLRenderTarget; b: WebGLRenderTarget } | null = null;
  private count = 0;
  private lay = pass(GATHER, { t: { value: null }, was: { value: null }, px: { value: new Vector2() }, off: { value: new Vector2() }, part: { value: 1 } });
  private larger = pass(LARGER, { t: { value: null }, px: { value: new Vector2() } });
  private show = pass(SHOW, { t: { value: null }, px: { value: new Vector2() } });
  private levels: WebGLRenderTarget[] = [];
  private rayA: WebGLRenderTarget;
  private rayB: WebGLRenderTarget;
  private aoA: WebGLRenderTarget;
  private aoB: WebGLRenderTarget;
  private down = pass(DOWN, { t: { value: null }, px: { value: new Vector2() }, first: { value: 0 } });
  private up = pass(UP, { t: { value: null }, px: { value: new Vector2() } });
  private mask = pass(MASK, { t: { value: null }, depth: { value: null }, sun: { value: new Vector2() }, aspect: { value: 1 } });
  private ray = pass(RAYS, { t: { value: null }, sun: { value: new Vector2() }, reach: { value: 0.3 } });
  private ao = pass(SHADE, { depth: { value: null }, px: { value: new Vector2() }, inv: { value: null }, range: { value: new Vector2() }, scale: { value: 1 } });
  private soft = pass(SOFT, { t: { value: null }, px: { value: new Vector2() } });
  private last = pass(FINAL, {
    t: { value: null },
    bloom: { value: null },
    rays: { value: null },
    shade: { value: null },
    exposure: { value: 1 },
    kBloom: { value: 0.09 },
    kRays: { value: 0 },
    kShade: { value: 0 },
    sat: { value: 1 },
    vig: { value: 0.3 },
    time: { value: 0 },
    fade: { value: 0 },
    warmth: { value: 0 },
    lift: { value: new Vector3() },
    gam: { value: new Vector3(1, 1, 1) },
    gain: { value: new Vector3(1, 1, 1) },
    flash: { value: new Vector3() },
    lens: { value: 0.006 },
  });
  private at = new Vector3();
  /** 0 shows the picture, 1 a plain colour: for doors and changes of place. */
  fade = 0;
  flash: [number, number, number] = [0.03, 0.015, 0.03];
  exposure = 1;
  bloom = 1;

  constructor(
    private gl: WebGLRenderer,
    private q: Quality,
  ) {
    this.walk = this.sheet(q.msaa);
    // Nothing blurs the edges of a phone's picture; it is small enough.
    if (q.tier < 2) this.last.u.lens.value = 0;
    const small = () => new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
    for (let i = 0; i < 6; i++) this.levels.push(small());
    this.rayA = small();
    this.rayB = small();
    this.aoA = small();
    this.aoB = small();
  }

  private sheet(samples: number) {
    // Distances are only kept for those who look at them: a phone saves itself the copy.
    const deep = this.q.rays || this.q.shade;
    const depthTexture = deep ? new DepthTexture(4, 4, UnsignedIntType) : null;
    if (depthTexture) depthTexture.minFilter = depthTexture.magFilter = NearestFilter;
    return new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthTexture, resolveDepthBuffer: deep, minFilter: LinearFilter, magFilter: LinearFilter });
  }
  private get main() {
    return (this.resting && this.calm) || this.walk;
  }
  /** Forgets what was gathered. */
  scatter() {
    this.count = 0;
  }
  /** The finished picture before it is enlarged. */
  private now: WebGLRenderTarget | null = null;
  private finished(w: number, h: number) {
    this.now ??= new WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.now.setSize(w, h);
    return this.now;
  }
  private heap(w: number, h: number, cw: number, ch: number) {
    // Half floats: small steps would be lost in bytes, and the picture would never settle.
    const fine = () => new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
    const p = (this.pile ??= { a: fine(), b: fine() });
    p.a.setSize(cw, ch);
    p.b.setSize(cw, ch);
    return Object.assign(p, { now: this.finished(w, h) });
  }

  /** The size of the picture being drawn, before it is laid on the screen. */
  get drawn() {
    return { w: this.main.width, h: this.main.height };
  }

  /** The sharper sheet for resting; none gives its memory back. Kept between rests, so that changing costs nothing. */
  calmSize(w: number, h: number) {
    if (!w) {
      this.calm?.dispose();
      this.calm = null;
      return;
    }
    this.calm ??= this.sheet(Math.min(2, this.q.msaa));
    this.calm.setSize(w, h);
  }

  size(w: number, h: number, smooth = this.q.msaa) {
    if (this.walk.samples !== smooth) {
      this.walk.dispose();
      this.walk.samples = smooth;
    }
    this.walk.setSize(w, h);
    this.levels.forEach((l, i) => l.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.rayA.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    this.rayB.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    this.aoA.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
    this.aoB.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
  }

  private run(p: { mesh: Mesh }, to: WebGLRenderTarget | null) {
    this.gl.setRenderTarget(to);
    this.gl.render(p.mesh as unknown as Scene, flat);
  }

  render(scene: Scene, camera: Camera, mood: Mood) {
    const { gl } = this;
    const cam = camera as PerspectiveCamera;
    const { width: cw, height: ch } = gl.domElement;
    const pile = this.gathering ? this.heap(this.walk.width, this.walk.height, cw, ch) : null;
    const small = !pile && cw > this.main.width * 1.02 ? this.finished(this.main.width, this.main.height) : null;
    if (!pile) this.count = 0;
    const [jx, jy] = pile ? SPOTS[this.count % SPOTS.length] : [0, 0];
    const { elements: lens } = cam.projectionMatrix;
    const [ax, ay] = [lens[8], lens[9]];
    // The whole picture shifts by a part of a pixel.
    lens[8] += (jx * 2) / this.main.width;
    lens[9] += (jy * 2) / this.main.height;
    gl.setRenderTarget(this.main);
    gl.render(scene, camera);
    lens[8] = ax;
    lens[9] = ay;
    const auto = gl.autoClear;
    gl.autoClear = false;
    const depth = this.main.depthTexture;

    let src = this.main;
    this.levels.forEach((l, i) => {
      this.down.u.t.value = src.texture;
      (this.down.u.px.value as Vector2).set(1 / src.width, 1 / src.height);
      this.down.u.first.value = i === 0 ? 1 : 0;
      this.run(this.down, l);
      src = l;
    });
    const mat = this.up.mesh.material as Material;
    mat.blending = 2;
    for (let i = this.levels.length - 1; i > 0; i--) {
      this.up.u.t.value = this.levels[i].texture;
      (this.up.u.px.value as Vector2).set(1 / this.levels[i].width, 1 / this.levels[i].height);
      this.run(this.up, this.levels[i - 1]);
    }

    const f = this.last.u;
    f.kRays.value = 0;
    if (this.q.rays && mood.night < 0.9) {
      const p = this.at.copy(shared.uSunDir.value).multiplyScalar(500);
      const e = (mood.disc * Math.PI) / 180;
      const flatLen = Math.hypot(p.x, p.z) || 1;
      p.set((p.x / flatLen) * Math.cos(e) * 500, Math.sin(e) * 500, (p.z / flatLen) * Math.cos(e) * 500)
        .add(cam.position)
        .project(cam);
      const look = p.z < 1 ? Math.max(0, 1 - Math.max(Math.abs(p.x), Math.abs(p.y)) / 1.9) : 0;
      if (look > 0.01) {
        const sun = this.mask.u.sun.value as Vector2;
        sun.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
        this.mask.u.t.value = this.main.texture;
        this.mask.u.depth.value = depth;
        this.mask.u.aspect.value = cam.aspect;
        this.run(this.mask, this.rayA);
        (this.ray.u.sun.value as Vector2).copy(sun);
        this.ray.u.t.value = this.rayA.texture;
        this.ray.u.reach.value = 0.62;
        this.run(this.ray, this.rayB);
        this.ray.u.t.value = this.rayB.texture;
        this.ray.u.reach.value = 0.09;
        this.run(this.ray, this.rayA);
        f.kRays.value = look * 0.1 * (1 - mood.night * 0.6);
      }
    }
    f.kShade.value = 0;
    if (this.q.shade) {
      this.ao.u.depth.value = depth;
      (this.ao.u.px.value as Vector2).set(1 / this.aoA.width, 1 / this.aoA.height);
      this.ao.u.inv.value = cam.projectionMatrixInverse;
      this.ao.u.scale.value = cam.projectionMatrix.elements[5] * 0.5;
      this.run(this.ao, this.aoA);
      this.soft.u.t.value = this.aoA.texture;
      (this.soft.u.px.value as Vector2).set(1 / this.aoA.width, 1 / this.aoA.height);
      this.run(this.soft, this.aoB);
      f.kShade.value = 0.62;
    }

    f.t.value = this.main.texture;
    f.bloom.value = this.levels[0].texture;
    f.rays.value = this.rayA.texture;
    f.shade.value = this.aoB.texture;
    f.exposure.value = mood.exposure * this.exposure;
    f.kBloom.value = (0.05 + 0.05 * mood.night) * this.bloom;
    f.sat.value = mood.saturation;
    f.time.value = shared.uTime.value;
    f.fade.value = this.fade;
    (f.flash.value as Vector3).fromArray(this.flash);
    (f.lift.value as Vector3).fromArray(mood.lift);
    (f.gam.value as Vector3).fromArray(mood.gamma);
    (f.gain.value as Vector3).fromArray(mood.gain);
    this.run(this.last, pile?.now ?? small);
    if (small) {
      this.larger.u.t.value = small.texture;
      (this.larger.u.px.value as Vector2).set(1 / small.width, 1 / small.height);
      this.run(this.larger, null);
    }
    if (pile) {
      const g = this.lay.u;
      g.t.value = pile.now.texture;
      g.was.value = pile.a.texture;
      (g.px.value as Vector2).set(1 / pile.now.width, 1 / pile.now.height);
      (g.off.value as Vector2).set(-jx / pile.now.width, -jy / pile.now.height);
      g.part.value = this.fade > 0 ? 1 : Math.max(1 / (this.count + 1), 0.08);
      this.run(this.lay, pile.b);
      [pile.a, pile.b] = [pile.b, pile.a];
      this.show.u.t.value = pile.a.texture;
      (this.show.u.px.value as Vector2).set(1 / pile.a.width, 1 / pile.a.height);
      this.run(this.show, null);
      this.count++;
    }
    gl.autoClear = auto;
  }

  dispose() {
    this.calm?.dispose();
    [this.now, this.pile?.a, this.pile?.b].forEach((t) => t?.dispose());
    [this.walk, ...this.levels, this.rayA, this.rayB, this.aoA, this.aoB].forEach((t) => t.dispose());
    [this.down, this.up, this.mask, this.ray, this.ao, this.soft, this.last, this.lay, this.larger, this.show].forEach((p) => (p.mesh.material as Material).dispose());
  }
}
