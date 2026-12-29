import { LinearGradient } from 'expo-linear-gradient';
import { type ReactNode, useEffect, useState } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as Shade, Path, Stop } from 'react-native-svg';
import { Tap, Text } from './components';
import { space } from './tokens';

export const INK = '#1F2A52';
const PINK = ['#E2478B', '#C2286A'] as const;

const hole = (x: number, y: number, r = 3.6) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const SHAPES = {
  /** A luggage label: its tip points to what it hangs on, right or left. */
  right: (w: number, h: number) => `M3 0H${w - 13}L${w} ${h * 0.28}V${h * 0.72}L${w - 13} ${h}H3Q0 ${h} 0 ${h - 3}V3Q0 0 3 0Z${hole(w - 13, h / 2)}`,
  /** Hangs from a string above it. */
  hang: (w: number, h: number) => `M${w * 0.24} 0H${w * 0.76}L${w} 16V${h - 3}Q${w} ${h} ${w - 3} ${h}H3Q0 ${h} 0 ${h - 3}V16Z${hole(w / 2, 13)}`,
  card: (w: number, h: number) => `M6 0H${w - 6}Q${w} 0 ${w} 6V${h - 6}Q${w} ${h} ${w - 6} ${h}H6Q0 ${h} 0 ${h - 6}V6Q0 0 6 0Z`,
} as const;

/** A piece of cream paper cut to what is written on it. */
export function Paper({ shape, children, style }: { shape: keyof typeof SHAPES; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const d = size && SHAPES[shape](size.w, size.h);
  return (
    <View onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={style}>
      {size && d ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, start: 0 }}>
          <Svg width={size.w} height={size.h + 5} viewBox={`0 0 ${size.w} ${size.h + 5}`}>
            <Defs>
              <Shade id="paper" x1="0" y1="0" x2="1" y2="0.25">
                <Stop offset="0" stopColor="#F4E6C8" />
                <Stop offset="0.35" stopColor="#FDF6E6" />
                <Stop offset="1" stopColor="#F6EAD0" />
              </Shade>
            </Defs>
            <Path d={d} fill="rgba(20,16,40,0.3)" fillRule="evenodd" transform="translate(0 4)" />
            <Path d={d} fill="url(#paper)" fillRule="evenodd" />
          </Svg>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Swings a little on its string. */
export function Sway({ children, style, drop }: { children: ReactNode; style?: StyleProp<ViewStyle>; drop: number }) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    turn.value = -2.4;
    turn.value = withRepeat(withTiming(2.2, { duration: 5200, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduced, turn]);
  const swing = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return <Animated.View style={[style, { transformOrigin: `50% ${-drop}px` }, swing]}>{children}</Animated.View>;
}

/** The one thing to do on a page: a pink key that goes down under the finger. */
export function MainKey({ label, onPress, testID, style, disabled }: { label: string; onPress: () => void; testID?: string; style?: StyleProp<ViewStyle>; disabled?: boolean }) {
  return (
    <Tap
      onPress={onPress}
      accessibilityLabel={label}
      testID={testID}
      disabled={disabled}
      pressScale={0.97}
      style={[{ height: 54, borderRadius: 27, backgroundColor: '#841A4A', paddingBottom: 4 }, style]}
    >
      <LinearGradient
        colors={PINK}
        style={{ flex: 1, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[5], borderTopWidth: 1, borderColor: 'rgba(255,200,222,0.6)' }}
      >
        <Text variant="subhead" color="#FFF6E4" align="center" numberOfLines={1} style={{ fontSize: 18 }}>
          {label}
        </Text>
      </LinearGradient>
    </Tap>
  );
}

/** A street sign of Sidi Bou Saïd: blue enamel with a white line. */
export function Enamel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: '#17529C', borderRadius: 6, padding: 2.5 }, style]}>
      <View style={{ borderWidth: 1.5, borderColor: '#F4ECD9', borderRadius: 4, paddingHorizontal: space[3], paddingVertical: 4 }}>{children}</View>
    </View>
  );
}
