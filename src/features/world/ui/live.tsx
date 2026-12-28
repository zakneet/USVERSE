import { type ComponentRef, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Vector3 } from 'three';
import { Text } from '@/design/components';
import type { World } from '../world';
import { CREAM, GLASS, RIM } from './glass';

const p = new Vector3();
type Dom = { style: { transform: string; opacity: string } } | null;
/** Runs with every picture, outside React: these move sixty times a second. */
function useFrames(f: () => void) {
  const latest = useRef(f);
  useEffect(() => {
    latest.current = f;
  });
  useEffect(() => {
    let id = 0;
    const loop = () => {
      latest.current();
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
}

/** The ring under the thumb. */
export function StickView({ world }: { world: World }) {
  const base = useRef<ComponentRef<typeof View>>(null);
  const knob = useRef<ComponentRef<typeof View>>(null);
  useFrames(() => {
    const { stick } = world.input;
    const b = base.current as unknown as Dom;
    const k = knob.current as unknown as Dom;
    if (!b || !k) return;
    b.style.opacity = stick.on ? '1' : '0';
    if (!stick.on) return;
    b.style.transform = `translate(${stick.cx - 58}px, ${stick.cy - 58}px)`;
    k.style.transform = `translate(${stick.x * 36}px, ${-stick.y * 36}px)`;
  });
  return (
    <View
      ref={base}
      pointerEvents="none"
      // rtl: physical (follows the finger, in screen pixels)
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 116,
        height: 116,
        borderRadius: 58,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: 0,
        backgroundColor: 'rgba(28,16,26,0.28)',
        borderWidth: 1.5,
        borderColor: RIM,
      }}
    >
      <View ref={knob} style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(255,243,224,0.85)' }} />
    </View>
  );
}

/** My partner's name above their head, or at the edge of the picture when they are behind. */
export function NameTag({ world, name }: { world: World; name: string }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  useFrames(() => {
    const el = box.current as unknown as Dom;
    if (!el) return;
    const i = world.island;
    const show = !!i?.tag.on && world.level === i;
    if (!show) {
      el.style.opacity = '0';
      return;
    }
    const { clientWidth: w, clientHeight: h } = world.setup.canvas;
    p.copy(i.tag.at).project(i.camera);
    const behind = p.z > 1;
    const out = behind || Math.abs(p.x) > 0.94 || Math.abs(p.y) > 0.94;
    let [x, y] = [p.x, p.y];
    if (out) {
      if (behind) [x, y] = [-x, -y];
      const k = 0.9 / Math.max(Math.abs(x), Math.abs(y), 0.01);
      x *= k;
      y *= k * 0.8;
    }
    el.style.opacity = '1';
    el.style.transform = `translate(${((x + 1) / 2) * w - 80}px, ${((1 - y) / 2) * h - 34}px)`;
  });
  return (
    <View
      ref={box}
      pointerEvents="none"
      // rtl: physical (follows a point of the 3D picture)
      style={{ position: 'absolute', left: 0, top: 0, width: 160, alignItems: 'center', opacity: 0 }}
    >
      <View style={{ backgroundColor: GLASS, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, borderWidth: 1, borderColor: RIM }}>
        <Text variant="caption" weight="medium" color={CREAM} numberOfLines={1}>
          {name}
        </Text>
      </View>
    </View>
  );
}
