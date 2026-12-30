import {
  Color,
  DataArrayTexture,
  DoubleSide,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshDepthMaterial,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { fileUrl, type Detail } from './files';
import { grab } from './store';
import { COMMON, FOG, LIGHTS, share, withShadows } from './gl';
import layerList from './layers.json';

/**
 * The materials of the world. Twenty-four drawn surfaces live in two stacks of
 * pictures (colour, and relief with roughness); every vertex says which one it
 * wears, so a whole building is one draw. Moss, rain and snow lie on top.
 */
export const LAYERS = layerList.layers;
export const LAYER = Object.fromEntries(LAYERS.map((l, i) => [l.name, i])) as Record<string, number>;
const COUNT = LAYERS.length;

export type Uniforms = Record<string, IUniform>;

export async function picture(url: string): Promise<ImageBitmap | HTMLImageElement> {
  const r = await grab(url);
  if (!r.ok) throw new Error('not_found');
  const local = URL.createObjectURL(await r.blob());
  const im = new Image();
  im.decoding = 'async';
  im.src = local;
  try {
    await im.decode();
  } finally {
    URL.revokeObjectURL(local);
  }
  return im;
}

export class Surfaces {
  readonly albedo: DataArrayTexture;
  readonly relief: DataArrayTexture;
  readonly uniforms: Uniforms;
  private have = new Set<string>();

  constructor(
    private gl: WebGLRenderer,
    readonly detail: Detail,
  ) {
    const size = detail === 'hi' ? 1024 : 512;
    const make = (color: boolean) => {
      const t = new DataArrayTexture(null, size, size, COUNT);
      t.format = RGBAFormat;
      t.type = UnsignedByteType;
      t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
      t.wrapS = t.wrapT = RepeatWrapping;
      t.minFilter = LinearMipmapLinearFilter;
      t.magFilter = LinearFilter;
      t.anisotropy = Math.min(detail === 'hi' ? 8 : 4, gl.capabilities.getMaxAnisotropy());
      t.generateMipmaps = true;
      // Only the room is made here: the pictures arrive one by one.
      t.source.dataReady = false;
      t.needsUpdate = true;
      gl.initTexture(t);
      t.generateMipmaps = false;
      return t;
    };
    this.albedo = make(true);
    this.relief = make(false);
    this.uniforms = { uAlb: { value: this.albedo }, uRel: { value: this.relief }, uInv: { value: LAYERS.map((l) => 1 / l.size) } };
  }

  /** Brings in the surfaces a place needs. `step` hears about each picture. */
  async load(names: readonly string[], step: () => void = () => undefined) {
    const todo = names.filter((n) => !this.have.has(n));
    const at = new Vector3();
    await Promise.all(
      todo.flatMap((name) =>
        (['a', 'n'] as const).map(async (k) => {
          const image = await picture(fileUrl('tex', `${name}_${k}`, this.detail));
          const src = new Texture(image as HTMLImageElement);
          src.flipY = false;
          at.set(0, 0, LAYER[name]);
          this.gl.copyTextureToTexture(src, k === 'a' ? this.albedo : this.relief, null, at);
          src.dispose();
          step();
        }),
      ),
    );
    if (!todo.length) return;
    todo.forEach((n) => this.have.add(n));
    const c = this.gl.getContext() as WebGL2RenderingContext;
    for (const t of [this.albedo, this.relief]) {
      const p = this.gl.properties.get(t) as { __webglTexture: WebGLTexture };
      c.bindTexture(c.TEXTURE_2D_ARRAY, p.__webglTexture);
      c.generateMipmap(c.TEXTURE_2D_ARRAY);
    }
    this.gl.resetState();
  }

  dispose() {
    this.albedo.dispose();
    this.relief.dispose();
  }
}

export const SAMPLE = /* glsl */ `
uniform highp sampler2DArray uAlb, uRel;
vec3 bend(vec3 n, vec3 p, vec2 uv, vec2 m, float face) {
  // The relief's slope, laid on the surface without stored tangents.
  vec3 a = dFdx(p), b = dFdy(p);
  vec2 s = dFdx(uv), t = dFdy(uv);
  vec3 bp = cross(b, n), ap = cross(n, a);
  vec3 T = bp * s.x + ap * t.x, B = bp * s.y + ap * t.y;
  float d = max(dot(T, T), dot(B, B));
  float k = d == 0. ? 0. : face / sqrt(d);
  return normalize(T * (m.x * k) + B * (m.y * k) + n * sqrt(max(1. - dot(m, m), .04)));
}
`;

type SurfaceOptions = MeshStandardMaterialParameters & {
  /** Outside: moss and snow settle, rain wets. */
  outside?: boolean;
  /** Skin, wool and cloth of people and animals. */
  person?: boolean;
  /** Extra uniforms and code, for the special cases. */
  extra?: { uniforms?: Uniforms; vertexHead?: string; vertex?: string; fragmentHead?: string; color?: string; after?: string; key: string };
};

/**
 * Geometry carries: uv in metres, `aMat` (surface, roughness 128 = as drawn,
 * metal, light) and `aTint` (colour, shade in the corners).
 */
export function surfaceMaterial(s: Surfaces, { outside = false, person = false, extra, ...params }: SurfaceOptions = {}) {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 1, ...params });
  m.onBeforeCompile = (sh) => {
    share(sh.uniforms);
    Object.assign(sh.uniforms, s.uniforms, extra?.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aMat; attribute vec4 aTint; attribute vec2 uv0;
        uniform float uInv[${COUNT}];
        varying vec2 vSurf; varying vec3 vWorld; varying vec4 vTint; varying vec3 vMat; flat out float vLayer;
        ${extra?.vertexHead ?? ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `${extra?.vertex ?? ''}
        #include <project_vertex>
        int li = int(aMat.x + .5);
        vLayer = float(li); vSurf = uv0 * uInv[li]; vTint = vec4(aTint.rgb * aTint.rgb, aTint.a); vMat = aMat.yzw / vec3(128., 255., 255.);
        { vec4 w = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            w = instanceMatrix * w;
          #endif
          vWorld = (modelMatrix * w).xyz; }`,
      );
    sh.fragmentShader = withShadows(sh.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
        ${COMMON}${FOG}${LIGHTS}${SAMPLE}
        varying vec2 vSurf; varying vec3 vWorld; varying vec4 vTint; varying vec3 vMat; flat in float vLayer;
        float sRough, sMetal, sShade, sSheen = 1.; vec2 sSlope;
        ${person ? 'vec3 strand;' : ''}
        ${extra?.fragmentHead ?? ''}`,
      )
      .replace(
        '#include <map_fragment>',
        `
        vec4 alb = texture(uAlb, vec3(vSurf, vLayer));
        vec4 rel = texture(uRel, vec3(vSurf, vLayer));
        sSlope = rel.xy * 2. - 1.;
        sRough = rel.z; sMetal = vMat.y; sShade = vTint.a;
        // Large soft stains keep long walls from repeating.
        ${
          person
            ? ''
            : `float broad = noise2(vWorld.xz * .55 + vWorld.y * .37) * .6 + noise2(vWorld.xz * 1.7 - vWorld.y * 1.3) * .4;
        alb.rgb *= .86 + .28 * broad;`
        }
        diffuseColor.rgb *= ${person ? '(abs(vMat.z * 255. - 2.) < .5 ? vec3(.72 + .5 * noise2(vec2(vSurf.x * 150., vSurf.y * 2.3)) * noise2(vec2(vSurf.x * 61., vSurf.y * 1.1 + 7.)) * 1.6) : alb.rgb)' : 'alb.rgb'} * vTint.rgb;
        ${
          person
            ? `{
          float kind = vMat.z * 255.;
          vec2 q = vSurf * ${LAYERS[LAYER.denim].size.toFixed(3)} / .030; q.x += step(1., mod(q.y, 2.)) * .5;
          vec2 c = fract(q) - .5; float w = fwidth(q.y) + .02;
          if (abs(kind - 3.) < .5) diffuseColor.rgb = mix(diffuseColor.rgb, alb.rgb * vec3(.80, .74, .66), 1. - smoothstep(.15 - w, .15 + w, length(c)));
          float y = vSurf.y * ${LAYERS[LAYER.knit].size.toFixed(3)} / .052; float v = fwidth(y) + .01;
          if (abs(kind - 4.) < .5) diffuseColor.rgb = mix(diffuseColor.rgb, alb.rgb * vec3(.80, .74, .66), smoothstep(.30 - v, .30 + v, abs(fract(y) - .5)));
        }`
            : ''
        }
        ${extra?.color ?? ''}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * sRough * vMat.x, .045, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * sMetal;')
      .replace(
        '#include <normal_fragment_maps>',
        `
        ${
          person
            ? `{ vec3 a = dFdx(-vViewPosition), b = dFdy(-vViewPosition); vec2 s = dFdx(vSurf), t = dFdy(vSurf);
          vec3 v = cross(b, normal) * s.y + cross(normal, a) * t.y; strand = v / max(length(v), 1e-9);
          if (abs(vMat.z * 255. - 2.) < .5) sSlope *= .35; }`
            : ''
        }
        #ifdef DOUBLE_SIDED
          normal = bend(normal, -vViewPosition, vSurf, sSlope, faceDirection);
        #else
          normal = bend(normal, -vViewPosition, vSurf, sSlope, 1.);
        #endif
        ${
          outside
            ? `{
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          vec3 gn = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
          float open = smoothstep(.25, .8, sShade);
          float grain = noise2(vWorld.xz * 5.3 + vWorld.y * 3.1) * .55 + noise2(vWorld.xz * 17. + vWorld.y * 11.) * .45;
          if (uMoss > .01 && sMetal < .5) {
            float g = smoothstep(.52, .86, gn.y * .55 + (1. - sShade) * .5 + grain * .55 - .22) * uMoss * step(.5, 1. - vMat.z);
            if (g > .01) {
              vec3 q = vec3(vWorld.xz * 1.1 + vWorld.y * .7, ${LAYER.moss.toFixed(1)});
              diffuseColor.rgb = mix(diffuseColor.rgb, textureLod(uAlb, q, 1.5).rgb, g * .85);
              roughnessFactor = mix(roughnessFactor, .95, g);
            }
          }
          if (uWet > .01) {
            float w = uWet * open;
            diffuseColor.rgb *= 1. - .42 * w * (1. - sMetal);
            roughnessFactor = mix(roughnessFactor, roughnessFactor * .35 + .04, w * (.55 + .45 * smoothstep(.2, .8, gn.y)));
          }
          if (uSnow > .01) {
            float g = smoothstep(.0, .24, (wn.y * .5 + gn.y * .5) - .50 + (grain - .5) * .5 + (uSnow - 1.) * .62) * open * step(.5, abs(vMat.z * 255. - 2.)); // swept places carry a tiny glow
            if (g > .004) {
              vec3 q = vec3(vWorld.xz * .42, ${LAYER.snow.toFixed(1)});
              diffuseColor.rgb = mix(diffuseColor.rgb, textureLod(uAlb, q, .5).rgb * .92, g);
              roughnessFactor = mix(roughnessFactor, .62, g);
              metalnessFactor *= 1. - g;
              normal = normalize(mix(normal, nonPerturbedNormal, g * .8));
            }
          }
        }`
            : ''
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          reflectedLight.directDiffuse += lampLight(vWorld, wn) * material.diffuseColor * sShade;
          totalEmissiveRadiance += diffuseColor.rgb * ${person ? 'step(.9, vMat.z) * 4.' : 'vMat.z * max(uGlow, step(.95, vMat.z) * .45) * 9.'}; // flames and bulbs never go out
          ${
            person
              ? `
          // Fuzz of wool and felt, and light that travels through skin.
          float nv = saturate(dot(geometryNormal, geometryViewDir));
          float nl = dot(geometryNormal, directLight.direction);
          bool hair = abs(vMat.z * 255. - 2.) < .5;
          bool skin = vLayer > ${(LAYER.skin - 0.5).toFixed(1)} && vLayer < ${(LAYER.skin + 0.5).toFixed(1)};
          bool cloth = vLayer > ${(LAYER.denim - 0.5).toFixed(1)} && vLayer < ${(LAYER.felt + 0.5).toFixed(1)};
          if (skin) {
            float w = smoothstep(-.45, .55, nl) - saturate(nl);
            reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1., .42, .26) * max(w, 0.) * .30;
            float through = pow(saturate(dot(geometryViewDir, -directLight.direction)), 3.) * (1. - nv);
            reflectedLight.directDiffuse += directLight.color * vec3(.9, .22, .12) * diffuseColor.r * through * .22;
          }
          if (hair) {
            // Two highlights that run across the strands.
            float jit = (noise2(vec2(vSurf.x * 95., vSurf.y * 1.7)) - .5) * .34 + sSlope.x * .10;
            vec3 h1 = normalize(directLight.direction + geometryViewDir);
            float d1 = dot(normalize(strand + geometryNormal * (jit - .06)), h1), d2 = dot(normalize(strand + geometryNormal * (jit + .16)), h1);
            float lit = smoothstep(-.35, .5, nl);
            reflectedLight.directSpecular += directLight.color * lit * (.050 * pow(max(1. - d1 * d1, 0.), 60.) + (diffuseColor.rgb * .9 + .012) * .30 * pow(max(1. - d2 * d2, 0.), 16.)) * sShade;
            float rim = pow(1. - nv, 3.) * saturate(dot(geometryViewDir, -directLight.direction) * .7 + .3);
            reflectedLight.directDiffuse += directLight.color * (diffuseColor.rgb * 1.6 + .02) * rim * .5;
          }
          if (cloth && !hair) {
            float f = pow(1. - nv, 2.6);
            float back = saturate(dot(geometryViewDir, -directLight.direction) * .6 + .4);
            reflectedLight.directDiffuse += directLight.color * (diffuseColor.rgb * .8 + .06) * f * (saturate(nl + .55) * .24 + back * .16);
            reflectedLight.indirectDiffuse += uSkyUp * (diffuseColor.rgb * .8 + .05) * f * .30;
          }`
              : ''
          }
          ${extra?.after ?? ''}
        }`,
      )
      .replace(
        '#include <aomap_fragment>',
        `
        reflectedLight.indirectDiffuse *= sShade;
        reflectedLight.directSpecular *= sSheen; reflectedLight.indirectSpecular *= sSheen;
        reflectedLight.directDiffuse *= mix(1., sShade, .28);
        reflectedLight.indirectSpecular *= saturate(pow(saturate(dot(geometryNormal, geometryViewDir)) + sShade, exp2(-16. * material.roughness - 1.)) - 1. + sShade) * mix(sShade, 1., .25);`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight = worldFog(outgoingLight, vWorld);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `surface${outside ? 1 : 0}${person ? 1 : 0}${extra?.key ?? ''}`;
  return m;
}

type LeafOptions = { map: Texture; relief: Texture; side?: typeof DoubleSide; extraKey?: string; instanced?: boolean };
export const uSeason = { value: new Color(1, 1, 1) };
export const uBare = { value: 0 };
export const uTurn = { value: 0 };

/**
 * Leaves and flowers: cut-out cards that let the light through and move with
 * the wind. `aLeaf` holds (sway, phase, seasonal 0..1, shade).
 */
export function leafMaterial(s: Surfaces, { map, relief }: LeafOptions) {
  const m = new MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: DoubleSide, alphaTest: 0.5 });
  m.alphaToCoverage = true;
  m.onBeforeCompile = (sh) => {
    share(sh.uniforms);
    Object.assign(sh.uniforms, s.uniforms, { uLeaf: { value: map }, uLeafN: { value: relief }, uSeason, uBare, uTurn });
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aLeaf; attribute vec2 uv0; attribute vec4 aTint;
        uniform float uTime; uniform vec4 uWind;
        varying vec2 vCard; varying vec3 vWorld; varying vec4 vLeaf; varying vec3 vTint;`,
      )
      .replace(
        '#include <project_vertex>',
        `
        vCard = uv0; vLeaf = aLeaf; vTint = aTint.rgb * aTint.rgb;
        vec4 w = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        w = modelMatrix * w;
        #ifdef USE_INSTANCING_COLOR
          vTint *= instanceColor;
        #endif
        float gust = sin(uTime * .7 + w.x * .11 + w.z * .13) * .5 + .5;
        float ph = aLeaf.y * 6.283 + w.x * .5 + w.z * .4;
        float sway = aLeaf.x * uWind.z * (.35 + .65 * gust);
        w.xz += uWind.xy * sway * (.055 + .06 * sin(uTime * 1.7 + ph));
        w.y += sway * .03 * sin(uTime * 2.3 + ph * 1.7);
        w.xyz += transformedNormal * 0. + vec3(sin(uTime * 5.1 + ph * 3.), cos(uTime * 4.3 + ph * 2.), sin(uTime * 4.7 + ph * 5.)) * sway * .012;
        vWorld = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;`,
      )
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = w;');
    sh.fragmentShader = withShadows(sh.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
        ${COMMON}${FOG}${LIGHTS}${SAMPLE}
        uniform sampler2D uLeaf, uLeafN; uniform vec3 uSeason; uniform float uBare, uTurn;
        varying vec2 vCard; varying vec3 vWorld; varying vec4 vLeaf; varying vec3 vTint;
        float seen(vec3 p) {
          vec3 b = uSee.xyz - cameraPosition, q = p - cameraPosition;
          float l = length(b), t = dot(q, b / l);
          return mix(1., smoothstep(.5, 1.15, length(q - b / l * t)), uSee.w * (1. - smoothstep(l - 1., l - .35, t)));
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `
        vec4 lf = texture2D(uLeaf, vCard);
        // Far away the cut-out would thin out: keep its area.
        vec2 dl = vCard * vec2(textureSize(uLeaf, 0));
        float lod = max(0., .5 * log2(max(dot(dFdx(dl), dFdx(dl)), dot(dFdy(dl), dFdy(dl)))));
        float al = lf.a * (1. + lod * .22);
        float who = hash12(floor(vWorld.xz * 2.3) + floor(vLeaf.y * 97.));
        al *= step(uBare * vLeaf.z, who + .001);
        diffuseColor.rgb = lf.rgb * vTint;
        // Autumn turns leaf by leaf.
        float turn = smoothstep(who - .25, who + .25, uTurn * 1.5 - .25) * vLeaf.z;
        float lum = dot(diffuseColor.rgb, vec3(.3, .6, .1));
        diffuseColor.rgb = mix(diffuseColor.rgb, lum * uSeason * mix(vec3(1.25, 1.05, .8), vec3(1., .72, .6), hash12(vec2(vLeaf.y * 41., 3.))), turn);
        diffuseColor.a = al;`,
      )
      .replace(
        '#include <alphatest_fragment>',
        'diffuseColor.a = saturate((diffuseColor.a - .5) / max(fwidth(diffuseColor.a), 1e-4) + .5); if (diffuseColor.a < .05 || (uSee.w > 0. && seen(vWorld) <= hash12(gl_FragCoord.xy))) discard;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
        normal = normalize(vNormal);
        vec3 ln = texture2D(uLeafN, vCard).xyz;
        normal = bend(normal, -vViewPosition, vCard, (ln.xy * 2. - 1.) * .75, 1.);
        if (uSnow > .01) {
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          float g = smoothstep(.15, .7, wn.y + (noise2(vWorld.xz * 9.) - .5) * .8 + (uSnow - 1.) * .8) * vLeaf.w;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .97), g * .9);
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float back = pow(saturate(dot(geometryViewDir, -directLight.direction)), 5.);
          float nl = dot(geometryNormal, directLight.direction);
          vec3 thin = pow(diffuseColor.rgb, vec3(.8)) * vec3(1.05, 1.1, .62);
          reflectedLight.directDiffuse += directLight.color * thin * (saturate(-nl * .7 + .3) * .16 + back * .42) * mix(.5, 1., vLeaf.w);
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          reflectedLight.directDiffuse += lampLight(vWorld, wn) * diffuseColor.rgb;
        }`,
      )
      .replace(
        '#include <aomap_fragment>',
        `
        float shade = vLeaf.w * mix(.75, 1., ln.z);
        reflectedLight.indirectDiffuse *= shade * 1.05;
        reflectedLight.directDiffuse *= mix(.55, 1., vLeaf.w);
        reflectedLight.indirectSpecular *= shade * .45;
        reflectedLight.directSpecular *= .6;`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight = worldFog(outgoingLight, vWorld);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'leaf';
  return m;
}

/** The same cut-outs, moving the same way, for the shadows. */
export function leafDepth(map: Texture) {
  const m = new MeshDepthMaterial({ side: DoubleSide });
  m.onBeforeCompile = (sh) => {
    share(sh.uniforms);
    Object.assign(sh.uniforms, { uLeaf: { value: map }, uBare });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aLeaf; attribute vec2 uv0; uniform float uTime; uniform vec4 uWind; varying vec2 vCard; varying vec4 vLeaf; varying vec2 vXz;')
      .replace(
        '#include <project_vertex>',
        `vCard = uv0; vLeaf = aLeaf;
        vec4 w = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        w = modelMatrix * w; vXz = w.xz;
        float gust = sin(uTime * .7 + w.x * .11 + w.z * .13) * .5 + .5, ph = aLeaf.y * 6.283 + w.x * .5 + w.z * .4, sway = aLeaf.x * uWind.z * (.35 + .65 * gust);
        w.xz += uWind.xy * sway * (.055 + .06 * sin(uTime * 1.7 + ph));
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}uniform sampler2D uLeaf; uniform float uBare; varying vec2 vCard; varying vec4 vLeaf; varying vec2 vXz;`)
      .replace('#include <map_fragment>', 'if (texture2D(uLeaf, vCard).a < .5 || hash12(floor(vXz * 2.3) + floor(vLeaf.y * 97.)) + .001 < uBare * vLeaf.z) discard;');
  };
  m.customProgramCacheKey = () => 'leafdepth';
  return m;
}
