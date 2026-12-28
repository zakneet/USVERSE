import { type Surfaces, surfaceMaterial } from './surfaces';

/** How many layers of fur each kind of device draws. */
export const SHELLS = [3, 5, 9, 14] as const;
export const FUR_LENGTH = 0.036;

/** Fur: the same skin drawn again and again a little further out, thinner every time. */
export function furMaterial(s: Surfaces, shells: number) {
  return surfaceMaterial(s, {
    person: true,
    extra: {
      key: 'fur',
      uniforms: { uShells: { value: shells }, uFurLength: { value: FUR_LENGTH } },
      vertexHead: 'attribute float aFur; uniform float uShells, uFurLength; varying float vShell; varying vec2 vTuft;',
      vertex: /* glsl */ `
        vShell = (float(gl_InstanceID) + 1.) / uShells; vTuft = uv0;
        transformed += (normalize(objectNormal) * vShell + vec3(0., -.22, -.38) * vShell * vShell) * aFur * uFurLength;`,
      fragmentHead: 'varying float vShell; varying vec2 vTuft;',
      color: /* glsl */ `
        {
          // Tufts never get smaller than two dots of the screen, so they do not flicker from afar.
          vec2 q = vTuft * 390.; float far = max(length(dFdx(q)), length(dFdy(q))) * 1.7;
          q *= exp2(-ceil(max(0., log2(max(far, 1e-3)))));
          vec2 c = floor(q); float h = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453);
          vec2 j = (vec2(fract(h * 91.7), fract(h * 47.3)) - .5) * .8;
          float d = length(fract(q) - .5 - j), tall = .34 + .66 * fract(h * 13.7);
          if (d > mix(.74, .95, smoothstep(.5, 2.4, far)) * (1. - vShell / (tall * 1.04))) discard;
          // Seen from afar it calms down, or it would sparkle.
          float calm = smoothstep(.5, 2.4, far);
          diffuseColor.rgb *= mix(mix(.60, .90, calm), mix(1.16, 1.02, calm), vShell) * (1. + (h - .5) * mix(.28, .08, calm));
          sShade *= mix(mix(.62, .92, calm), 1., vShell);
        }`,
    },
  });
}
