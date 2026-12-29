import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import { COMMON, FOG, shared } from '../engine/gl';

/** Small clouds in fixed places: white ones left behind by a plane, dark ones with lightning inside. */
export class Puffs extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private readonly at: InstancedBufferAttribute;
  private readonly how: InstancedBufferAttribute;
  private n = 0;

  constructor(private readonly max: number) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = () => {
      const a = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    const [at, how] = [attr(), attr()];
    g.setAttribute('aAt', at);
    g.setAttribute('aHow', how);
    g.instanceCount = 0;
    super(
      g,
      new ShaderMaterial({
        vertexShader: /* glsl */ `
          ${COMMON}
          attribute vec4 aAt, aHow; varying vec2 vP; varying vec4 vHow; varying vec3 vWorld; varying float vNear;
          void main() {
            float s = aHow.y;
            vec3 p = aAt.xyz + vec3(sin(uTime * .9 + s * 30.), cos(uTime * .7 + s * 50.), sin(uTime * .8 + s * 70.)) * .14 * aAt.w;
            float a = s * 6.28 + uTime * (s - .5) * .5;
            vP = position.xy; vHow = aHow; vWorld = p;
            vec4 mv = viewMatrix * vec4(p, 1.);
            mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * aAt.w;
            vNear = smoothstep(.6, 5., -mv.z);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          ${COMMON}${FOG}
          varying vec2 vP; varying vec4 vHow; varying vec3 vWorld; varying float vNear;
          float puff(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * noise2(p); p = p * 2.1 + 9.3; a *= .5; } return s; }
          void main() {
            float r = length(vP); vec2 q = vP * 1.35 + vHow.y * 47.;
            float n = puff(q + uTime * .05);
            float d = smoothstep(1., .1, r) * 1.2 + (n - .5) * 1.3 - .34;
            float a = smoothstep(.0, .5, d) * vHow.z * vNear;
            if (a < .004) discard;
            vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            float lit = clamp(.5 + (n - puff(q + vec2(dot(uSunDir, right), dot(uSunDir, up)) * .2 + uTime * .05)) * 2.6 + vP.y * .3, 0., 1.);
            vec3 c = mix(vec3(1.), vec3(.20, .17, .27), vHow.x) * (uSkyUp * 1.7 + uFogColor * .2 + uSunColor * lit * .10);
            // Lightning somewhere inside, now and then.
            float f = pow(noise2(vec2(uTime * 5.5 + vHow.w * 40., vHow.w * 9.)), 9.) * 26. * vHow.x;
            c += vec3(.75, .72, 1.) * f * smoothstep(.2, .8, n) * smoothstep(1., .0, r);
            gl_FragColor = vec4(worldFog(c, vWorld) * a, a);
          }`,
        uniforms: { ...shared },
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    [this.at, this.how] = [at, how];
    this.frustumCulled = false;
    this.renderOrder = 17;
  }
  begin() {
    this.n = 0;
  }
  /** `dark`: 0 white, 1 a thunder cloud; `on`: how much of it is there. */
  puff(x: number, y: number, z: number, r: number, dark: number, on: number, seed: number, parts = 9) {
    for (let i = 0; i < parts && this.n < this.max; i++) {
      const k = (Math.sin((seed + i) * 127.1) * 43758.5453) % 1;
      const [a, h] = [i * 2.4 + seed, (((i * 0.618 + Math.abs(k)) % 1) - 0.5) * 1.1];
      const w = i ? 0.62 * r * Math.sqrt(1 - h * h) : 0;
      this.at.setXYZW(this.n, x + Math.cos(a) * w, y + h * r * 0.7 * (i ? 1 : 0), z + Math.sin(a) * w, r * (i ? 0.62 + 0.3 * Math.abs(k) : 0.95) * (0.4 + 0.6 * on));
      this.how.setXYZW(this.n++, dark, Math.abs(k), on, seed % 1);
    }
  }
  end() {
    this.geometry.instanceCount = this.n;
    this.at.needsUpdate = this.how.needsUpdate = true;
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
