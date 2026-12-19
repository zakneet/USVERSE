import { useId } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from '../theme';

/**
 * The soft pastel glow behind every screen: three blurred colour clouds that stay
 * put while the page scrolls. Purely decorative.
 */
export function Backdrop({ tint }: { tint?: string }) {
  const { dark, accent } = useTheme();
  const { width, height } = useWindowDimensions();
  // Each backdrop needs its own gradient ids: on the web a pushed screen would otherwise
  // point at the copy inside the hidden screen below it and draw nothing.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const blobs = dark
    ? [
        { c: '#5B3FA8', o: 0.38, x: 0.05, y: 0.02, r: 0.85 },
        { c: '#8A3B5C', o: 0.3, x: 1.0, y: 0.18, r: 0.75 },
        { c: tint ?? accent.base, o: 0.14, x: 0.3, y: 0.78, r: 0.9 },
      ]
    : [
        { c: '#DDD3FF', o: 0.85, x: 0.0, y: 0.0, r: 0.9 },
        { c: '#FFD2BF', o: 0.6, x: 1.05, y: 0.14, r: 0.8 },
        { c: tint ?? '#F8C6D6', o: 0.42, x: 0.25, y: 0.82, r: 0.95 },
      ];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        <Defs>
          {blobs.map((b, i) => (
            <RadialGradient key={i} id={`bd${uid}${i}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={b.c} stopOpacity={b.o} />
              <Stop offset="0.55" stopColor={b.c} stopOpacity={b.o * 0.45} />
              <Stop offset="1" stopColor={b.c} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {blobs.map((b, i) => (
          <Ellipse key={i} cx={b.x * width} cy={b.y * height} rx={b.r * Math.max(width, 420)} ry={b.r * Math.max(width, 420) * 0.85} fill={`url(#bd${uid}${i})`} />
        ))}
      </Svg>
    </View>
  );
}
