import { useFrame, useThree } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { BackSide, BoxGeometry, BufferGeometry, Color, EdgesGeometry, Float32BufferAttribute, Fog, type Group, LineBasicMaterial, PMREMGenerator, SphereGeometry } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { catalogItem, partsFor } from '../catalog/furniture';
import { add, mainBuilding, scale, wallDir, wallLength, wallPieces, type WallFootprint, openingSpan } from '../model/geometry';
import { deriveLevels, levelAbove, metaOf, wallTop, type LevelInfo } from '../model/derive';
import type { Area, HouseDoc, Item, LightingPreset, Opening, Roof, Stair, Vec2, Vec3, Wall } from '../model/types';
import {
  ceilingGeometry,
  floorGeometry,
  footprintBounds,
  groundGeometry,
  offsetPolygon,
  openingParts,
  openingTransform,
  partsGeometry,
  poolGeometry,
  prismGeometry,
  roofGeometry,
  stairParts,
  wallGeometry,
  type Quality,
} from './build';
import type { CameraRig } from './CameraRig';
import { LIGHTING, sunDirection } from './lighting';
import { materialFor, setGlow, type MaterialVariant } from './materials3d';
import { fitModel, useModel } from './models';
import { Pet } from './Pet';
import { makeSky, skyEnvironment } from './sky';

import { PHASE_FURNISHED } from './phases';

export { PHASES, PHASE_FURNISHED } from './phases';

export type SceneOptions = {
  quality: Quality;
  activeLevel: string | null;
  showAllLevels: boolean;
  cutaway: boolean;
  exploded: boolean;
  phase: number;
  showRoof: boolean;
  showFurniture: boolean;
  lighting?: LightingPreset | null;
  selection: string | null;
  partnerSelection: string | null;
  accent: string;
  partnerAccent: string;
};

const shadowsOn = (q: Quality) => q === 'high' || (q === 'medium' && Platform.OS === 'web');

// ───────────────────────────────── shared item geometry (one buffer per model+size)
const itemGeoCache = new Map<string, Map<string, BufferGeometry>>();
function itemGeometry(cat: string, size: Vec3, q: Quality) {
  const key = `${cat}|${size.map((v) => v.toFixed(3)).join(',')}|${q}`;
  let g = itemGeoCache.get(key);
  if (!g) {
    if (itemGeoCache.size > 300) itemGeoCache.clear();
    g = partsGeometry(partsFor(cat, size), q);
    itemGeoCache.set(key, g);
  }
  return g;
}

export function itemSize(item: Item): Vec3 {
  return item.size ?? catalogItem(item.cat)?.size ?? [0.5, 0.5, 0.5];
}

// ───────────────────────────────── root
export function HouseScene({ doc, opts, rig }: { doc: HouseDoc; opts: SceneOptions; rig: CameraRig }) {
  const levels = useMemo(() => deriveLevels(doc), [doc]);
  const [, meta] = metaOf(doc);
  const preset = opts.lighting ?? meta.lighting;
  const activeIdx = Math.max(
    0,
    levels.findIndex((l) => l.id === opts.activeLevel),
  );
  const visible = levels.filter((_, i) => opts.showAllLevels || i <= activeIdx);
  const active = levels[activeIdx];
  const explode = useExplode(opts.exploded);

  // Walk mode collides with walls of the active level (door openings pass).
  useEffect(() => {
    if (!active) return;
    const segs: [Vec2, Vec2][] = [];
    for (const [id, w] of active.walls) {
      const fp = active.footprints.get(id);
      if (!fp) continue;
      for (const pc of wallPieces(
        w,
        fp,
        (active.openings.get(id) ?? []).map(([, o]) => o),
      )) {
        if (pc.y0 > 0.4 || pc.y1 < 1.0) continue;
        const [L0, R0, R1, L1] = pc.quad;
        segs.push([L0, L1], [R0, R1], [L0, R0], [L1, R1]);
      }
    }
    for (const [, it] of active.items) {
      const c = catalogItem(it.cat);
      if (!c || c.walkable || c.mount === 'ceiling' || c.mount === 'wall') continue;
      const [w, , d] = itemSize(it);
      const corners = boxCorners(it.pos[0], it.pos[2], w, d, it.rot);
      for (let i = 0; i < 4; i++) segs.push([corners[i], corners[(i + 1) % 4]]);
    }
    rig.colliders = segs;
    rig.floorY = active.level.elevation;
  }, [active, rig]);

  return (
    <>
      <Atmosphere preset={preset} quality={opts.quality} />
      {explode.value < 0.02 ? <Ground plot={meta.plot} levels={levels} phase={opts.phase} quality={opts.quality} /> : <ExplodedFloorGrid />}
      {visible.map((info, i) => (
        <LevelGroup key={info.id} info={info} levels={levels} opts={opts} isTop={i === visible.length - 1} explode={explode} order={i} />
      ))}
      <SelectionBox doc={doc} levels={levels} id={opts.selection} color={opts.accent} />
      <SelectionBox doc={doc} levels={levels} id={opts.partnerSelection} color={opts.partnerAccent} dashed />
      <LampLights levels={visible} preset={preset} quality={opts.quality} phase={opts.phase} />
    </>
  );
}

// ───────────────────────────────── exploded view easing
type Explode = { value: number; ref: { current: number } };
function useExplode(on: boolean): Explode {
  const ref = useRef(on ? 1 : 0);
  const invalidate = useThree((s) => s.invalidate);
  const target = on ? 1 : 0;
  useEffect(() => invalidate(), [on, invalidate]);
  useFrame((_, dt) => {
    const d = target - ref.current;
    if (Math.abs(d) > 1e-3) {
      ref.current += d * (1 - Math.exp(-dt * 6));
      invalidate();
    } else ref.current = target;
  });
  return { value: ref.current, ref };
}

/** A group that follows the exploded-view offset every frame. */
function Layer({ explode, offset, base = 0, children }: { explode: Explode; offset: number; base?: number; children: React.ReactNode }) {
  const g = useRef<Group>(null);
  useFrame(() => {
    if (g.current) g.current.position.y = base + offset * explode.ref.current;
  });
  return (
    <group ref={g} position={[0, base + offset * explode.ref.current, 0]}>
      {children}
    </group>
  );
}

// ───────────────────────────────── atmosphere: sky, fog, sun, sky light
function Atmosphere({ preset, quality }: { preset: LightingPreset; quality: Quality }) {
  const spec = LIGHTING[preset];
  const { scene, gl, invalidate } = useThree();
  // A physically based sky by day (above low quality); a soft gradient dome at dusk and night.
  const atm = quality === 'low' ? null : spec.atmosphere;
  const sky = useMemo(() => (atm ? makeSky(spec, atm, 450) : null), [spec, atm]);
  useEffect(
    () => () => {
      sky?.geometry.dispose();
      (sky?.material as { dispose?: () => void } | undefined)?.dispose?.();
    },
    [sky],
  );
  const dome = useMemo(() => {
    if (atm) return null;
    const g = new SphereGeometry(420, 24, 16);
    const top = new Color(spec.bgTop);
    const hor = new Color(spec.bgHorizon);
    const pos = g.getAttribute('position');
    const colors: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, pos.getY(i) / 420));
      const c = hor.clone().lerp(top, Math.pow(t, 0.6));
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return g;
  }, [atm, spec.bgTop, spec.bgHorizon]);
  useEffect(() => () => dome?.dispose(), [dome]);

  useEffect(() => {
    scene.fog = new Fog(spec.fog, atm ? 140 : 90, atm ? 520 : 380);
    gl.toneMappingExposure = spec.exposure;
    setGlow(spec.glow);
    invalidate();
  }, [scene, gl, spec, atm, invalidate]);

  // Image-based light: by day the sky itself, so glass, water and polished
  // stone reflect what is around them; at dusk a soft studio room.
  useEffect(() => {
    if (quality === 'low') return;
    try {
      let env;
      if (atm) env = skyEnvironment(gl, spec, atm);
      else {
        const pmrem = new PMREMGenerator(gl);
        env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
      }
      scene.environment = env;
      invalidate();
      return () => {
        scene.environment = null;
        env.dispose();
      };
    } catch {
      return undefined;
    }
  }, [gl, scene, quality, spec, atm, invalidate]);
  useEffect(() => {
    (scene as unknown as { environmentIntensity: number }).environmentIntensity = atm ? 0.75 : 0.25 + spec.hemiIntensity * 0.35;
    invalidate();
  }, [scene, spec, atm, invalidate]);

  const dir = sunDirection(spec);
  const shadows = shadowsOn(quality);
  // The sky light already fills shadows by day; the flat fills stay low so contrast survives.
  const fill = atm ? 0.45 : 1;
  return (
    <>
      {sky ? <primitive object={sky} renderOrder={-1} /> : null}
      {dome ? (
        <mesh geometry={dome} renderOrder={-1}>
          <meshBasicMaterial vertexColors side={BackSide} fog={false} depthWrite={false} />
        </mesh>
      ) : null}
      <hemisphereLight args={[spec.sky, spec.ground, spec.hemiIntensity * fill]} />
      <ambientLight intensity={spec.ambient * fill} />
      <directionalLight
        position={[dir[0] * 60, dir[1] * 60, dir[2] * 60]}
        color={spec.sunColor}
        intensity={spec.sunIntensity}
        castShadow={shadows}
        shadow-mapSize-width={quality === 'high' ? 2048 : 1024}
        shadow-mapSize-height={quality === 'high' ? 2048 : 1024}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-near={1}
        shadow-camera-far={160}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={quality === 'high' ? 4 : 2}
      />
    </>
  );
}

// ───────────────────────────────── ground & plot
function Ground({ plot, levels, phase, quality }: { plot: Vec2; levels: LevelInfo[]; phase: number; quality: Quality }) {
  const pools = useMemo(() => {
    const ground = levels[0];
    if (!ground || phase < 5) return [];
    return ground.areas.filter(([, a]) => a.kind === 'pool').map(([, a]) => a.poly);
  }, [levels, phase]);
  const lawn = useMemo(() => groundGeometry(plot, pools), [plot, pools]);
  const meadow = useMemo(() => groundGeometry([plot[0] + 400, plot[1] + 400], [[...rect(plot[0] + 1.2, plot[1] + 1.2)]]), [plot]);
  // A paved edge marks the plot boundary.
  const border = useMemo(() => groundGeometry([plot[0] + 1.2, plot[1] + 1.2], [rect(plot[0], plot[1])]), [plot]);
  useEffect(() => () => lawn.dispose(), [lawn]);
  useEffect(() => () => meadow.dispose(), [meadow]);
  useEffect(() => () => border.dispose(), [border]);
  const shadows = shadowsOn(quality);
  return (
    <group>
      <mesh geometry={meadow} position={[0, -0.015, 0]} material={materialFor({ mat: 'grass', tint: '#93B07C' }, quality)} receiveShadow={shadows} />
      <mesh geometry={lawn} material={materialFor('grass', quality)} receiveShadow={shadows} userData={{ pick: 'ground', id: 'ground' }} />
      <mesh geometry={border} position={[0, 0.005, 0]} material={materialFor('paving', quality)} receiveShadow={shadows} />
    </group>
  );
}

function rect(w: number, d: number): Vec2[] {
  return [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ];
}

function ExplodedFloorGrid() {
  const geo = useMemo(() => {
    const pts: number[] = [];
    for (let i = -20; i <= 20; i++) pts.push(i, 0, -20, i, 0, 20, -20, 0, i, 20, 0, i);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <lineSegments geometry={geo} position={[0, -2.2, 0]}>
      <lineBasicMaterial color="#B9A8D0" transparent opacity={0.35} />
    </lineSegments>
  );
}

// ───────────────────────────────── one storey
function LevelGroup({ info, levels, opts, isTop, explode, order }: { info: LevelInfo; levels: LevelInfo[]; opts: SceneOptions; isTop: boolean; explode: Explode; order: number }) {
  const q = opts.quality;
  const lv = info.level;
  const phase = opts.phase;
  const cut = opts.cutaway && isTop ? 1.15 : Infinity;
  const structure = phase < 5;
  const above = levelAbove(levels, info.id);
  const showRoof = opts.showRoof && phase >= 4 && !(opts.cutaway && isTop);
  const shadows = shadowsOn(q);
  const top = wallTop(info);
  return (
    <Layer explode={explode} offset={order * 3.2} base={lv.elevation}>
      {phase >= 1 && lv.index === 0 ? (
        <Layer explode={explode} offset={-1.8}>
          <Foundation info={info} q={q} />
        </Layer>
      ) : null}
      {phase >= 2 ? <Slab info={info} q={q} /> : null}
      <Layer explode={explode} offset={0.45}>
        {phase >= 5 ? <Floors info={info} q={q} shadows={shadows} /> : null}
        {phase >= 5 && !opts.cutaway ? <Ceilings info={info} q={q} /> : null}
        {phase >= 5 ? info.areas.map(([id, a]) => <AreaMesh key={id} id={id} area={a} q={q} levelId={info.id} />) : null}
        {phase >= PHASE_FURNISHED && opts.showFurniture
          ? info.items.map(([id, it]) => <ItemMesh key={id} id={id} item={it} q={q} levelId={info.id} shadows={shadows} selected={opts.selection === id && !!catalogItem(it.cat)?.pet} />)
          : null}
      </Layer>
      <Layer explode={explode} offset={1.3}>
        {phase >= 2
          ? info.walls.map(([id, w]) => {
              const fp = info.footprints.get(id);
              return fp ? <WallMesh key={id} id={id} wall={w} fp={fp} openings={info.openings.get(id)} q={q} maxY={cut} structure={structure} shadows={shadows} levelId={info.id} /> : null;
            })
          : null}
        {phase >= 2 ? info.caps.map((c, i) => <CapMesh key={i} poly={c.poly} height={Math.min(c.height, cut)} q={q} structure={structure} />) : null}
        {phase >= 3
          ? info.walls.flatMap(([wid, w]) => (info.openings.get(wid) ?? []).map(([oid, o]) => <OpeningMesh key={oid} id={oid} wall={w} opening={o} q={q} cut={cut} levelId={info.id} />))
          : null}
        {phase >= 2 ? info.stairs.map(([id, s]) => <StairMesh key={id} id={id} stair={s} rise={lv.height + (above?.level.slab ?? 0.2)} q={q} levelId={info.id} />) : null}
      </Layer>
      {showRoof ? (
        <Layer explode={explode} offset={2.8}>
          {info.roofs.map(([id, r]) => (
            <RoofMesh key={id} id={id} roof={r} walls={info.walls} baseY={top} q={q} levelId={info.id} shadows={shadows} />
          ))}
        </Layer>
      ) : null}
    </Layer>
  );
}

const Foundation = memo(function Foundation({ info, q }: { info: LevelInfo; q: Quality }) {
  const geo = useMemo(() => {
    const polys: Vec2[][] = [];
    for (const [id] of info.walls) {
      const fp = info.footprints.get(id);
      if (fp) polys.push(offsetPolygon([fp.La, fp.Lb, fp.Rb, fp.Ra], 0.12));
    }
    return polys.map((p) => prismGeometry(p, -info.level.slab - 0.7, -info.level.slab));
  }, [info.walls, info.footprints, info.level.slab]);
  useEffect(() => () => geo.forEach((g) => g.dispose()), [geo]);
  const m = materialFor('concrete-raw', q);
  return (
    <group>
      {geo.map((g, i) => (
        <mesh key={i} geometry={g} material={m} />
      ))}
    </group>
  );
});

const Slab = memo(function Slab({ info, q }: { info: LevelInfo; q: Quality }) {
  const geo = useMemo(() => {
    const polys: Vec2[][] = info.rooms.map((r) => r.poly);
    for (const [id] of info.walls) {
      const fp = info.footprints.get(id);
      if (fp) polys.push([fp.La, fp.Lb, fp.Rb, fp.Ra]);
    }
    return polys.map((p) => prismGeometry(p, -info.level.slab, 0));
  }, [info.rooms, info.walls, info.footprints, info.level.slab]);
  useEffect(() => () => geo.forEach((g) => g.dispose()), [geo]);
  const m = materialFor('concrete-raw', q);
  return (
    <group>
      {geo.map((g, i) => (
        <mesh key={i} geometry={g} material={m} receiveShadow />
      ))}
    </group>
  );
});

function Floors({ info, q, shadows }: { info: LevelInfo; q: Quality; shadows: boolean }) {
  return (
    <group>
      {info.rooms.map((r) => (
        <FloorMesh
          key={r.key}
          poly={r.poly}
          finish={r.tag?.floor.mat ?? 'oak-natural'}
          tint={r.tag?.floor.tint ?? null}
          q={q}
          shadows={shadows}
          pickId={r.tagId ?? `room:${r.key}`}
          levelId={info.id}
        />
      ))}
    </group>
  );
}

const FloorMesh = memo(function FloorMesh({
  poly,
  finish,
  tint,
  q,
  shadows,
  pickId,
  levelId,
}: {
  poly: Vec2[];
  finish: string;
  tint: string | null;
  q: Quality;
  shadows: boolean;
  pickId: string;
  levelId: string;
}) {
  const geo = useMemo(() => floorGeometry(poly, 0.004), [poly]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={materialFor({ mat: finish, tint }, q)} receiveShadow={shadows} userData={{ pick: 'room', id: pickId, level: levelId }} />;
});

function Ceilings({ info, q }: { info: LevelInfo; q: Quality }) {
  return (
    <group>
      {info.rooms
        .filter((r) => r.tag?.ceiling !== false)
        .map((r) => (
          <CeilingMesh key={r.key} poly={r.poly} y={wallTop(info) - 0.002} q={q} />
        ))}
    </group>
  );
}

const CeilingMesh = memo(function CeilingMesh({ poly, y, q }: { poly: Vec2[]; y: number; q: Quality }) {
  const geo = useMemo(() => ceilingGeometry(poly, y), [poly, y]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={materialFor('plaster', q)} />;
});

// ───────────────────────────────── walls & openings
const fpKey = (fp: WallFootprint) => [fp.La, fp.Ra, fp.Lb, fp.Rb].map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join('|');

const WallMesh = memo(
  function WallMesh({
    id,
    wall,
    fp,
    openings,
    q,
    maxY,
    structure,
    shadows,
    levelId,
  }: {
    id: string;
    wall: Wall;
    fp: WallFootprint;
    openings: [string, Opening][] | undefined;
    q: Quality;
    maxY: number;
    structure: boolean;
    shadows: boolean;
    levelId: string;
  }) {
    const geo = useMemo(
      () =>
        wallGeometry(
          wall,
          wallPieces(
            wall,
            fp,
            (openings ?? []).map(([, o]) => o),
          ),
          maxY,
        ),
      [wall, fp, openings, maxY],
    );
    useEffect(() => () => geo.dispose(), [geo]);
    const v: MaterialVariant = structure ? 'structure' : 'default';
    const mats = useMemo(() => [materialFor(wall.left, q, v), materialFor(wall.right, q, v), materialFor('plaster', q, v)], [wall.left, wall.right, q, v]);
    return <mesh geometry={geo} material={mats} castShadow={shadows} receiveShadow={shadows} userData={{ pick: 'wall', id, level: levelId }} />;
  },
  (a, b) => a.wall === b.wall && a.openings === b.openings && a.q === b.q && a.maxY === b.maxY && a.structure === b.structure && a.shadows === b.shadows && fpKey(a.fp) === fpKey(b.fp),
);

const CapMesh = memo(function CapMesh({ poly, height, q, structure }: { poly: Vec2[]; height: number; q: Quality; structure: boolean }) {
  const geo = useMemo(() => prismGeometry(poly, 0, height, false), [poly, height]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={materialFor('plaster', q, structure ? 'structure' : 'default')} />;
});

const OPENING_SLOTS: Record<string, string> = { glass: 'glass-clear', handle: 'brass', cushion: 'linen-oat' };

const OpeningMesh = memo(function OpeningMesh({ id, wall, opening, q, cut, levelId }: { id: string; wall: Wall; opening: Opening; q: Quality; cut: number; levelId: string }) {
  const span = openingSpan(wall, opening);
  const fitted: Opening = { ...opening, offset: span.center, width: span.end - span.start };
  const geos = useMemo(() => partsGeometry(openingParts(fitted, wall.thickness), q), [fitted.kind, fitted.width, fitted.height, fitted.sill, fitted.flip, wall.thickness, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  if (cut < fitted.sill + 0.05) return null;
  const t = openingTransform(wall, span.center);
  return (
    <group position={t.position} rotation={[0, t.rotationY, 0]} userData={{ pick: 'opening', id, level: levelId }}>
      {[...geos.entries()].map(([slot, g]) => (
        <mesh key={slot} geometry={g} material={materialFor(slot === 'frame' || slot === 'leaf' ? opening.frame : (OPENING_SLOTS[slot] ?? 'wood-white'), q)} />
      ))}
    </group>
  );
});

// ───────────────────────────────── items
const ItemMesh = memo(function ItemMesh({ id, item, q, levelId, shadows, selected }: { id: string; item: Item; q: Quality; levelId: string; shadows: boolean; selected: boolean }) {
  const c = catalogItem(item.cat);
  const size = itemSize(item);
  // Sculpted models replace the built-in shape once they have loaded.
  const model = useModel(c?.model);
  const matOf = (slot: string) => materialFor(item.mats?.[slot] ?? { mat: c?.slots[slot] ?? 'paint-warm-white' }, q);
  if (model && c) {
    const parts = fitModel(model, size, c.margin);
    return (
      <group position={item.pos} rotation={[0, item.rot, 0]} userData={{ pick: 'item', id, level: levelId }}>
        {c.pet ? (
          <Pet parts={parts} size={size} matOf={matOf} shadows={shadows} selected={selected} />
        ) : (
          parts.map((part) => (
            <group key={part.name} position={part.pivot}>
              {[...part.slots.entries()].map(([slot, g]) => (
                <mesh key={slot} geometry={g} material={matOf(slot)} castShadow={shadows} receiveShadow={shadows} />
              ))}
            </group>
          ))
        )}
      </group>
    );
  }
  const geos = itemGeometry(item.cat, size, q);
  return (
    <group position={item.pos} rotation={[0, item.rot, 0]} userData={{ pick: 'item', id, level: levelId }}>
      {[...geos.entries()].map(([slot, g]) => (
        <mesh key={slot} geometry={g} material={matOf(slot)} castShadow={shadows && !c?.flat} receiveShadow={shadows} />
      ))}
    </group>
  );
});

// ───────────────────────────────── areas, roofs, stairs
const AREA_THICKNESS: Record<Area['kind'], number> = { terrace: 0.12, pool: 0, driveway: 0.04, lawn: 0.03, path: 0.05, balcony: 0.2, deck: 0.18, 'garden-bed': 0.32 };

const AreaMesh = memo(function AreaMesh({ id, area, q, levelId }: { id: string; area: Area; q: Quality; levelId: string }) {
  const geo = useMemo(() => {
    if (area.poly.length < 3) return null;
    if (area.kind === 'pool') return poolGeometry(area.poly, Math.max(0.8, area.depth ?? 1.5));
    if (area.kind === 'balcony') return prismGeometry(area.poly, -(area.depth ?? 0.2), 0.02);
    return prismGeometry(area.poly, 0, AREA_THICKNESS[area.kind]);
  }, [area.poly, area.kind, area.depth]);
  useEffect(() => () => geo?.dispose(), [geo]);
  const railing = useMemo(() => (area.kind === 'balcony' ? partsGeometry(railingParts(area.poly), q) : null), [area.kind, area.poly, q]);
  useEffect(() => () => railing?.forEach((g) => g.dispose()), [railing]);
  if (!geo) return null;
  const material = area.kind === 'pool' ? [materialFor('pool-tile', q), materialFor('water', q), materialFor(area.finish, q)] : materialFor(area.finish, q);
  return (
    <group userData={{ pick: 'area', id, level: levelId }}>
      <mesh geometry={geo} material={material} receiveShadow />
      {railing ? [...railing.entries()].map(([slot, g]) => <mesh key={slot} geometry={g} material={materialFor(slot === 'glass' ? 'glass-clear' : 'metal-black', q)} />) : null}
    </group>
  );
});

function railingParts(poly: Vec2[]) {
  const parts: import('../catalog/furniture').Part[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.2) continue;
    const ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    parts.push({ s: 'box', slot: 'glass', p: [m[0], 0.55, m[1]], d: [L, 0.9, 0.015], r: [0, ang, 0] });
    parts.push({ s: 'box', slot: 'rail', p: [m[0], 1.02, m[1]], d: [L, 0.04, 0.05], r: [0, ang, 0] });
  }
  return parts;
}

const RoofMesh = memo(function RoofMesh({
  id,
  roof,
  walls,
  baseY,
  q,
  levelId,
  shadows,
}: {
  id: string;
  roof: Roof;
  walls: [string, Wall][];
  baseY: number;
  q: Quality;
  levelId: string;
  shadows: boolean;
}) {
  const footprint = useMemo(() => footprintBounds(mainBuilding(walls.map(([, w]) => w))), [walls]);
  const geo = useMemo(() => (footprint.length || roof.poly?.length ? roofGeometry(roof, footprint, baseY) : null), [roof, footprint, baseY]);
  useEffect(() => () => geo?.dispose(), [geo]);
  if (!geo) return null;
  return (
    <mesh
      geometry={geo}
      material={[materialFor(roof.finish, q, 'double'), materialFor('plaster', q, 'double')]}
      castShadow={shadows}
      receiveShadow={shadows}
      userData={{ pick: 'roof', id, level: levelId }}
    />
  );
});

const StairMesh = memo(function StairMesh({ id, stair, rise, q, levelId }: { id: string; stair: Stair; rise: number; q: Quality; levelId: string }) {
  const geos = useMemo(() => partsGeometry(stairParts(stair, rise), q), [stair, rise, q]);
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  return (
    <group position={[stair.pos[0], 0, stair.pos[1]]} rotation={[0, stair.rot, 0]} userData={{ pick: 'stair', id, level: levelId }}>
      {[...geos.entries()].map(([slot, g]) => (
        <mesh key={slot} geometry={g} material={materialFor(slot === 'rail' ? 'metal-black' : slot === 'glass' ? 'glass-clear' : stair.finish, q)} castShadow />
      ))}
    </group>
  );
});

// ───────────────────────────────── lamps light the room at dusk
function LampLights({ levels, preset, quality, phase }: { levels: LevelInfo[]; preset: LightingPreset; quality: Quality; phase: number }) {
  const spec = LIGHTING[preset];
  const lamps = useMemo(() => {
    const out: { pos: Vec3; key: string }[] = [];
    for (const info of levels)
      for (const [id, it] of info.items) {
        const c = catalogItem(it.cat);
        if (!c?.light) continue;
        const [w, h, d] = itemSize(it);
        // The bulb, turned with the piece (an arc lamp shines away from its base).
        const [fx, fy, fz] = c.lightAt ?? [0, 0.8, 0];
        const cos = Math.cos(it.rot);
        const sin = Math.sin(it.rot);
        const lx = fx * w;
        const lz = fz * d;
        out.push({ key: id, pos: [it.pos[0] + lx * cos + lz * sin, info.level.elevation + it.pos[1] + h * fy, it.pos[2] - lx * sin + lz * cos] });
      }
    return out.slice(0, quality === 'high' ? 6 : 3);
  }, [levels, quality]);
  if (spec.lamps <= 0 || quality === 'low' || phase < PHASE_FURNISHED) return null;
  return (
    <>
      {lamps.map((l) => (
        <pointLight key={l.key} position={l.pos} color="#FFC98A" intensity={spec.lamps * 4} distance={7} decay={2} />
      ))}
    </>
  );
}

// ───────────────────────────────── selection outlines
function SelectionBox({ doc, levels, id, color, dashed }: { doc: HouseDoc; levels: LevelInfo[]; id: string | null; color: string; dashed?: boolean }) {
  const box = useMemo(() => (id ? selectionBounds(doc, levels, id) : null), [doc, levels, id]);
  const geo = useMemo(() => (box ? new EdgesGeometry(new BoxGeometry(box.size[0] + 0.04, box.size[1] + 0.04, box.size[2] + 0.04)) : null), [box]);
  const mat = useMemo(() => new LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: dashed ? 0.75 : 1 }), [color, dashed]);
  useEffect(() => () => geo?.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  if (!box || !geo) return null;
  return <lineSegments geometry={geo} material={mat} position={box.center} rotation={[0, box.rot, 0]} renderOrder={999} />;
}

export function selectionBounds(doc: HouseDoc, levels: LevelInfo[], id: string): { center: Vec3; size: Vec3; rot: number } | null {
  const e = doc[id];
  if (!e) return null;
  const elev = (lv: string) => levels.find((l) => l.id === lv)?.level.elevation ?? 0;
  if (e.type === 'item') {
    const s = itemSize(e);
    return { center: [e.pos[0], elev(e.level) + e.pos[1] + s[1] / 2, e.pos[2]], size: s, rot: e.rot };
  }
  if (e.type === 'wall') {
    const L = wallLength(e);
    const m = add(e.a, scale(wallDir(e), L / 2));
    const d = wallDir(e);
    return { center: [m[0], elev(e.level) + e.height / 2, m[1]], size: [L, e.height, e.thickness], rot: Math.atan2(-d[1], d[0]) };
  }
  if (e.type === 'opening') {
    const w = doc[e.wall];
    if (!w || w.type !== 'wall') return null;
    const span = openingSpan(w, e);
    const t = openingTransform(w, span.center);
    return { center: [t.position[0], elev(w.level) + e.sill + e.height / 2, t.position[2]], size: [span.end - span.start, e.height, w.thickness + 0.06], rot: t.rotationY };
  }
  if (e.type === 'stair') return { center: [e.pos[0], elev(e.level) + 1.4, e.pos[1]], size: [e.width, 2.8, e.length], rot: e.rot };
  return null;
}

/** Plan-space corners of a rotated rectangle (matches three's Y rotation). */
export function boxCorners(cx: number, cz: number, w: number, d: number, rot: number): Vec2[] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const pt = (lx: number, lz: number): Vec2 => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  return [pt(-w / 2, -d / 2), pt(w / 2, -d / 2), pt(w / 2, d / 2), pt(-w / 2, d / 2)];
}
