import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef } from 'react';
import { View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Vector3 } from 'three';
import { Text } from '@/design/components';
import type { Walkabout } from '../levels/walkabout';
import type { World } from '../world';
import { usePad } from '@/lib/pad';
import { CREAM, GLASS, RIM, useHud } from './glass';

const p = new Vector3();
const ORIGIN = { position: 'absolute', left: 0, top: 0 } as const; // rtl: physical (moved in screen pixels)
type Dom = { style: { transform: string; opacity: string } } | null;
/** Runs with every picture, outside React: these move sixty times a second. */
export function useFrames(f: () => void) {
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

const web = (o: object) => o as ViewStyle;
const WELL = web({
  backgroundImage: 'radial-gradient(circle at 50% 44%, rgba(14,7,13,0.62) 0%, rgba(24,13,22,0.5) 54%, rgba(58,38,52,0.62) 74%, rgba(255,228,192,0.16) 95%, rgba(255,228,192,0.34) 100%)',
  boxShadow: 'inset 0 3px 12px rgba(0,0,0,0.5), 0 5px 18px rgba(0,0,0,0.28)',
});
const CAP = web({
  backgroundImage: 'radial-gradient(circle at 36% 26%, #FFFDF6 0%, #F7E2C6 34%, #DDB88F 68%, #A8794F 100%)',
  boxShadow: '0 9px 16px rgba(0,0,0,0.45), inset 0 -4px 9px rgba(96,54,28,0.5), inset 0 3px 5px rgba(255,255,255,0.8)',
});
const DISH = web({
  backgroundImage: 'radial-gradient(circle at 60% 72%, #FFF6E6 0%, #E7C7A0 55%, #CFA57A 100%)',
  boxShadow: 'inset 0 3px 6px rgba(96,54,28,0.42), inset 0 -2px 3px rgba(255,255,255,0.65)',
});
const ARROWS = [ChevronUp, ChevronRight, ChevronDown, ChevronLeft];

/** The thumb stick: always there on a touch screen, and it comes to the thumb. */
export function StickView({ world }: { world: World }) {
  const by = useHud(world, (h) => h.by);
  const hand = usePad((p) => p.hand);
  const insets = useSafeAreaInsets();
  const base = useRef<ComponentRef<typeof View>>(null);
  const knob = useRef<ComponentRef<typeof View>>(null);
  const at = useRef({ x: 0, y: 0, kx: 0, ky: 0, o: 0 });
  useEffect(() => {
    world.input.hand = hand;
    world.input.safe = { left: insets.left, right: insets.right, bottom: insets.bottom };
  }, [world, hand, insets.left, insets.right, insets.bottom]);
  useFrames(() => {
    const { stick, steers } = world.input;
    const b = base.current as unknown as Dom;
    const k = knob.current as unknown as Dom;
    if (!b || !k) return;
    const p = at.current;
    const rest = world.input.home();
    const first = !p.x;
    const ease = (from: number, to: number, e: number) => (first ? to : from + (to - from) * e);
    // Under the thumb at once, home again gently.
    p.x = stick.on ? stick.cx : ease(p.x, rest.x, 0.2);
    p.y = stick.on ? stick.cy : ease(p.y, rest.y, 0.2);
    p.kx = ease(p.kx, stick.on ? stick.x : 0, 0.5);
    p.ky = ease(p.ky, stick.on ? stick.y : 0, 0.5);
    p.o = ease(p.o, !steers ? 0 : stick.on ? 1 : 0.72, 0.2);
    b.style.opacity = p.o.toFixed(2);
    const s = stick.r / 60;
    b.style.transform = `translate(${(p.x - 60).toFixed(1)}px, ${(p.y - 60).toFixed(1)}px) scale(${s.toFixed(3)})`;
    k.style.transform = `translate(${(p.kx * 31).toFixed(1)}px, ${(-p.ky * 31).toFixed(1)}px) perspective(260px) rotateX(${(p.ky * 26).toFixed(1)}deg) rotateY(${(p.kx * 26).toFixed(1)}deg)`;
  });
  if (by !== 'touch') return null;
  return (
    <View
      ref={base}
      pointerEvents="none"
      testID="stick"
      style={[{ ...ORIGIN, width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center', opacity: 0, borderWidth: 1.5, borderColor: 'rgba(255,224,184,0.42)' }, WELL]}
    >
      {ARROWS.map((Icon, i) => (
        <View key={i} style={{ position: 'absolute', transform: [{ rotate: '0deg' }, { translateX: [0, 47, 0, -47][i] }, { translateY: [-47, 0, 47, 0][i] }] }}>
          <Icon size={17} color="rgba(255,236,208,0.62)" strokeWidth={2.6} />
        </View>
      ))}
      <View ref={knob} style={[{ width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center' }, CAP]}>
        <View style={[{ width: 40, height: 40, borderRadius: 20 }, DISH]} />
      </View>
    </View>
  );
}

/** My partner's name above their head, or at the edge of the picture when they are behind. */
export function NameTag({ world, name }: { world: World; name: string }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  useFrames(() => {
    const el = box.current as unknown as Dom;
    if (!el) return;
    const i = world.level as Walkabout | null;
    if (!i?.tag?.on) {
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
    <View ref={box} pointerEvents="none" style={{ ...ORIGIN, width: 160, alignItems: 'center', opacity: 0 }}>
      <View style={{ backgroundColor: GLASS, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, borderWidth: 1, borderColor: RIM }}>
        <Text variant="caption" weight="medium" color={CREAM} numberOfLines={1}>
          {name}
        </Text>
      </View>
    </View>
  );
}
