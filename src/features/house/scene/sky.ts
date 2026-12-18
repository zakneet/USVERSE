import {
  BackSide,
  CircleGeometry,
  Color,
  CubeCamera,
  Float32BufferAttribute,
  HalfFloatType,
  type Material,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  type ShaderMaterial,
  SphereGeometry,
  type Texture,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
} from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { sunDirection, type LightingSpec } from './lighting';

type Atmosphere = NonNullable<LightingSpec['atmosphere']>;

/**
 * Physically based sky (Rayleigh and Mie scattering, with clouds) lit by the
 * preset's sun. `brightness` scales its output so it sits with the scene's
 * exposure instead of washing everything out.
 */
export function makeSky(spec: LightingSpec, atm: Atmosphere, scale: number): Sky {
  const sky = new Sky();
  sky.scale.setScalar(scale);
  const m = sky.material as ShaderMaterial;
  m.fragmentShader = m.fragmentShader
    .replace('uniform float time;', 'uniform float time;\n\t\tuniform float uBrightness;')
    .replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * uBrightness, 1.0 );');
  const u = m.uniforms;
  u.uBrightness = { value: atm.brightness };
  u.turbidity.value = atm.turbidity;
  u.rayleigh.value = atm.rayleigh;
  u.mieCoefficient.value = atm.mie;
  u.mieDirectionalG.value = atm.mieG;
  u.cloudCoverage.value = atm.clouds;
  u.cloudDensity.value = 0.45;
  u.cloudElevation.value = 0.55;
  u.showSunDisc.value = spec.sunElevation < 20 ? 1 : 0;
  const [x, y, z] = sunDirection(spec);
  u.sunPosition.value.set(x, y, z);
  m.fog = false;
  return sky;
}

/** The sky and a neutral ground (kept neutral, or it tints every ceiling): what reflections and the photo render see around the house. */
function backdrop(spec: LightingSpec, atm: Atmosphere | null): Scene {
  const scene = new Scene();
  if (atm) {
    const sky = makeSky(spec, atm, 50);
    (sky.material as ShaderMaterial).uniforms.showSunDisc.value = 0;
    scene.add(sky);
  } else {
    const g = new SphereGeometry(50, 24, 16);
    const top = new Color(spec.bgTop);
    const hor = new Color(spec.bgHorizon);
    const pos = g.getAttribute('position');
    const colors: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const c = hor.clone().lerp(top, Math.pow(Math.max(0, Math.min(1, pos.getY(i) / 50)), 0.6));
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    scene.add(new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide })));
  }
  const ground = new Mesh(new CircleGeometry(40, 32), new MeshBasicMaterial({ color: new Color(spec.ground).lerp(new Color('#D9D5CE'), 0.65) }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1;
  scene.add(ground);
  return scene;
}

function disposeScene(scene: Scene) {
  scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    (m.material as Material).dispose();
  });
}

/** Prefiltered environment map of the sky, so glass, water, metal and polished stone reflect what is around them. */
export function skyEnvironment(gl: WebGLRenderer, spec: LightingSpec, atm: Atmosphere): Texture {
  const scene = backdrop(spec, atm);
  const pmrem = new PMREMGenerator(gl);
  const env = pmrem.fromScene(scene, 0.02, 0.1, 100).texture;
  pmrem.dispose();
  disposeScene(scene);
  return env;
}

/** The same backdrop as a cube map, for the photo render (it lights the scene and shows behind it). */
export function skyCube(gl: WebGLRenderer, spec: LightingSpec, atm: Atmosphere | null): WebGLCubeRenderTarget {
  const scene = backdrop(spec, atm);
  const target = new WebGLCubeRenderTarget(512, { type: HalfFloatType });
  new CubeCamera(0.1, 100, target).update(gl, scene);
  disposeScene(scene);
  return target;
}
