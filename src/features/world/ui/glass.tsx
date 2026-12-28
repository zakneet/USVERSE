import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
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
  const bg = tone === 'gold' ? 'rgba(214,138,44,0.92)' : tone === 'rose' ? 'rgba(214,72,108,0.92)' : on ? 'rgba(255,203,116,0.9)' : GLASS;
  return (
    <Tap
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      testID={testID}
      onPress={onPress}
      onPressIn={onHold ? () => onHold(true) : undefined}
      onPressOut={onHold ? () => onHold(false) : undefined}
      pressScale={0.9}
      hitSlop={size < 44 ? { top: (44 - size) / 2, bottom: (44 - size) / 2, left: (44 - size) / 2, right: (44 - size) / 2 } : undefined}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, borderWidth: 1, borderColor: RIM }}
    >
      {Icon ? (
        <Icon size={Math.round(size * 0.44)} color={on ? '#3A2210' : CREAM} strokeWidth={2.1} style={mirror ? { transform: [{ scaleX: -1 }] } : undefined} />
      ) : emoji ? (
        <Sticker emoji={emoji} size={Math.round(size * 0.56)} />
      ) : null}
      {hint ? <KeyHint text={hint} style={{ position: 'absolute', bottom: -6, end: -4 }} /> : null}
    </Tap>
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
