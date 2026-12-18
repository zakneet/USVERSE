import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';
import { Color, ExtrudeGeometry, type Group, type Material, MeshStandardMaterial, Shape, Vector3 } from 'three';
import type { Vec3 } from '../model/types';
import type { FittedPart } from './models';

let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion = v));
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (reduceMotion = v));

const JOY_SECONDS = 3.2;
const HEARTS = 4;

let heartGeo: ExtrudeGeometry | null = null;
function heart() {
  if (heartGeo) return heartGeo;
  const s = new Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.15, -0.35, -0.55, -0.1, -0.5, 0.2);
  s.bezierCurveTo(-0.45, 0.5, -0.1, 0.55, 0, 0.3);
  s.bezierCurveTo(0.1, 0.55, 0.45, 0.5, 0.5, 0.2);
  s.bezierCurveTo(0.55, -0.1, 0.15, -0.35, 0, -0.5);
  heartGeo = new ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10 });
  heartGeo.center();
  return heartGeo;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const tmp = new Vector3();

/**
 * A pet sculpted in Blender. Its head follows whoever comes close (in the
 * walkthrough especially), and tapping it makes it wag and float hearts.
 * Frames are only requested while it moves, so an idle pet costs nothing.
 */
export function Pet({ parts, size, matOf, shadows, selected }: { parts: FittedPart[]; size: Vec3; matOf: (slot: string) => Material; shadows: boolean; selected: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const refs = useRef(new Map<string, Group>());
  const hearts = useRef<Group>(null);
  const joy = useRef(0);
  const look = useRef({ yaw: 0, pitch: 0 });
  const heartMat = useMemo(() => new MeshStandardMaterial({ color: new Color('#E0607E'), emissive: new Color('#E0607E'), emissiveIntensity: 0.5, roughness: 0.4, transparent: true }), []);
  useEffect(() => () => heartMat.dispose(), [heartMat]);
  const neck = parts.find((p) => p.name === 'head')?.pivot ?? [0, size[1] * 0.8, size[2] * 0.3];
  const rest = parts.find((p) => p.name === 'body')?.pivot[1] ?? 0;
  const hs = Math.max(0.05, size[1] * 0.18);

  useEffect(() => {
    if (!selected || reduceMotion) return;
    joy.current = JOY_SECONDS;
    invalidate();
  }, [selected, invalidate]);

  useFrame((state, delta) => {
    const head = refs.current.get('head');
    const tail = refs.current.get('tail');
    const body = refs.current.get('body');
    if (!head?.parent) return;
    const dt = Math.min(delta, 0.05);
    let moving = false;

    // Look at the camera when it is near (within a few metres, in front-ish).
    head.parent.worldToLocal(tmp.copy(state.camera.position)).sub(head.position);
    const near = tmp.length() < 4.5;
    const yaw = near ? clamp(Math.atan2(tmp.x, tmp.z), -0.9, 0.9) : 0;
    const pitch = near ? clamp(-Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)), -0.45, 0.3) : 0;
    const l = look.current;
    const k = reduceMotion ? 1 : Math.min(1, dt * 5);
    l.yaw += (yaw - l.yaw) * k;
    l.pitch += (pitch - l.pitch) * k;
    if (Math.abs(yaw - l.yaw) + Math.abs(pitch - l.pitch) > 0.004) moving = true;

    const t = state.clock.elapsedTime;
    let roll = 0;
    if (joy.current > 0) {
      joy.current = Math.max(0, joy.current - dt);
      const env = Math.min(1, joy.current / 0.6);
      roll = Math.sin(t * 3.2) * 0.2 * env;
      if (tail) tail.rotation.y = Math.sin(t * 17) * 0.55 * env;
      if (body) body.position.y = rest + Math.abs(Math.sin(t * 8)) * size[1] * 0.025 * env;
      moving = true;
    } else {
      if (tail) tail.rotation.y = 0;
      if (body) body.position.y = rest;
    }

    head.rotation.set(l.pitch, l.yaw, roll, 'YXZ');

    const h = hearts.current;
    if (h) {
      const p = 1 - joy.current / JOY_SECONDS;
      h.visible = joy.current > 0;
      heartMat.opacity = Math.min(1, joy.current / 0.8);
      h.children.forEach((c, i) => {
        const q = (p * 1.4 + i / HEARTS) % 1;
        c.position.set(Math.sin(i * 2.4 + q * 5) * size[0] * 0.5, q * size[1] * 0.9, 0);
        c.scale.setScalar(hs * (0.6 + q * 0.6));
      });
    }
    if (moving) state.invalidate();
  });

  return (
    <>
      {parts.map((part) => (
        <group
          key={part.name}
          ref={(g) => {
            if (g) refs.current.set(part.name, g);
            else refs.current.delete(part.name);
          }}
          position={part.pivot}
        >
          {[...part.slots.entries()].map(([slot, g]) => (
            <mesh key={slot} geometry={g} material={matOf(slot)} castShadow={shadows} receiveShadow={shadows} />
          ))}
        </group>
      ))}
      <group ref={hearts} position={[neck[0], neck[1] + size[1] * 0.35, neck[2]]} visible={false}>
        {Array.from({ length: HEARTS }, (_, i) => (
          <mesh key={i} geometry={heart()} material={heartMat} scale={hs} />
        ))}
      </group>
    </>
  );
}
