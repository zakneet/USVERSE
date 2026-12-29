import type { LucideIcon } from 'lucide-react-native';
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { useStore } from 'zustand';
import { Sticker, Tap, Text } from '@/design/components';
import type { Hud } from '../hud';
import type { World } from '../world';

/** Buttons and plates that lie over the 3D picture: dark glass with a warm rim, readable by day and by night. */
export const GLASS = 'rgba(28,16,26,0.58)';
export const RIM = 'rgba(255,214,160,0.34)';
export const CREAM = '#FFF3E0';
export const GOLD = '#FFCB74';
export const ROSE = '#F2718F';
export const SHADE = { textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } } as const;

export const useHud = <T,>(world: World, pick: (h: Hud) => T) => useStore(world.hud, pick);

export function Plate({ children, style, testID, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string; tone?: 'gold' | 'rose' }) {
  return (
    <View
      testID={testID}
      style={[
        {
          backgroundColor: GLASS,
          borderColor: tone === 'gold' ? 'rgba(255,203,116,0.8)' : tone === 'rose' ? 'rgba(242,113,143,0.85)' : RIM,
          borderWidth: 1,
          borderRadius: 18,
          paddingHorizontal: 12,
          paddingVertical: 8,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** A round button: an icon or an emoji, with the key that does the same on a keyboard. */
export function Round({
  icon: Icon,
  emoji,
  label,
  size = 50,
  onPress,
  onHold,
  on,
  tone,
  hint,
  mirror,
  testID,
}: {
  icon?: LucideIcon;
  emoji?: string;
  label: string;
  size?: number;
  onPress?: () => void;
  onHold?: (down: boolean) => void;
  on?: boolean;
  tone?: 'gold' | 'rose';
  hint?: string;
  mirror?: boolean;
  testID?: string;
}) {
  const inside = (
    <>
      {Icon ? (
        <Icon size={Math.round(size * 0.44)} color={on ? '#3A2210' : CREAM} strokeWidth={2.1} style={mirror ? { transform: [{ scaleX: -1 }] } : undefined} />
      ) : emoji ? (
        <Sticker emoji={emoji} size={Math.round(size * 0.56)} />
      ) : null}
      {hint ? <KeyHint text={hint} style={{ position: 'absolute', bottom: -6, end: -4 }} /> : null}
    </>
  );
  const bg = tone === 'gold' ? 'rgba(214,138,44,0.92)' : tone === 'rose' ? 'rgba(214,72,108,0.92)' : on ? 'rgba(255,203,116,0.9)' : GLASS;
  const look = { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: 1, borderColor: RIM } as const;
  if (onHold)
    return (
      <Hold onHold={onHold} label={label} testID={testID} style={look}>
        {inside}
      </Hold>
    );
  return (
    <Tap
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      testID={testID}
      onPress={onPress}
      pressScale={0.9}
      hitSlop={size < 44 ? { top: (44 - size) / 2, bottom: (44 - size) / 2, left: (44 - size) / 2, right: (44 - size) / 2 } : undefined}
      style={look}
    >
      {inside}
    </Tap>
  );
}

/** Down for as long as the finger stays. Several can be held at once, while the other thumb steers. */
export function Hold({ onHold, label, testID, style, children }: { onHold: (down: boolean) => void; label: string; testID?: string; style: ViewStyle; children?: ReactNode }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const latest = useRef(onHold);
  const [down, setDown] = useState(false);
  useEffect(() => {
    latest.current = onHold;
  });
  useEffect(() => {
    const el = box.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    let finger: number | null = null;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const press = (e: PointerEvent) => {
      if (finger !== null) return;
      finger = e.pointerId;
      try {
        el.setPointerCapture(finger);
      } catch {
        // The finger is already gone.
      }
      setDown(true);
      latest.current(true);
    };
    const lift = (e: PointerEvent) => {
      if (e.pointerId !== finger) return;
      finger = null;
      setDown(false);
      latest.current(false);
    };
    // A short press for keyboards and screen readers, which have no finger to leave there.
    const pulse = () => {
      latest.current(true);
      soon = setTimeout(() => latest.current(false), 140);
    };
    const click = (e: MouseEvent) => e.detail === 0 && pulse();
    const key = (e: KeyboardEvent) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
      e.preventDefault();
      pulse();
    };
    const no = (e: Event) => e.preventDefault();
    const on = { pointerdown: press, pointerup: lift, pointercancel: lift, lostpointercapture: lift, click, keydown: key, contextmenu: no };
    for (const [k, f] of Object.entries(on)) el.addEventListener(k, f as EventListener);
    return () => {
      for (const [k, f] of Object.entries(on)) el.removeEventListener(k, f as EventListener);
      clearTimeout(soon);
      if (finger !== null) latest.current(false);
    };
  }, []);
  return (
    <View
      ref={box}
      role="button"
      aria-label={label}
      tabIndex={0}
      testID={testID}
      style={[
        style,
        { transform: [{ scale: down ? 0.9 : 1 }] },
        { touchAction: 'none', userSelect: 'none', cursor: 'pointer', transitionProperty: 'transform', transitionDuration: '90ms' } as unknown as ViewStyle,
      ]}
    >
      {children}
    </View>
  );
}

export function KeyHint({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[{ minWidth: 20, paddingHorizontal: 5, height: 18, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: CREAM }, style]}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Text variant="caption" weight="bold" color="#3A2210" style={{ fontSize: 11, lineHeight: 14 }}>
        {text}
      </Text>
    </View>
  );
}

/** What one can do right here, in words. */
export function Offer({ emoji, label, onPress, tone, hint, testID }: { emoji: string; label: string; onPress: () => void; tone?: 'gold' | 'rose'; hint?: string; testID?: string }) {
  return (
    <Tap onPress={onPress} accessibilityLabel={label} testID={testID} pressScale={0.94}>
      <Plate
        tone={tone ?? 'gold'}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 9,
          paddingVertical: 7,
          paddingEnd: 15,
          borderRadius: 26,
          backgroundColor: tone === 'rose' ? 'rgba(170,44,80,0.86)' : 'rgba(40,22,30,0.8)',
        }}
      >
        <Sticker emoji={emoji} size={30} />
        <Text variant="bodyStrong" color={CREAM} numberOfLines={1} style={{ maxWidth: 210 }}>
          {label}
        </Text>
        {hint ? <KeyHint text={hint} /> : null}
      </Plate>
    </Tap>
  );
}
