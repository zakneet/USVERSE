import {
  BackSide,
  Color,
  Frustum,
  LinearFilter,
  Mesh,
  Plane,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { fileUrl, type Detail } from './files';
import { COMMON, shared } from './gl';
import type { Still } from './still';
import { picture } from './surfaces';

/**
 * Light and sky. Each mood is a panorama of real clouds (tools/art/sky.py) with
 * the sun, haze and lens that go with it; moving between two moods blends them all.
 */
export type MoodName = 'golden' | 'day' | 'dusk' | 'night' | 'grey';
type RGB = [number, number, number];
export type Mood = {
  /** Height of the light, in degrees: a little above the drawn sun, so that the ground is lit. */
  light: number;
  /** Height of the disc one sees. */
  disc: number;
  sun: RGB;
  power: number;
  glare: RGB;
  fog: RGB;
  fogSun: RGB;
  haze: number;
  ground: RGB;
  /** Strength of the light from the sky. */
  sky: number;
  exposure: number;
  night: number;
  /** Shadows, middle and lights of the picture (added, power, multiplied). */
  lift: RGB;
  gamma: RGB;
  gain: RGB;
  saturation: number;
};

export const MOODS: Record<MoodName, Mood> = {
  golden: {
    light: 21,
    disc: 9.5,
    sun: [1, 0.64, 0.34],
    power: 11.5,
    glare: [60, 34, 14],
    fog: [0.66, 0.5, 0.45],
    fogSun: [1.35, 0.78, 0.38],
    haze: 0.0036,
    ground: [0.26, 0.2, 0.12],
    sky: 2.15,
    exposure: 0.86,
    night: 0.12,
    lift: [0.006, 0.002, 0.016],
    gamma: [1.03, 1.02, 1.0],
    gain: [1.03, 1.0, 0.96],
    saturation: 1.0,
  },
  day: {
    light: 50,
    disc: 46,
    sun: [1, 0.94, 0.84],
    power: 8.2,
    glare: [40, 38, 34],
    fog: [0.72, 0.88, 1.06],
    fogSun: [1.1, 1.08, 1.0],
    haze: 0.0032,
    ground: [0.16, 0.2, 0.09],
    sky: 0.8,
    exposure: 0.74,
    night: 0,
    lift: [0, 0, 0.004],
    gamma: [1, 1, 1],
    gain: [1.02, 1.0, 0.98],
    saturation: 1.08,
  },
  dusk: {
    light: 15,
    disc: 2.2,
    sun: [1, 0.44, 0.32],
    power: 5.2,
    glare: [26, 9, 4],
    fog: [0.62, 0.36, 0.45],
    fogSun: [1.3, 0.52, 0.32],
    haze: 0.006,
    ground: [0.13, 0.09, 0.09],
    sky: 1.05,
    exposure: 1.05,
    night: 0.7,
    lift: [0.006, 0.0, 0.016],
    gamma: [1, 0.99, 0.98],
    gain: [1.04, 0.98, 1.02],
    saturation: 1.12,
  },
  night: {
    light: 42,
    disc: 38,
    sun: [0.6, 0.74, 1],
    power: 0.95,
    glare: [1.6, 1.9, 2.4],
    fog: [0.026, 0.044, 0.1],
    fogSun: [0.05, 0.075, 0.14],
    haze: 0.0055,
    ground: [0.012, 0.016, 0.024],
    sky: 1.35,
    exposure: 3.1,
    night: 1,
    lift: [0.002, 0.004, 0.018],
    gamma: [0.98, 0.99, 1.02],
    gain: [0.96, 1.0, 1.08],
    saturation: 1.06,
  },
  grey: {
    light: 55,
    disc: 40,
    sun: [0.93, 0.96, 1],
    power: 2.3,
    glare: [0, 0, 0],
    fog: [0.6, 0.67, 0.76],
    fogSun: [0.7, 0.75, 0.82],
    haze: 0.0075,
    ground: [0.12, 0.14, 0.1],
    sky: 0.95,
    exposure: 0.92,
    night: 0.25,
    lift: [0, 0.002, 0.008],
    gamma: [1, 1, 1.01],
    gain: [1, 1, 1.02],
    saturation: 1.0,
  },
};

/** Sees nothing at all. */
const NOWHERE = new Frustum(...Array.from({ length: 6 }, () => new Plane(new Vector3(0, 1, 0), -1e9)));

const VERT = /* glsl */ `
varying vec3 vDir;
void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`;

const FRAG = /* glsl */ `
${COMMON}
uniform sampler2D uSkyA, uSkyB; uniform float uMix, uTurn, uNight, uEnv, uRainbow; uniform vec3 uDisc, uGlare, uGround;
varying vec3 vDir;
vec3 pano(sampler2D t, vec3 d) {
  float az = atan(d.z, d.x) - uTurn;
  vec2 uv = vec2(fract(az / 6.2831853 + .5), clamp(.5 - asin(clamp(d.y, -1., 1.)) / 3.14159265, .002, .998));
  vec3 e = textureLod(t, uv, 0.).rgb;
  if (uEnv < .5) {
    // The picture was squeezed into small squares: in soft places they are dissolved again.
    float a = hash12(gl_FragCoord.xy) * 6.2832; vec2 o = vec2(cos(a), sin(a)) * vec2(.0036, .0072), q = vec2(-o.y * .5, o.x * 2.) * .55;
    vec3 b = .25 * (textureLod(t, uv + o, 0.).rgb + textureLod(t, uv - o, 0.).rgb + textureLod(t, uv + q, 0.).rgb + textureLod(t, uv - q, 0.).rgb);
    vec3 k = smoothstep(vec3(.022), vec3(.006), abs(e - b));
    e = mix(e, b, min(k.r, min(k.g, k.b)) * .9);
  }
  e = min(e, vec3(.962));
  return e / (1. - e);
}
float star(vec2 p, float size) {
  vec2 c = floor(p), f = fract(p) - .5;
  vec2 o = (hash22(c) - .5) * .8;
  float h = hash12(c + 7.7);
  float tw = .65 + .35 * sin(uTime * (1. + h * 3.) + h * 40.);
  return step(.80, h) * smoothstep(size, 0., length(f - o)) * tw * (.25 + .75 * fract(h * 57.));
}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = uMix <= 0. ? pano(uSkyA, d) : uMix >= 1. ? pano(uSkyB, d) : mix(pano(uSkyA, d), pano(uSkyB, d), uMix);
  float up = smoothstep(-.01, .05, d.y);
  if (uEnv > .5) {
    // What things on the ground receive from below is the ground, not the clouds under the island.
    vec3 g = uGround * (2.2 + 0. * uSunColor);
    c = mix(g, c, smoothstep(-.12, .06, d.y));
    c = min(c, vec3(6.));
  } else {
    // The sea of clouds far below: its gaps are hazy valleys, not dark holes.
    float deep = smoothstep(.0, -.12, d.y);
    vec3 valley = uFogColor * vec3(.80, .72, .82);
    c = mix(c, valley, deep * .72 * smoothstep(.75, .05, dot(c, vec3(.33)) / max(dot(uFogColor, vec3(.33)), .02)));
    float m = dot(d, uDisc);
    float night = smoothstep(.55, 1., uNight);
    float clear = 1. - smoothstep(.12, .5, dot(c, vec3(.33)) * (night > 0. ? 9. : 0.));
    if (night > 0.) {
      vec3 a = abs(d);
      vec2 q = a.y > .6 ? d.xz / (1. + a.y) * 1.6 : vec2(atan(d.z, d.x), d.y * 1.2);
      float s = star(q * 38., .055) * 1.2 + star(q * 77. + 3., .075) * .5 + star(q * 17. + 9., .032) * 2.4;
      float milky = smoothstep(.5, 0., abs(dot(d, normalize(vec3(.35, .5, -.79))))) * noise2(q * 5.) * noise2(q * 11. + 4.);
      c += (vec3(.85, .92, 1.1) * s * .34 + vec3(.05, .055, .1) * milky * .5) * night * up * max(clear, 0.);
      // The moon, with its seas.
      float r = acos(clamp(m, -1., 1.)) / .042;
      if (r < 1.) {
        vec3 x = normalize(cross(uDisc, vec3(0, 1, 0))), y = cross(x, uDisc);
        vec2 p = vec2(dot(d, x), dot(d, y)) / .042;
        float seas = noise2(p * 2.1 + 3.) * .6 + noise2(p * 5. + 8.) * .4;
        float lit = sqrt(1. - r * r) * .5 + .5;
        c = mix(c, vec3(1.05, 1.08, 1.12) * (.62 + .38 * smoothstep(.35, .62, seas)) * lit * 1.1, night * smoothstep(1., .96, r));
      }
      c += vec3(.35, .45, .7) * exp(-r * .55) * .10 * night;
    }
    c += uGlare * (smoothstep(.99955, .9998, m) + pow(max(m, 0.), 900.) * .10 + pow(max(m, 0.), 90.) * .012) * up * (1. - night);
    if (uRainbow > .01) {
      float a = degrees(acos(clamp(dot(d, -normalize(vec3(uSunDir.x, uSunDir.y * .35, uSunDir.z))), -1., 1.)));
      float t = (a - 39.) / 4.5;
      if (t > 0. && t < 1.) c += (clamp(abs(fract(vec3(.72, .39, .06) + (1. - t) * .78) * 6. - 3.) - 1., 0., 1.)) * sin(t * 3.1416) * uRainbow * .34 * up;
    }
  }
  gl_FragColor = vec4(c, 1.);
}`;

const lerp3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function between(a: Mood, b: Mood, t: number): Mood {
  const out = {} as Record<string, unknown>;
  for (const k of Object.keys(a) as (keyof Mood)[]) {
    const x = a[k];
    const y = b[k];
    out[k] = typeof x === 'number' ? x + ((y as number) - x) * t : lerp3(x as RGB, y as RGB, t);
  }
  return out as Mood;
}

export class Sky {
  readonly dome: Mesh;
  readonly sun = new SunLight(0xffffff, 1);
  /** Keeps the shadows of what never moves; without it all are drawn in every picture. */
  still: Still | null = null;
  mood: Mood = MOODS.golden;
  name: MoodName = 'golden';
  private from: Mood = MOODS.golden;
  private t = 1;
  private envAt = -1;
  private pictures = new Map<string, Promise<Texture>>();
  private mat: ShaderMaterial;
  private pmrem: PMREMGenerator;
  private env: WebGLRenderTarget | null = null;
  private envScene = new Scene();

  constructor(
    private gl: WebGLRenderer,
    private scene: Scene,
    private detail: Detail,
    /** Where the sun sets, as an angle seen from above (atan2(z, x)). */
    public azimuth: number,
  ) {
    this.mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: BackSide,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        ...shared,
        uSkyA: { value: null },
        uSkyB: { value: null },
        uMix: { value: 0 },
        uTurn: { value: azimuth },
        uNight: { value: 0 },
        uEnv: { value: 0 },
        uRainbow: { value: 0 },
        uDisc: { value: new Vector3() },
        uGlare: { value: new Vector3() },
        uGround: { value: new Vector3() },
      },
    });
    this.dome = new Mesh(new SphereGeometry(10, 48, 24), this.mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 10;
    scene.add(this.dome);
    this.sun.castShadow = true;
    scene.add(this.sun);
    this.pmrem = new PMREMGenerator(gl);
  }

  /** Whether moving shadows end after some sixteen metres. */
  near = false;
  /** Lets the shadows of what never moves be kept; the second sheet of the moving ones may then stay empty. */
  keep(still: Still) {
    this.still = still;
    const { shadow } = this.sun;
    const all = shadow.getFrustum.bind(shadow);
    shadow.camera.far = 60;
    shadow.getFrustum = (sheet = 0) => (sheet && this.near ? NOWHERE : all(sheet));
  }

  private panorama(name: MoodName) {
    let p = this.pictures.get(name);
    if (!p) {
      p = picture(fileUrl('sky', name, this.detail)).then((im) => {
        const t = new Texture(im as HTMLImageElement);
        t.flipY = false;
        t.colorSpace = SRGBColorSpace;
        t.minFilter = t.magFilter = LinearFilter;
        t.generateMipmaps = false;
        t.needsUpdate = true;
        this.gl.initTexture(t);
        return t;
      });
      this.pictures.set(name, p);
    }
    return p;
  }

  set rainbow(v: number) {
    this.mat.uniforms.uRainbow.value = v;
  }

  async set(name: MoodName, at_once = false) {
    const picture_ = await this.panorama(name);
    const u = this.mat.uniforms;
    if (at_once || !u.uSkyA.value) {
      this.from = this.mood = MOODS[name];
      u.uSkyA.value = u.uSkyB.value = picture_;
      this.t = 1;
    } else if (name !== this.name) {
      // Whatever was fully shown becomes the starting point.
      if (this.t >= 0.5) u.uSkyA.value = u.uSkyB.value;
      this.from = this.mood;
      u.uSkyB.value = picture_;
      this.t = 0;
    }
    this.name = name;
    this.envAt = -1;
    this.apply();
  }

  update(dt: number) {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / 3.5);
      this.apply();
    } else this.still?.show(shared.uSunDir.value);
  }

  private apply() {
    const s = this.t * this.t * (3 - 2 * this.t);
    const m = this.t >= 1 ? MOODS[this.name] : between(this.from, MOODS[this.name], s);
    this.mood = m;
    const u = this.mat.uniforms;
    u.uMix.value = s;
    u.uNight.value = m.night;
    const dir = (deg: number, v: Vector3) => {
      const e = (deg * Math.PI) / 180;
      return v.set(Math.cos(e) * Math.cos(this.azimuth), Math.sin(e), Math.cos(e) * Math.sin(this.azimuth));
    };
    dir(m.light, shared.uSunDir.value);
    dir(m.disc, u.uDisc.value as Vector3);
    if (this.still) this.still.show(shared.uSunDir.value);
    else {
      shared.uStillOn.value.x = 0;
      // Never the picture of another canvas.
      shared.uStill.value = null;
    }
    (u.uGlare.value as Vector3).fromArray(m.glare);
    (u.uGround.value as Vector3).fromArray(m.ground);
    this.sun.position.copy(shared.uSunDir.value).multiplyScalar(100);
    this.sun.color.setRGB(...m.sun);
    this.sun.intensity = m.power;
    shared.uSunColor.value.setRGB(m.sun[0] * m.power, m.sun[1] * m.power, m.sun[2] * m.power);
    shared.uFogColor.value.setRGB(...m.fog);
    shared.uFogSun.value.setRGB(...m.fogSun);
    shared.uFog.value.x = m.haze;
    shared.uGlow.value = Math.min(1, Math.max(0, (m.night - 0.05) * 1.6));
    this.plain(m);
    // The light from all around is measured again a few times during a change.
    const step = Math.floor(s * 6);
    if (step !== this.envAt) {
      this.envAt = step;
      this.measure(m);
    }
  }

  private measure(m: Mood) {
    const u = this.mat.uniforms;
    if (!u.uSkyA.value) return;
    u.uEnv.value = 1;
    this.scene.remove(this.dome);
    this.envScene.add(this.dome);
    const old = this.env;
    this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
    this.envScene.remove(this.dome);
    this.scene.add(this.dome);
    u.uEnv.value = 0;
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = m.sky;
    old?.dispose();
  }

  /** A plain two-colour version for grass and particles. */
  private plain(m: Mood) {
    const k = m.sky;
    const g = m.ground;
    shared.uSkyDown.value.setRGB(g[0] * 2.2 * k, g[1] * 2.2 * k, g[2] * 2.2 * k);
    const up: Record<MoodName, RGB> = { golden: [0.19, 0.2, 0.27], day: [0.17, 0.29, 0.52], dusk: [0.17, 0.16, 0.26], night: [0.006, 0.012, 0.031], grey: [0.31, 0.36, 0.45] };
    const c = up[this.name];
    shared.uSkyUp.value.copy(new Color(c[0] * k, c[1] * k, c[2] * k));
  }

  /** Takes the light back after another place was shown: these numbers are shared by all. */
  again() {
    this.apply();
  }

  dispose() {
    this.pmrem.dispose();
    this.env?.dispose();
    this.sun.dispose();
    this.still?.dispose();
    this.dome.geometry.dispose();
    this.mat.dispose();
    for (const p of this.pictures.values()) void p.then((t) => t.dispose());
  }
}
