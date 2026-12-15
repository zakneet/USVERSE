import { Object3D, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3, type Camera, type Scene, type WebGLRenderer } from 'three';
import type { Vec2, Vec3 } from '../model/types';

export type CameraMode = 'orbit' | 'top' | 'iso' | 'walk' | 'cinematic';

export type PickHit = { kind: string; id: string; point: Vec3; level?: string };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Camera state shared between React Native gestures (outside the canvas) and
 * the render loop (inside it). Plain mutable object: gestures write goals,
 * the frame loop eases towards them and asks for frames only while moving.
 */
export class CameraRig {
  mode: CameraMode = 'orbit';
  target = new Vector3(0, 1, 0);
  yaw = 0.75;
  pitch = 0.62;
  distance = 22;
  goal = { target: new Vector3(0, 1, 0), yaw: 0.75, pitch: 0.62, distance: 22 };
  walk = { pos: new Vector3(0, 1.6, 6), yaw: 0, pitch: 0 };
  /** Joystick input in walk mode: forward / strafe in [-1, 1]. */
  move = { f: 0, s: 0 };
  eye = 1.6;
  floorY = 0;
  colliders: [Vec2, Vec2][] = [];

  camera: Camera | null = null;
  scene: Scene | null = null;
  gl: WebGLRenderer | null = null;
  size = { width: 1, height: 1 };
  invalidate: () => void = () => undefined;
  private listeners = new Set<() => void>();

  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private changed() {
    for (const fn of this.listeners) fn();
  }

  setMode(mode: CameraMode) {
    if (mode === this.mode) return;
    const prev = this.mode;
    this.mode = mode;
    if (mode === 'top') {
      this.goal.pitch = 1.5;
    } else if (mode === 'iso') {
      this.goal.yaw = Math.round((this.goal.yaw - Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2) + Math.PI / 4;
      this.goal.pitch = 0.62;
    } else if (mode === 'orbit' && (prev === 'top' || prev === 'walk')) {
      this.goal.pitch = 0.62;
    } else if (mode === 'walk') {
      // Start standing at the orbit target, looking the way the camera looked.
      this.walk.pos.set(this.target.x, this.floorY + this.eye, this.target.z);
      this.walk.yaw = this.yaw + Math.PI;
      this.walk.pitch = 0;
    }
    this.changed();
    this.invalidate();
  }

  orbitBy(dx: number, dy: number) {
    if (this.mode === 'walk') return this.lookBy(dx, dy);
    if (this.mode === 'cinematic') this.mode = 'orbit';
    this.goal.yaw -= dx * 0.008;
    if (this.mode !== 'top') this.goal.pitch = clamp(this.goal.pitch + dy * 0.006, 0.06, 1.52);
    if (this.mode === 'iso') this.mode = 'orbit';
    this.invalidate();
  }

  lookBy(dx: number, dy: number) {
    this.walk.yaw -= dx * 0.005;
    this.walk.pitch = clamp(this.walk.pitch - dy * 0.004, -1.2, 1.2);
    this.invalidate();
  }

  panBy(dx: number, dy: number) {
    if (this.mode === 'walk') return;
    const s = (this.goal.distance * 1.6) / Math.max(400, this.size.height);
    const right = new Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const fwd = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.goal.target.addScaledVector(right, -dx * s).addScaledVector(fwd, dy * s);
    this.invalidate();
  }

  zoomBy(factor: number) {
    if (this.mode === 'walk') {
      const dir = new Vector3(-Math.sin(this.walk.yaw), 0, -Math.cos(this.walk.yaw));
      this.tryMove(dir.multiplyScalar((factor - 1) * 3));
      this.invalidate();
      return;
    }
    this.goal.distance = clamp(this.goal.distance / factor, 1.5, 140);
    this.invalidate();
  }

  /** Fits a plan rectangle in view. */
  frame(minX: number, maxX: number, minZ: number, maxZ: number, y = 1) {
    const w = Math.max(4, maxX - minX);
    const d = Math.max(4, maxZ - minZ);
    this.goal.target.set((minX + maxX) / 2, y, (minZ + maxZ) / 2);
    this.goal.distance = clamp(Math.hypot(w, d) * 1.15, 6, 120);
    this.invalidate();
  }

  lookFrom(pos: Vec3, target: Vec3) {
    const t = new Vector3(...target);
    const off = new Vector3(...pos).sub(t);
    const dist = Math.max(1.5, off.length());
    this.mode = 'orbit';
    this.goal.target.copy(t);
    this.goal.distance = dist;
    this.goal.yaw = Math.atan2(off.x, off.z);
    this.goal.pitch = clamp(Math.asin(off.y / dist), 0.06, 1.52);
    this.changed();
    this.invalidate();
  }

  /** Current eye position and look target (for bookmarks). */
  pose(): { pos: Vec3; target: Vec3 } {
    if (this.mode === 'walk') {
      const p = this.walk.pos;
      const dir = this.walkDir();
      return { pos: [p.x, p.y, p.z], target: [p.x + dir.x, p.y + dir.y, p.z + dir.z] };
    }
    const p = this.orbitPosition(this.target, this.yaw, this.pitch, this.distance);
    return { pos: [p.x, p.y, p.z], target: [this.target.x, this.target.y, this.target.z] };
  }

  private orbitPosition(target: Vector3, yaw: number, pitch: number, distance: number) {
    return new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(target);
  }

  private walkDir() {
    const { yaw, pitch } = this.walk;
    return new Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  }

  /** Moves the walker, sliding along walls instead of passing through them. */
  private tryMove(delta: Vector3) {
    const p = this.walk.pos;
    p.x += delta.x;
    p.z += delta.z;
    const r = 0.24;
    for (let iter = 0; iter < 3; iter++) {
      for (const [a, b] of this.colliders) {
        const abx = b[0] - a[0];
        const abz = b[1] - a[1];
        const l2 = abx * abx + abz * abz || 1;
        const t = clamp(((p.x - a[0]) * abx + (p.z - a[1]) * abz) / l2, 0, 1);
        const qx = a[0] + abx * t;
        const qz = a[1] + abz * t;
        const dx = p.x - qx;
        const dz = p.z - qz;
        const d = Math.hypot(dx, dz);
        if (d < r && d > 1e-6) {
          p.x += (dx / d) * (r - d);
          p.z += (dz / d) * (r - d);
        }
      }
    }
  }

  /** Advances easing; returns true while the camera is still moving. */
  update(dt: number): boolean {
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 9);
    let moving = false;
    if (this.mode === 'cinematic') {
      this.goal.yaw += dt * 0.12;
      this.goal.pitch = 0.32 + Math.sin(performance.now() / 6000) * 0.08;
      moving = true;
    }
    if (this.mode === 'walk') {
      if (this.move.f || this.move.s) {
        const speed = 1.7 * Math.min(dt, 0.05);
        const fwd = new Vector3(-Math.sin(this.walk.yaw), 0, -Math.cos(this.walk.yaw));
        const right = new Vector3(Math.cos(this.walk.yaw), 0, -Math.sin(this.walk.yaw));
        this.tryMove(fwd.multiplyScalar(this.move.f * speed).add(right.multiplyScalar(this.move.s * speed)));
        moving = true;
      }
      const y = this.floorY + this.eye;
      if (Math.abs(this.walk.pos.y - y) > 1e-3) {
        this.walk.pos.y += (y - this.walk.pos.y) * k;
        moving = true;
      }
      return moving;
    }
    const dYaw = this.goal.yaw - this.yaw;
    const dPitch = this.goal.pitch - this.pitch;
    const dDist = this.goal.distance - this.distance;
    const dT = this.goal.target.clone().sub(this.target);
    if (Math.abs(dYaw) + Math.abs(dPitch) + Math.abs(dDist) * 0.05 + dT.length() > 1e-4) {
      this.yaw += dYaw * k;
      this.pitch += dPitch * k;
      this.distance += dDist * k;
      this.target.addScaledVector(dT, k);
      moving = true;
    }
    return moving;
  }

  apply(camera: Camera) {
    if (this.mode === 'walk') {
      camera.position.copy(this.walk.pos);
      camera.lookAt(this.walk.pos.clone().add(this.walkDir()));
    } else {
      camera.position.copy(this.orbitPosition(this.target, this.yaw, this.pitch, this.distance));
      camera.lookAt(this.target);
    }
    if (camera instanceof PerspectiveCamera) {
      const fov = this.mode === 'walk' ? 70 : 42;
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
  }

  private ray(x: number, y: number) {
    if (!this.camera) return null;
    const ndc = new Vector2((x / this.size.width) * 2 - 1, -(y / this.size.height) * 2 + 1);
    const rc = new Raycaster();
    rc.setFromCamera(ndc, this.camera);
    return rc;
  }

  /** What is under the finger? Objects opt in with `userData.pick`. */
  pick(x: number, y: number): PickHit | null {
    const rc = this.ray(x, y);
    if (!rc || !this.scene) return null;
    const hits = rc.intersectObjects(this.scene.children, true);
    for (const h of hits) {
      let o: Object3D | null = h.object;
      if (!isVisible(o)) continue;
      while (o && !o.userData.pick) o = o.parent;
      if (o?.userData.pick) return { kind: o.userData.pick, id: o.userData.id, level: o.userData.level, point: [h.point.x, h.point.y, h.point.z] };
    }
    return null;
  }

  /** Intersection of the finger ray with a horizontal plane. */
  groundPoint(x: number, y: number, planeY: number): Vec2 | null {
    const rc = this.ray(x, y);
    if (!rc) return null;
    const p = new Vector3();
    const hit = rc.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -planeY), p);
    return hit ? [p.x, p.z] : null;
  }
}

function isVisible(o: Object3D | null) {
  for (let n = o; n; n = n.parent) if (!n.visible) return false;
  return true;
}
