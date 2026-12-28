import { useFrame } from '@react-three/fiber';
import { type RefObject, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { type Group, type InstancedMesh, type Mesh, type MeshBasicMaterial, MeshLambertMaterial, Object3D } from 'three';
import { FALL_HEIGHT, HEART_REACH, starHeight, type Play, type Star } from '../games';
import { groundHeight } from '../model';
import type { IslandWorld } from '../world';
import type { Assets } from './assets';

const POOL = 40;
export type Burst = (x: number, y: number, z: number, count?: number, spread?: number) => void;

/** Hearts that float up from a kiss, a hug or a found gift. */
export function Hearts({ assets, material, handle }: { assets: Assets; material: MeshLambertMaterial; handle: RefObject<Burst | null> }) {
  const mesh = useRef<InstancedMesh>(null);
  const live = useRef(Array.from({ length: POOL }, () => ({ age: 9, life: 1, x: 0, y: 0, z: 0, vx: 0, vz: 0, spin: 0 })));
  const next = useRef(0);
  const o = useMemo(() => new Object3D(), []);
  useImperativeHandle(handle, () => (x, y, z, count = 8, spread = 0.6) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + i;
      Object.assign(live.current[next.current++ % POOL], {
        age: -i * 0.06,
        life: 1.5 + (i % 4) * 0.25,
        x: x + Math.sin(a) * 0.15,
        y,
        z: z + Math.cos(a) * 0.15,
        vx: Math.sin(a) * spread,
        vz: Math.cos(a) * spread,
        spin: a,
      });
    }
  });
  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    live.current.forEach((h, i) => {
      h.age += Math.min(delta, 0.1);
      const p = h.age / h.life;
      const on = p > 0 && p < 1;
      o.position.set(h.x + h.vx * Math.sqrt(Math.max(0, h.age)), h.y + Math.max(0, h.age) * 0.95, h.z + h.vz * Math.sqrt(Math.max(0, h.age)));
      o.rotation.set(0, h.spin + h.age * 2, 0);
      o.scale.setScalar(on ? 0.2 * Math.min(1, p * 6) * Math.min(1, (1 - p) * 3) : 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[assets.baked('heart').solid!, material, POOL]} frustumCulled={false} />;
}

/** Where a tap sends me. */
export function Marker({ world }: { world: IslandWorld }) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    m.visible = !!world.target;
    if (!world.target) return;
    m.position.set(world.target.x, groundHeight(world.target.x, world.target.z) + 0.05, world.target.z);
    m.scale.setScalar(1 + Math.sin(clock.elapsedTime * 8) * 0.12);
  });
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <ringGeometry args={[0.2, 0.29, 28]} />
      <meshBasicMaterial color="#FFFFFF" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** The falling stars, their trails and where they will land. */
export function Shower({ assets, stars, clock, caught }: { assets: Assets; stars: readonly Star[]; clock: () => number; caught: ReadonlySet<number> }) {
  const refs = useRef(new Map<number, Group>());
  // They shine by themselves, also at night.
  const [shine, rose] = useMemo(() => ['#C98A1E', '#C2305E'].map((c) => new MeshLambertMaterial({ vertexColors: true, emissive: c, emissiveIntensity: 0.75 })), []);
  useEffect(
    () => () => {
      shine.dispose();
      rose.dispose();
    },
    [shine, rose],
  );
  useFrame(({ clock: c }) => {
    const t = clock();
    for (const s of stars) {
      const g = refs.current.get(s.i);
      if (!g) continue;
      const h = caught.has(s.i) ? null : starHeight(s, t);
      g.visible = h !== null;
      if (h === null) continue;
      const [body, trail, ring] = g.children as [Group, Mesh, Mesh];
      body.position.y = h + 0.55 + (h === 0 ? Math.sin(c.elapsedTime * 3 + s.i) * 0.08 : 0);
      body.rotation.y = c.elapsedTime * (h > 0 ? 5 : 1.8);
      trail.visible = h > 0.2;
      trail.position.y = h + 0.9 + 1.1;
      const near = 1 - h / FALL_HEIGHT;
      ring.scale.setScalar(0.35 + near * 0.65);
      (ring.material as MeshBasicMaterial).opacity = 0.25 + near * 0.5;
    }
  });
  return (
    <>
      {stars.map((s) => {
        const heart = s.kind === 'heart';
        const color = heart ? '#FF7FA3' : s.kind === 'gold' ? '#FFD25E' : '#FFF6D0';
        return (
          <group
            key={s.i}
            visible={false}
            position={[s.x, groundHeight(s.x, s.z), s.z]}
            ref={(g) => {
              if (g) refs.current.set(s.i, g);
              else refs.current.delete(s.i);
            }}
          >
            <group>
              <mesh geometry={assets.baked(heart ? 'heart' : 'star').solid!} material={heart ? rose : shine} scale={heart ? 1.05 : s.kind === 'gold' ? 1.15 : 0.75} />
            </group>
            <mesh>
              <coneGeometry args={[heart ? 0.24 : 0.16, 2.2, 10, 1, true]} />
              <meshBasicMaterial color={color} transparent opacity={0.4} depthWrite={false} toneMapped={false} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
              <ringGeometry args={heart ? [HEART_REACH - 0.14, HEART_REACH, 40] : [0.62, 0.74, 32]} />
              <meshBasicMaterial color={color} transparent opacity={0.5} depthWrite={false} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

/** The gift of a Treasure Hunt: seen by who hid it, and by both once it is found. */
export function Gift({ assets, material, game, mine, shadows }: { assets: Assets; material: MeshLambertMaterial; game: Extract<Play, { kind: 'hunt' }>; mine: boolean; shadows: boolean }) {
  const root = useRef<Group>(null);
  const lid = useRef<Group>(null);
  const open = game.phase === 'found' || game.phase === 'missed';
  const age = useRef(0);
  const pivot = assets.parts.gift.find((p) => p.name === 'gift-lid')!.pivot;
  useFrame((_, delta) => {
    if (!root.current || !lid.current) return;
    age.current = open ? age.current + Math.min(delta, 0.1) : 0;
    const pop = open ? Math.min(1, age.current / 0.35) : 1;
    root.current.scale.setScalar(open ? 0.4 + 0.7 * pop + Math.sin(Math.min(1, age.current / 0.6) * Math.PI) * 0.25 : 0.8);
    lid.current.rotation.x = open ? -Math.min(1, Math.max(0, age.current - 0.35) / 0.3) * 1.9 : 0;
  });
  if (!game.spot || (!open && !mine)) return null;
  return (
    <group ref={root} position={[game.spot.x, groundHeight(game.spot.x, game.spot.z), game.spot.z]}>
      <mesh geometry={assets.baked('gift', 'gift').solid!} material={material} castShadow={shadows} />
      <group ref={lid} position={pivot}>
        <mesh geometry={assets.baked('gift', 'gift-lid').solid!} material={material} castShadow={shadows} />
      </group>
    </group>
  );
}
