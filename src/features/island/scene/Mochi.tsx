import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { type Group, MeshLambertMaterial } from 'three';
import { fitModel, useModel } from '@/features/house/scene/models';
import { Pet } from '@/features/house/scene/Pet';
import { angleDelta, CAT_HOME, dist, groundHeight, settle } from '../model';
import type { IslandWorld } from '../world';

const FUR: Record<string, string> = { coat: '#FFFDF8', coat2: '#FFE9DC', eye: '#2B1A22', nose: '#F39AA8' };

/** The couple's cat trots after whoever is nearest, and sits when they stop. */
export function Mochi({ world, shadows, happy, position }: { world: IslandWorld; shadows: boolean; happy: boolean; position: { x: number; z: number } }) {
  const model = useModel('pet-cat');
  const parts = useMemo(() => (model ? fitModel(model, model.size) : null), [model]);
  const mats = useMemo(() => new Map(Object.entries(FUR).map(([k, c]) => [k, new MeshLambertMaterial({ color: c })])), []);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  const root = useRef<Group>(null);
  const cat = useRef({ ...CAT_HOME, yaw: 0, speed: 0, step: 0 });
  useFrame((_, delta) => {
    const g = root.current;
    if (!g) return;
    const dt = Math.min(delta, 0.1);
    const c = cat.current;
    const near = world.partnerHere && dist(world.partner, c) < dist(world.me, c) ? world.partner : world.me;
    const d = dist(near, c);
    const go = c.speed > 0.1 ? d > 1.3 : d > 2.6;
    c.speed += ((go ? Math.min(3.6, 1.2 + d * 0.5) : 0) - c.speed) * Math.min(1, dt * 6);
    if (d > 0.01) {
      const n = settle({ x: c.x + ((near.x - c.x) / d) * c.speed * dt, z: c.z + ((near.z - c.z) / d) * c.speed * dt }, world.blocks);
      c.x = n.x;
      c.z = n.z;
      c.yaw += angleDelta(c.yaw, Math.atan2(near.x - c.x, near.z - c.z)) * Math.min(1, dt * 7);
    }
    c.step += c.speed * dt * 5;
    g.position.set(c.x, groundHeight(c.x, c.z) + Math.abs(Math.sin(c.step)) * 0.07 * Math.min(1, c.speed), c.z);
    g.rotation.set(0, c.yaw, Math.sin(c.step) * 0.05 * Math.min(1, c.speed));
    position.x = c.x;
    position.z = c.z;
  });
  if (!model || !parts) return null;
  return (
    <group ref={root}>
      <group scale={1.15}>
        <Pet parts={parts} size={model.size} matOf={(s) => mats.get(s) ?? mats.get('coat')!} shadows={shadows} selected={happy} />
      </group>
    </group>
  );
}
