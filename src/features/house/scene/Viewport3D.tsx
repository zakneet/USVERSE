import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace } from 'three';
import { metaOf } from '../model/derive';
import type { HouseDoc, Vec2 } from '../model/types';
import type { Quality } from './build';
import type { CameraRig, PickHit } from './CameraRig';
import { Effects } from './Effects';
import { HouseScene, type SceneOptions } from './HouseScene';
import { usePhoto } from './photo';
import { PhotoRender } from './PhotoRender';

const DPR: Record<Quality, number> = { low: 1, medium: 1.5, high: 2 };

/** Keeps the rig in sync with the R3F camera and drives easing frames. */
function RigDriver({ rig }: { rig: CameraRig }) {
  const { camera, scene, gl, size, invalidate } = useThree();
  useEffect(() => {
    rig.camera = camera;
    rig.scene = scene;
    rig.gl = gl;
    rig.invalidate = invalidate;
    invalidate();
  }, [rig, camera, scene, gl, invalidate]);
  useEffect(() => {
    rig.size = { width: size.width, height: size.height };
  }, [rig, size.width, size.height]);
  useFrame((_, dt) => {
    const moving = rig.update(dt);
    rig.apply(camera);
    if (moving) invalidate();
  });
  return null;
}

export type ViewportHandlers = {
  /** `ground` is where the finger meets the active floor plane. */
  onTap: (hit: PickHit | null, ground: Vec2 | null) => void;
  /** Return true to drag (move an object, draw) instead of orbiting. */
  onDragStart: (hit: PickHit | null, ground: Vec2 | null) => boolean;
  onDrag: (ground: Vec2) => void;
  onDragEnd: () => void;
  /** Floor height used for drag projection. */
  dragPlaneY: number;
};

export function Viewport3D({ doc, opts, rig, handlers }: { doc: HouseDoc; opts: SceneOptions; rig: CameraRig; handlers: ViewportHandlers }) {
  const { t } = useTranslation();
  const photo = usePhoto((s) => s.status);
  const h = useRef(handlers);
  h.current = handlers;
  const dragging = useRef(false);
  const down = useRef<{ x: number; y: number } | null>(null);
  const shift = useRef(false);

  const tap = useTapGesture({ runOnJS: true, maxDistance: 10, onActivate: (e) => h.current.onTap(rig.pick(e.x, e.y), rig.groundPoint(e.x, e.y, h.current.dragPlaneY)) });
  const orbit = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    minDistance: 6,
    onBegin: (e) => {
      down.current = { x: e.x, y: e.y };
    },
    onActivate: () => {
      const d = down.current;
      dragging.current = !!d && !shift.current && h.current.onDragStart(rig.pick(d.x, d.y), rig.groundPoint(d.x, d.y, h.current.dragPlaneY));
    },
    onUpdate: (e) => {
      if (dragging.current) {
        const p = rig.groundPoint(e.x, e.y, h.current.dragPlaneY);
        if (p) h.current.onDrag(p);
      } else if (shift.current) rig.panBy(e.changeX, e.changeY);
      else rig.orbitBy(e.changeX, e.changeY);
    },
    onFinalize: () => {
      if (dragging.current) h.current.onDragEnd();
      dragging.current = false;
      down.current = null;
    },
  });
  const pan = usePanGesture({ runOnJS: true, minPointers: 2, onUpdate: (e) => rig.panBy(e.changeX, e.changeY) });
  const pinch = usePinchGesture({ runOnJS: true, onUpdate: (e) => rig.zoomBy(e.scaleChange) });
  const gesture = useSimultaneousGestures(pan, pinch, useExclusiveGestures(orbit, tap));

  // Development only: lets browser scripts aim the camera for visual checks.
  useEffect(() => {
    if (!__DEV__ || Platform.OS !== 'web') return;
    (window as unknown as { __houseRig?: CameraRig }).__houseRig = rig;
  }, [rig]);

  // Desktop: wheel zooms, shift + drag pans.
  const overlay = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = overlay.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      rig.zoomBy(Math.exp(-ev.deltaY * 0.0015));
    };
    const key = (ev: KeyboardEvent) => {
      shift.current = ev.shiftKey;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    return () => {
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
    };
  }, [rig]);

  return (
    <View style={styles.fill}>
      <Canvas
        style={styles.fill}
        frameloop="demand"
        dpr={[1, DPR[opts.quality]]}
        shadows={opts.quality === 'high' || (opts.quality === 'medium' && Platform.OS === 'web') ? { type: PCFShadowMap } : false}
        gl={{ antialias: opts.quality !== 'low', preserveDrawingBuffer: Platform.OS === 'web', powerPreference: 'high-performance' }}
        camera={{ fov: 42, near: 0.05, far: 900, position: [14, 12, 16] }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.outputColorSpace = SRGBColorSpace;
        }}
      >
        <RigDriver rig={rig} />
        <HouseScene doc={doc} opts={opts} rig={rig} />
        {opts.quality === 'high' && Platform.OS === 'web' ? <Effects /> : null}
        {photo === 'rendering' ? <PhotoRender preset={opts.lighting ?? metaOf(doc)[1].lighting} /> : null}
      </Canvas>
      <GestureDetector gesture={gesture}>
        <View ref={overlay} style={StyleSheet.absoluteFill} collapsable={false} accessibilityLabel={t('house.view3d')} />
      </GestureDetector>
    </View>
  );
}

/** Virtual joystick for first-person walks. */
export function WalkPad({ rig, size = 120 }: { rig: CameraRig; size?: number }) {
  const knob = useRef<ComponentRef<typeof View>>(null);
  const r = size / 2;
  const move = (tx: number, ty: number) => {
    const l = Math.hypot(tx, ty);
    const k = l > r ? r / l : 1;
    const x = tx * k;
    const y = ty * k;
    knob.current?.setNativeProps({ style: { transform: [{ translateX: x }, { translateY: y }] } });
    rig.move = { f: -y / r, s: x / r };
    rig.invalidate();
  };
  const pad = usePanGesture({ runOnJS: true, minDistance: 0, onUpdate: (e) => move(e.translationX, e.translationY), onFinalize: () => move(0, 0) });
  return (
    <GestureDetector gesture={pad}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: r,
          backgroundColor: 'rgba(255,255,255,0.22)',
          borderWidth: 1.5,
          borderColor: 'rgba(255,255,255,0.6)',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        accessibilityRole="adjustable"
      >
        <View ref={knob} style={{ width: size * 0.42, height: size * 0.42, borderRadius: size, backgroundColor: 'rgba(255,255,255,0.92)' }} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
