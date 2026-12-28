import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import { shared } from './gl';

/** Little round signs that float over a place: how far something is, that it is ready, or that it burns. */
export type GaugeKind = 'work' | 'bake' | 'ready' | 'warn' | 'point';
const KINDS: GaugeKind[] = ['work', 'bake', 'ready', 'warn', 'point'];

const VERT = /* glsl */ `
attribute vec4 aAt; attribute vec3 aLook; varying vec2 vP; varying vec3 vLook; uniform float uTime;
void main() {
  vP = position.xy * 1.15; vLook = aLook;
  vec4 mv = viewMatrix * vec4(aAt.xyz, 1.);
  float s = aAt.w * (aLook.x > 2.5 && aLook.x < 3.5 ? 1. + .16 * abs(sin(uTime * 7.)) : 1.);
  if (aLook.x > 3.5) mv.y += .05 * sin(uTime * 4.);
  mv.xy += position.xy * s * .5 * 1.15;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
varying vec2 vP; varying vec3 vLook;
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
void main() {
  float r = length(vP), w = fwidth(r) * 1.2; int k = int(vLook.x + .5);
  vec3 dark = vec3(.035, .018, .028), col = dark; float a = 0.;
  if (k == 4) {
    // A small arrow that points down at the place.
    vec2 p = vec2(abs(vP.x), vP.y);
    float d = max(p.x * .8 + (-p.y) * .62 - .30, p.y - .42);
a = smoothstep(.13 + w, .13 - w, d); col = mix(vec3(1.), mix(vec3(.62, .02, .12), vec3(.95, .10, .22), smoothstep(-.30, .40, vP.y)), smoothstep(w, -w, d));
  } else {
    a = smoothstep(1. + w, 1. - w, r) * .9;
    float ring = smoothstep(.66 - w, .66 + w, r) * smoothstep(.92 + w, .92 - w, r);
    float ang = fract(atan(vP.x, vP.y) / 6.28318 + 1.);
    float on = step(ang, vLook.y);
    vec3 hue = k == 0 ? vec3(1.1, .72, .26) : k == 1 ? vec3(1.2, .34, .08) : k == 2 ? vec3(.22, .85, .25) : vec3(1.3, .10, .06);
    if (k >= 2) { on = 1.; }
    col = mix(col, mix(vec3(.16, .11, .12), hue, on), ring);
    float g = 1.;
    if (k == 2) g = min(seg(vP, vec2(-.30, .0), vec2(-.08, -.24)), seg(vP, vec2(-.08, -.24), vec2(.32, .26))) - .085;
    else if (k == 3) g = min(seg(vP, vec2(0., .36), vec2(0., -.02)) - .095, length(vP - vec2(0., -.33)) - .105);
    else if (k == 1) { vec2 q = vP + vec2(0., .08); float b = length(q * vec2(1., .86)) - .26; float tip = seg(q, vec2(0., .1), vec2(.05, .46)) - .16 * (1. - clamp(q.y * 2., 0., .8)); g = min(b, tip); }
    else { vec2 q = mat2(.707, .707, -.707, .707) * vP; g = min(max(abs(q.x) - .10, abs(q.y - .10) - .30), max(abs(q.x) - .055, abs(q.y + .30) - .16)); }
    vec3 ink = k == 0 ? vec3(1., .93, .8) : k == 1 ? vec3(1.25, .55, .14) : k == 2 ? vec3(.5, 1.15, .5) : vec3(1.3, .9, .8);
    col = mix(col, ink, smoothstep(w, -w, g));
  }
  a *= vLook.z; if (a < .01) discard;
  gl_FragColor = vec4(col * a, a);
}`;

export class Gauges extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private readonly at: InstancedBufferAttribute;
  private readonly how: InstancedBufferAttribute;
  private n = 0;
  constructor(private readonly max = 32) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = new InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage);
    const how = new InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('aAt', at);
    g.setAttribute('aLook', how);
    g.instanceCount = 0;
    super(
      g,
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { ...shared },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    this.at = at;
    this.how = how;
    this.frustumCulled = false;
    this.renderOrder = 60;
  }
  begin() {
    this.n = 0;
  }
  sign(kind: GaugeKind, x: number, y: number, z: number, part = 1, size = 0.42, alpha = 1) {
    if (this.n >= this.max) return;
    this.at.setXYZW(this.n, x, y, z, size);
    this.how.setXYZ(this.n, KINDS.indexOf(kind), part, alpha);
    this.n++;
  }
  end() {
    this.geometry.instanceCount = this.n;
    this.visible = this.n > 0;
    this.at.needsUpdate = this.how.needsUpdate = true;
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
