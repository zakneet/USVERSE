import { useFrame } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  type Group,
  type InstancedMesh,
  type Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  type PointLight,
  RGBAFormat,
  type Texture,
} from 'three';
import { BIOME_SKY, type UnlockKey } from '@/features/universe/progress';
import type { Biome } from '@/lib/types';
import { CAMPFIRE, COTTAGE, DECOR, EASELS, groundHeight, LOGS, LOVE_TREE, MAILBOX, obstacles, POND, POND_LEVEL, random, SWING, type Decor, type Point } from '../model';
import type { IslandWorld } from '../world';
import type { AssetName, Assets } from './assets';
import { grassGeometry, rockGeometry, sow, tuftGeometry } from './ground';
import { Picture } from './Picture';

export type IslandPlace = { id: string; title: string; emoji: string | null; tint: string | null; cover: string | null };

const PETALS = ['#F6B5C7', '#FFD98A', '#FFFFFF', '#DDD3FF', '#FFC6B0'];
const LANTERNS: (Point & { yaw: number })[] = [
  { x: -3.9, z: -1.7, yaw: 0.6 },
  { x: 0.7, z: 2.2, yaw: 2.6 },
  { x: 3.4, z: -2.7, yaw: 0.2 },
  { x: 3.2, z: 1.9, yaw: 1.6 },
  { x: -6.2, z: 3.4, yaw: 2.8 },
];

/** A soft round glow, drawn once and reused for every lamp. */
function glowTexture() {
  const n = 64;
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - 31.5, y - 31.5) / 32;
      const v = Math.round(255 * Math.max(0, 1 - r) ** 2.2);
      d.set([255, 255, 255, v], (y * n + x) * 4);
    }
  const t = new DataTexture(d, n, n, RGBAFormat);
  t.needsUpdate = true;
  return t;
}

/** Many copies of one model in a single draw call. */
function Many({
  geometry,
  material,
  items,
  shadows,
  receive,
  tints,
}: {
  geometry: BufferGeometry;
  material: MeshLambertMaterial;
  items: readonly (Point & { yaw: number; scale: number; sink?: number })[];
  shadows: boolean;
  receive?: boolean;
  tints?: readonly string[];
}) {
  const ref = useRef<InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new Object3D();
    const c = new Color();
    items.forEach((p, i) => {
      o.position.set(p.x, groundHeight(p.x, p.z) - (p.sink ?? 0.03), p.z);
      o.rotation.set(0, p.yaw, 0);
      o.scale.setScalar(p.scale);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (tints) m.setColorAt(i, c.set(tints[i % tints.length]));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items, tints]);
  return items.length ? <instancedMesh key={items.length} ref={ref} args={[geometry, material, items.length]} castShadow={shadows} receiveShadow={receive} /> : null;
}

/** Everything that stands on the island; it grows with the couple's level. */
export const Scenery = memo(function Scenery({
  assets,
  biome,
  has,
  night,
  places,
  world,
  material,
  shadows,
  still,
}: {
  assets: Assets;
  biome: Biome;
  has: ReadonlySet<UnlockKey>;
  night: number;
  places: readonly IslandPlace[];
  world: IslandWorld;
  material: MeshLambertMaterial;
  shadows: boolean;
  still: boolean;
}) {
  const pond = has.has('pond');
  const grass = useMemo(() => grassGeometry(biome, pond), [biome, pond]);
  const rock = useMemo(() => rockGeometry(biome), [biome]);
  const tuft = useMemo(tuftGeometry, []);
  const mats = useMemo(() => {
    const glow = glowTexture();
    return {
      ground: new MeshLambertMaterial({ vertexColors: true }),
      rock: new MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      tuft: new MeshLambertMaterial(),
      lamp: new MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      fire: new MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      water: new MeshLambertMaterial({ color: '#8CC8FF', transparent: true, opacity: 0.8 }),
      pad: new MeshLambertMaterial({ color: '#6DBB8E', side: DoubleSide }),
      halo: new MeshBasicMaterial({ map: glow, color: '#FFC873', transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
      glow,
    };
  }, []);
  useEffect(() => () => grass.dispose(), [grass]);
  useEffect(() => () => rock.dispose(), [rock]);
  useEffect(
    () => () => {
      tuft.dispose();
      for (const m of Object.values(mats)) m.dispose();
    },
    [mats, tuft],
  );
  mats.tuft.color.set(BIOME_SKY[biome].groundDark).lerp(new Color(BIOME_SKY[biome].ground), 0.3);
  mats.halo.opacity = 0.12 + night * 0.62;

  const blocks = useMemo(() => obstacles(has, places.length), [has, places.length]);
  const tufts = useMemo(() => sow(21, 620, blocks), [blocks]);
  const wild = useMemo(() => sow(34, 46, blocks), [blocks]);
  const beds = useMemo(
    () =>
      has.has('flowers')
        ? sow(
            55,
            150,
            blocks,
            [
              { x: -7.6, z: -4.1 },
              { x: -3.4, z: -7.4 },
              { x: 1.6, z: -3.0 },
              { x: 3.6, z: -7.6 },
              { x: -3.4, z: 1.0 },
              { x: 3.0, z: 6.4 },
            ],
            1.25,
          )
        : [],
    [has, blocks],
  );
  const kinds = useMemo(() => {
    const by = (k: Decor['kind']) => DECOR.filter((d) => d.kind === k && (pond || Math.hypot(d.x - POND.x, d.z - POND.z) > 1));
    return { tree: by('tree'), pine: by('pine'), bush: by('bush'), rock: by('rock'), mushroom: by('mushroom') };
  }, [pond]);
  const solid = (n: AssetName, part?: string) => assets.baked(n, part).solid!;
  const at = (p: Point, dy = 0): [number, number, number] => [p.x, groundHeight(p.x, p.z) + dy, p.z];

  return (
    <>
      <mesh geometry={grass} material={mats.ground} receiveShadow={shadows} />
      <mesh geometry={rock} material={mats.rock} />
      <Many geometry={tuft} material={mats.tuft} items={tufts} shadows={false} receive={shadows} />
      <Many geometry={solid('flower')} material={material} items={wild} shadows={false} tints={PETALS} />
      <Many geometry={solid('flower')} material={material} items={beds} shadows={false} tints={PETALS} />
      <Many geometry={solid('tree')} material={material} items={kinds.tree} shadows={shadows} receive={shadows} />
      <Many geometry={solid('pine')} material={material} items={kinds.pine} shadows={shadows} receive={shadows} />
      <Many geometry={solid('bush')} material={material} items={kinds.bush} shadows={shadows} />
      <Many geometry={solid('rock')} material={material} items={kinds.rock} shadows={shadows} />
      <Many geometry={solid('mushroom')} material={material} items={kinds.mushroom} shadows={false} />

      <group position={at(COTTAGE)} rotation={[0, COTTAGE.yaw, 0]}>
        <mesh geometry={solid('cottage')} material={material} castShadow={shadows} receiveShadow={shadows} />
        <mesh geometry={assets.baked('cottage').glow!} material={mats.lamp} />
        <Smoke still={still} />
      </group>
      <mesh geometry={solid('love-tree')} material={material} position={at(LOVE_TREE)} rotation={[0, -0.55, 0]} scale={has.has('tree') ? 1.15 : 0.62} castShadow={shadows} receiveShadow={shadows} />
      {has.has('tree') && !still ? <Petals /> : null}
      <mesh geometry={solid('mailbox')} material={material} position={at(MAILBOX)} rotation={[0, MAILBOX.yaw, 0]} castShadow={shadows} />

      <Campfire assets={assets} material={material} fire={mats.fire} halo={mats.halo} night={night} shadows={shadows} still={still} />
      {LOGS.map((l, i) => (
        <mesh key={i} geometry={solid('log')} material={material} position={at(l)} rotation={[0, l.yaw, 0]} castShadow={shadows} receiveShadow={shadows} />
      ))}

      {EASELS.slice(0, places.length).map((e, i) => (
        <group key={places[i].id} position={at(e)} rotation={[0, e.yaw, 0]} scale={1.15}>
          <mesh geometry={solid('easel')} material={material} castShadow={shadows} />
          <Picture place={places[i]} index={i} />
        </group>
      ))}

      {pond ? <Pond mats={mats} still={still} /> : null}
      {has.has('lanterns')
        ? LANTERNS.map((l, i) => (
            <group key={i} position={at(l)} rotation={[0, l.yaw, 0]}>
              <mesh geometry={solid('lantern')} material={material} castShadow={shadows} />
              <mesh geometry={assets.baked('lantern').glow!} material={mats.lamp} />
              <sprite position={[0.36, 1.7, 0]} scale={1.9}>
                <spriteMaterial map={mats.glow} color="#FFC873" transparent opacity={0.1 + night * 0.6} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
              </sprite>
              <mesh position={[0.36, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.halo} visible={night > 0.15}>
                <planeGeometry args={[3.6, 3.6]} />
              </mesh>
            </group>
          ))
        : null}
      {has.has('swing') ? <Swing assets={assets} material={material} world={world} shadows={shadows} still={still} /> : null}
      {has.has('rainbow') && night < 0.6 ? <Rainbow opacity={0.5 * (1 - night)} /> : null}
      {has.has('islet') ? <Islet assets={assets} material={material} ground={mats.pad} rock={mats.rock} still={still} /> : null}
      {night > 0.35 && !still ? <Fireflies map={mats.halo.map} /> : null}
    </>
  );
});

function Smoke({ still }: { still: boolean }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((c, i) => {
      const p = still ? i / 4 : (clock.elapsedTime * 0.16 + i / 4) % 1;
      c.position.set(0.78 + Math.sin(p * 5 + i) * 0.12 * p, 3.6 + p * 1.7, -0.5);
      c.scale.setScalar(0.1 + p * 0.22);
      ((c as Mesh).material as MeshBasicMaterial).opacity = 0.5 * Math.sin(Math.PI * Math.min(1, p * 1.05));
    });
  });
  return (
    <group ref={ref}>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i}>
          <sphereGeometry args={[1, 10, 8]} />
          <meshBasicMaterial color="#FFFFFF" transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function Campfire({
  assets,
  material,
  fire,
  halo,
  night,
  shadows,
  still,
}: {
  assets: Assets;
  material: MeshLambertMaterial;
  fire: MeshBasicMaterial;
  halo: MeshBasicMaterial;
  night: number;
  shadows: boolean;
  still: boolean;
}) {
  const flames = useRef<Mesh>(null);
  const lamp = useRef<PointLight>(null);
  const pivot = assets.parts.campfire.find((p) => p.name === 'flames')!.pivot;
  useFrame(({ clock }) => {
    const t = still ? 0 : clock.elapsedTime;
    const f = Math.sin(t * 9) * 0.5 + Math.sin(t * 14.3 + 1) * 0.3 + Math.sin(t * 23.1) * 0.2;
    flames.current?.scale.set(1 - f * 0.05, 1 + f * 0.13, 1 - f * 0.05);
    if (flames.current) flames.current.rotation.y = Math.sin(t * 1.7) * 0.25;
    if (lamp.current) lamp.current.intensity = (1.2 + night * 9) * (1 + f * 0.12);
  });
  return (
    <group position={[CAMPFIRE.x, groundHeight(CAMPFIRE.x, CAMPFIRE.z), CAMPFIRE.z]}>
      <mesh geometry={assets.baked('campfire', 'campfire').solid!} material={material} castShadow={shadows} receiveShadow={shadows} />
      <mesh ref={flames} geometry={assets.baked('campfire', 'flames').glow!} material={fire} position={pivot} />
      <pointLight ref={lamp} position={[0, 0.95, 0]} color="#FFA95C" distance={11} decay={1.7} />
      <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} material={halo}>
        <planeGeometry args={[6, 6]} />
      </mesh>
    </group>
  );
}

function Pond({ mats, still }: { mats: { water: MeshLambertMaterial; pad: MeshLambertMaterial }; still: boolean }) {
  const rings = useRef<Group>(null);
  const pads = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = still ? 1 : clock.elapsedTime;
    rings.current?.children.forEach((c, i) => {
      const p = (t * 0.17 + i / 3) % 1;
      c.scale.setScalar(0.2 + p * (1.1 + i * 0.2));
      ((c.children[0] as Mesh).material as MeshBasicMaterial).opacity = 0.32 * (1 - p);
    });
    pads.current?.children.forEach((c, i) => {
      c.position.y = 0.03 + Math.sin(t * 0.9 + i * 2) * 0.012;
      c.rotation.y = i * 1.7 + Math.sin(t * 0.25 + i) * 0.2;
    });
  });
  return (
    <group position={[POND.x, POND_LEVEL, POND.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.water}>
        <circleGeometry args={[POND.r * 1.02, 48]} />
      </mesh>
      <group ref={rings}>
        {[
          [-0.6, 0.5],
          [0.8, -0.4],
          [0.1, 1.1],
        ].map(([x, z], i) => (
          <group key={i} position={[x, 0.012, z]} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh>
              <ringGeometry args={[0.93, 1, 40]} />
              <meshBasicMaterial color="#FFFFFF" transparent opacity={0.3} depthWrite={false} />
            </mesh>
          </group>
        ))}
      </group>
      <group ref={pads}>
        {[
          [-1.4, -0.7, 0.36],
          [-0.9, -1.25, 0.26],
          [1.45, 0.6, 0.33],
          [1.0, 1.25, 0.24],
        ].map(([x, z, r], i) => (
          <group key={i} position={[x, 0.03, z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.pad}>
              <circleGeometry args={[r, 22, 0.3, Math.PI * 2 - 0.6]} />
            </mesh>
            {i % 2 === 0 ? (
              <mesh position={[0, 0.06, 0]}>
                <icosahedronGeometry args={[0.1, 1]} />
                <meshLambertMaterial color="#F6B5C7" />
              </mesh>
            ) : null}
          </group>
        ))}
      </group>
    </group>
  );
}

function Swing({ assets, material, world, shadows, still }: { assets: Assets; material: MeshLambertMaterial; world: IslandWorld; shadows: boolean; still: boolean }) {
  const seat = useRef<Group>(null);
  const pivot = assets.parts.swing.find((p) => p.name === 'swing-seat')!.pivot;
  useFrame(({ clock }) => {
    if (!seat.current || still) return;
    // It sways a little on its own, and is left still under someone.
    const used = world.me.seat?.startsWith('swing') || (world.partnerHere && world.partner.seat?.startsWith('swing'));
    seat.current.rotation.x += (Math.sin(clock.elapsedTime * 1.5) * (used ? 0 : 0.09) - seat.current.rotation.x) * 0.06;
  });
  return (
    <group position={[SWING.x, groundHeight(SWING.x, SWING.z), SWING.z]} rotation={[0, SWING.yaw, 0]}>
      <mesh geometry={assets.baked('swing', 'swing-frame').solid!} material={material} castShadow={shadows} />
      <group ref={seat} position={pivot}>
        <mesh geometry={assets.baked('swing', 'swing-seat').solid!} material={material} castShadow={shadows} />
      </group>
    </group>
  );
}

function Rainbow({ opacity }: { opacity: number }) {
  return (
    <group position={[0, -2, -24]}>
      {['#F6A5B9', '#FFC49A', '#FFE39A', '#A8E6CE', '#A9C7FF', '#CDBBFF'].map((c, i) => (
        <mesh key={c}>
          <torusGeometry args={[19 - i * 0.62, 0.32, 8, 60, Math.PI]} />
          <meshBasicMaterial color={c} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** The last thing to bloom: a small island of its own, with a heart above it. */
function Islet({ assets, material, ground, rock, still }: { assets: Assets; material: MeshLambertMaterial; ground: MeshLambertMaterial; rock: MeshLambertMaterial; still: boolean }) {
  const ref = useRef<Group>(null);
  const heart = useRef<Mesh>(null);
  const stone = useMemo(() => {
    const g = new BufferGeometry();
    const n = 14;
    const p: number[] = [];
    const c: number[] = [];
    const col = new Color('#B79C9C');
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = ((i + 1) / n) * Math.PI * 2;
      p.push(Math.sin(a) * 2.6, 0, Math.cos(a) * 2.6, 0.2, -3.4, 0.1, Math.sin(b) * 2.6, 0, Math.cos(b) * 2.6);
      for (let k = 0; k < 3; k++) c.push(col.r, col.g, col.b);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => stone.dispose(), [stone]);
  useFrame(({ clock }) => {
    const t = still ? 0 : clock.elapsedTime;
    if (ref.current) ref.current.position.y = 4.4 + Math.sin(t * 0.5) * 0.5;
    if (heart.current) heart.current.rotation.y = t * 0.7;
  });
  return (
    <group ref={ref} position={[-13, 4.4, -17]}>
      <mesh geometry={stone} material={rock} />
      <mesh material={ground} scale={[1, 0.22, 1]}>
        <sphereGeometry args={[2.62, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh geometry={assets.baked('tree').solid!} material={material} position={[1.2, 0.4, -0.4]} scale={0.7} />
      <mesh ref={heart} geometry={assets.baked('heart').solid!} material={material} position={[-0.4, 1.9, 0.3]} scale={1.5} />
    </group>
  );
}

/** Blossom drifting down from the couple's tree. */
function Petals() {
  const n = 26;
  const ref = useRef<InstancedMesh>(null);
  const seeds = useMemo(() => {
    const r = random(8);
    return Array.from({ length: n }, () => ({ a: r() * 6.28, d: r() * 2.1, o: r(), v: 0.07 + r() * 0.05 }));
  }, []);
  const o = useMemo(() => new Object3D(), []);
  const base = groundHeight(LOVE_TREE.x, LOVE_TREE.z);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    seeds.forEach((s, i) => {
      const p = (t * s.v + s.o) % 1;
      o.position.set(
        LOVE_TREE.x + Math.sin(s.a) * s.d + Math.sin(t * 0.8 + i) * 0.35 - p * 1.4,
        base + 3.1 * (1 - p) - p * 0.6,
        LOVE_TREE.z + Math.cos(s.a) * s.d + Math.cos(t * 0.6 + i) * 0.3 + p * 1.1,
      );
      o.rotation.set(t * 1.3 + i, t + i * 2, 0);
      o.scale.setScalar(Math.min(1, (1 - p) * 6) * 0.075);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} frustumCulled={false}>
      <circleGeometry args={[1, 6]} />
      <meshLambertMaterial color="#F9C3D3" side={DoubleSide} />
    </instancedMesh>
  );
}

function Fireflies({ map }: { map: Texture | null }) {
  const n = 42;
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const seeds = useMemo(() => {
    const r = random(14);
    return Array.from({ length: n }, () => ({ x: (r() - 0.5) * 24, z: (r() - 0.5) * 24, h: 0.4 + r() * 1.7, p: r() * 6.28 }));
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const a = geometry.getAttribute('position') as BufferAttribute;
    seeds.forEach((s, i) => a.setXYZ(i, s.x + Math.sin(t * 0.4 + s.p) * 1.1, groundHeight(s.x, s.z) + s.h + Math.sin(t * 0.9 + s.p * 2) * 0.3, s.z + Math.cos(t * 0.33 + s.p) * 1.1));
    a.needsUpdate = true;
  });
  return (
    <points geometry={geometry} frustumCulled={false}>
      <pointsMaterial map={map} size={0.2} color="#FFF2A8" transparent opacity={0.9} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
    </points>
  );
}
