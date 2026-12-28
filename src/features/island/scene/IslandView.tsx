import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { NeutralToneMapping, type Camera, MeshLambertMaterial, PCFShadowMap, SRGBColorSpace, Vector3 } from 'three';
import type { UnlockKey } from '@/features/universe/progress';
import type { Biome, Profile } from '@/lib/types';
import type { Play, Star } from '../games';
import { clamp, groundHeight, type Point } from '../model';
import type { Light } from '../sky';
import type { IslandWorld } from '../world';
import type { Assets } from './assets';
import { type Burst, Gift, Hearts, Marker, Shower } from './Effects';
import { Mochi } from './Mochi';
import { Person, PERSON_HEIGHT } from './Person';
import { type IslandPlace, Scenery } from './Scenery';
import { Pace, Sky } from './Sky';

export type Tag = { x: SharedValue<number>; y: SharedValue<number>; on: SharedValue<number> };
const tmp = new Vector3();
const tmp2 = new Vector3();

/** Runs the island, then places the camera behind me and the name tags over our heads. */
function Driver({ world, camera, tag, onFrame }: { world: IslandWorld; camera: RefObject<Camera | null>; tag: Tag; onFrame: () => void }) {
  const three = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const look = useRef<Vector3 | null>(null);
  const zoom = useRef(world.camera.dist);
  const frame = useRef(onFrame);
  frame.current = onFrame;
  useEffect(() => {
    camera.current = three;
  }, [camera, three]);
  useFrame((_, delta) => {
    world.update(delta);
    const { me, partner, camera: cam } = world;
    const dt = Math.min(delta, 0.1);
    const close = world.hugging > 0;
    tmp.set(me.x, me.y + 0.95, me.z);
    if (close) tmp.lerp(tmp2.set(partner.x, partner.y + 0.95, partner.z), 0.5);
    look.current ??= tmp.clone();
    look.current.lerp(tmp, 1 - Math.exp(-dt * 9));
    zoom.current += ((close ? Math.min(3.9, cam.dist) : cam.dist) - zoom.current) * (1 - Math.exp(-dt * 5));
    const d = zoom.current;
    const l = look.current;
    const x = l.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * d;
    const z = l.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * d;
    const inside = Math.hypot(x, z) < 15;
    const y = Math.max(l.y + Math.sin(cam.pitch) * d, inside ? groundHeight(x, z) + 0.5 : -99);
    three.position.set(x, y, z);
    three.lookAt(l);
    three.updateMatrixWorld();
    if (world.partnerHere) {
      tmp.set(partner.x, partner.y + PERSON_HEIGHT + 0.22, partner.z).project(three);
      tag.x.value = ((tmp.x + 1) / 2) * size.width;
      tag.y.value = ((1 - tmp.y) / 2) * size.height;
      tag.on.value = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1 ? 1 : 0;
    } else tag.on.value = 0;
    frame.current();
  }, -1);
  return null;
}

/** Where a ray from the screen meets the ground. */
function groundAt(camera: Camera, nx: number, ny: number): Point | null {
  tmp.set(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
  const o = camera.position;
  let last = 0;
  for (let d = 0.5; d < 60; d += 0.25) {
    const x = o.x + tmp.x * d;
    const z = o.z + tmp.z * d;
    if (Math.hypot(x, z) < 16 && o.y + tmp.y * d < groundHeight(x, z)) {
      const m = (last + d) / 2;
      return { x: o.x + tmp.x * m, z: o.z + tmp.z * m };
    }
    last = d;
  }
  return null;
}

export function IslandView({
  world,
  assets,
  biome,
  has,
  places,
  light,
  me,
  partner,
  here,
  game,
  stars,
  gameClock,
  burst,
  onFrame,
  still,
  tag,
  label,
  catJoy,
  cat,
}: {
  world: IslandWorld;
  assets: Assets;
  biome: Biome;
  has: ReadonlySet<UnlockKey>;
  places: readonly IslandPlace[];
  light: Light;
  me: Profile;
  partner: Profile | null;
  here: boolean;
  game: Play;
  stars: readonly Star[];
  gameClock: () => number;
  burst: RefObject<Burst | null>;
  onFrame: () => void;
  still: boolean;
  tag: Tag;
  label: string;
  catJoy: boolean;
  cat: Point;
}) {
  const camera = useRef<Camera | null>(null);
  const size = useRef({ width: 1, height: 1 });
  // 0 full, 1 fewer pixels, 2 no shadows: lowered when the phone struggles.
  const [ease, setEase] = useState(0);
  const material = useMemo(() => new MeshLambertMaterial({ vertexColors: true }), []);
  useEffect(() => () => material.dispose(), [material]);
  const shadows = ease < 2 && Platform.OS === 'web';

  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 10,
    onActivate: (e) => {
      if (!camera.current) return;
      const p = groundAt(camera.current, (e.x / size.current.width) * 2 - 1, 1 - (e.y / size.current.height) * 2);
      if (p) world.walkTo(p);
    },
  });
  const zoomBy = (k: number) => {
    world.camera.dist = clamp(world.camera.dist / k, 3.2, 17);
  };
  const orbit = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    minDistance: 6,
    onUpdate: (e) => {
      world.camera.yaw -= e.changeX * 0.0075;
      world.camera.pitch = clamp(world.camera.pitch + e.changeY * 0.005, 0.06, 1.25);
    },
  });
  const pinch = usePinchGesture({ runOnJS: true, onUpdate: (e) => zoomBy(e.scaleChange) });
  const gesture = useSimultaneousGestures(pinch, useExclusiveGestures(orbit, tap));

  const overlay = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = overlay.current as unknown as HTMLElement | null;
    const keys = new Set<string>();
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      zoomBy(Math.exp(-ev.deltaY * 0.0012));
    };
    const read = () => {
      const on = (...c: string[]) => (c.some((k) => keys.has(k)) ? 1 : 0);
      world.input = { f: on('ArrowUp', 'KeyW') - on('ArrowDown', 'KeyS'), s: on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA') };
    };
    const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]');
    const down = (ev: KeyboardEvent) => {
      if (typing(ev.target) || ev.ctrlKey || ev.metaKey || !/^(Arrow|Key[WASD]$)/.test(ev.code)) return;
      ev.preventDefault();
      keys.add(ev.code);
      read();
    };
    const up = (ev: KeyboardEvent) => {
      if (keys.delete(ev.code)) read();
    };
    const blur = () => {
      keys.clear();
      read();
    };
    el?.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      el?.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => {
        size.current = e.nativeEvent.layout;
      }}
    >
      <Canvas
        style={{ flex: 1 }}
        dpr={ease > 0 ? 1 : [1, 1.75]}
        shadows={shadows ? { type: PCFShadowMap } : false}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ fov: 48, near: 0.1, far: 400, position: [3, 4, 8] }}
        onCreated={({ gl }) => {
          gl.toneMapping = NeutralToneMapping;
          gl.toneMappingExposure = 0.98;
          gl.outputColorSpace = SRGBColorSpace;
        }}
      >
        <Driver world={world} camera={camera} tag={tag} onFrame={onFrame} />
        <Pace onSlow={() => setEase((v) => Math.min(2, v + 1))} />
        <Sky light={light} assets={assets} world={world} shadows={shadows ? 2048 : 0} still={still} />
        <Scenery assets={assets} biome={biome} has={has} night={light.night} places={places} world={world} material={material} shadows={shadows} still={still} />
        <Person assets={assets} spec={me.avatar} accent={me.accent} seed={0} actor={world.me} other={world.partner} world={world} material={material} shadows={shadows} />
        {here && partner ? (
          <Person assets={assets} spec={partner.avatar} accent={partner.accent} seed={3} actor={world.partner} other={world.me} world={world} material={material} shadows={shadows} />
        ) : null}
        {has.has('mochi') ? <Mochi world={world} shadows={shadows} happy={catJoy} position={cat} /> : null}
        {stars.length && game.kind === 'stars' ? <Shower key={game.id} assets={assets} stars={stars} clock={gameClock} caught={game.caught} /> : null}
        {game.kind === 'hunt' ? <Gift key={game.id} assets={assets} material={material} game={game} mine={game.hider === me.id} shadows={shadows} /> : null}
        <Hearts assets={assets} material={material} handle={burst} />
        <Marker world={world} />
      </Canvas>
      <GestureDetector gesture={gesture}>
        <View ref={overlay} style={StyleSheet.absoluteFill} collapsable={false} accessibilityLabel={label} />
      </GestureDetector>
    </View>
  );
}

/** A thumb stick to walk with. */
export function WalkStick({ world, size = 112, label }: { world: IslandWorld; size?: number; label: string }) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const r = size / 2;
  const move = (tx: number, ty: number) => {
    const l = Math.hypot(tx, ty);
    const k = l > r ? r / l : 1;
    x.value = tx * k;
    y.value = ty * k;
    world.input = { f: (-ty * k) / r, s: (tx * k) / r };
  };
  const pad = usePanGesture({ runOnJS: true, minDistance: 0, onUpdate: (e) => move(e.translationX, e.translationY), onFinalize: () => move(0, 0) });
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  return (
    <GestureDetector gesture={pad}>
      <View accessibilityLabel={label} style={[styles.pad, { width: size, height: size, borderRadius: r }]} testID="island-stick">
        <Animated.View style={[{ width: size * 0.44, height: size * 0.44, borderRadius: size, backgroundColor: 'rgba(255,255,255,0.94)' }, knob]} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ pad: { backgroundColor: 'rgba(255,255,255,0.25)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.65)', alignItems: 'center', justifyContent: 'center' } });
