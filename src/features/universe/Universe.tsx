import { memo, useEffect, useId, useMemo } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Avatar } from '@/design/components';
import type { AvatarSpec } from '@/design/components/avatar-spec';
import type { Biome } from '@/lib/types';
import { BIOME_SKY, unlocked } from './progress';

type Person = { avatar?: Partial<AvatarSpec> | null; accent?: string | null; name?: string };

/**
 * The couple's living universe: a floating island that grows with them.
 * Layered SVG + Reanimated transforms (no per-frame JS), so it stays smooth
 * on ordinary phones; motion is disabled when the OS asks for reduced motion.
 */
export const Universe = memo(function Universe({
  biome = 'floating-island',
  level = 1,
  width,
  height,
  me,
  partner,
  rounded = 32,
  label,
}: {
  biome?: Biome;
  level?: number;
  width: number;
  height: number;
  me?: Person | null;
  partner?: Person | null;
  rounded?: number;
  label?: string;
}) {
  const reduced = useReducedMotion();
  const sky = BIOME_SKY[biome];
  const has = useMemo(() => unlocked(level), [level]);
  const night = biome === 'space-planet' || biome === 'magic-forest';

  const bob = useSharedValue(0);
  const drift = useSharedValue(0);
  const orbit = useSharedValue(0);
  const twinkle = useSharedValue(0.4);
  useEffect(() => {
    if (reduced) return;
    bob.value = withRepeat(withSequence(withTiming(-6, { duration: 2600, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 2600, easing: Easing.inOut(Easing.sin) })), -1);
    drift.value = withRepeat(withTiming(1, { duration: 38000, easing: Easing.linear }), -1);
    orbit.value = withRepeat(withTiming(360, { duration: 16000, easing: Easing.linear }), -1);
    twinkle.value = withRepeat(withDelay(400, withSequence(withTiming(1, { duration: 1400 }), withTiming(0.35, { duration: 1400 }))), -1);
  }, [reduced, bob, drift, orbit, twinkle]);

  const islandStyle = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value }] }));
  const cloudA = useAnimatedStyle(() => ({ transform: [{ translateX: -120 + drift.value * (width + 240) }] }));
  const cloudB = useAnimatedStyle(() => ({ transform: [{ translateX: width + 60 - drift.value * (width + 260) }] }));
  const orbitStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${orbit.value}deg` }] }));
  const starStyle = useAnimatedStyle(() => ({ opacity: twinkle.value }));

  const iw = Math.min(width * 0.86, height * 1.35);
  const ih = iw * 0.62;
  const ix = (width - iw) / 2;
  const iy = height * 0.3;
  const stars = useMemo(() => Array.from({ length: night ? 26 : 10 }, (_, i) => ({ x: ((i * 97) % 100) / 100, y: ((i * 61) % 55) / 100, r: i % 3 === 0 ? 1.8 : 1.1 })), [night]);
  const avatarSize = Math.round(iw * 0.16);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  return (
    <View accessible={!!label} accessibilityLabel={label} style={{ width, height, borderRadius: rounded, overflow: 'hidden' }}>
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id={`sky${uid}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={sky.sky[0]} />
            <Stop offset="1" stopColor={sky.sky[1]} />
          </LinearGradient>
          <RadialGradient id={`glow${uid}`} cx="0.5" cy="0.55" r="0.5">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={night ? 0.18 : 0.45} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#sky${uid})`} />
        <Circle cx={width * 0.5} cy={height * 0.55} r={height * 0.55} fill={`url(#glow${uid})`} />
        {night ? (
          <G>
            <Circle cx={width * 0.84} cy={height * 0.18} r={height * 0.075} fill="#FFF4D6" />
            <Circle cx={width * 0.86} cy={height * 0.165} r={height * 0.07} fill={sky.sky[0]} />
          </G>
        ) : (
          <Circle cx={width * 0.84} cy={height * 0.18} r={height * 0.07} fill="#FFF1C9" opacity={0.9} />
        )}
      </Svg>

      <Animated.View style={[{ position: 'absolute', width, height }, starStyle]} pointerEvents="none">
        <Svg width={width} height={height}>
          {stars.map((s, i) => (
            <Path
              key={i}
              d={`M${s.x * width} ${s.y * height - s.r * 2}l${s.r * 0.6} ${s.r * 1.4} ${s.r * 1.4} ${s.r * 0.6}-${s.r * 1.4} ${s.r * 0.6}-${s.r * 0.6} ${s.r * 1.4}-${s.r * 0.6}-${s.r * 1.4}-${s.r * 1.4}-${s.r * 0.6} ${s.r * 1.4}-${s.r * 0.6}z`}
              fill={sky.star}
            />
          ))}
        </Svg>
      </Animated.View>

      <Animated.View style={[{ position: 'absolute', top: height * 0.12 }, cloudA]} pointerEvents="none">
        <Cloud w={96} opacity={night ? 0.25 : 0.85} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', top: height * 0.62 }, cloudB]} pointerEvents="none">
        <Cloud w={70} opacity={night ? 0.2 : 0.7} />
      </Animated.View>

      <Animated.View style={[{ position: 'absolute', /* rtl: physical (scene coordinates) */ left: ix, top: iy, width: iw, height: ih + iw * 0.2 }, islandStyle]}>
        <Svg width={iw} height={ih + iw * 0.2} viewBox="0 0 200 145">
          {has.has('rainbow') ? (
            <G opacity={0.55} fill="none" strokeWidth={4}>
              {['#F6B5C7', '#FFD98A', '#A8E6CE', '#B3CCFF'].map((c, i) => (
                <Path key={c} d={`M${40 + i * 5} 46 A${60 - i * 5} ${50 - i * 5} 0 0 1 ${160 - i * 5} 46`} stroke={c} />
              ))}
            </G>
          ) : null}
          {/* rocky underside */}
          <Path d="M18 58 C30 96 70 132 100 140 C130 132 170 96 182 58 Z" fill={sky.rock} />
          <Path d="M40 70 C60 100 84 118 100 124 C116 118 140 100 160 70 Z" fill="#000" opacity={0.08} />
          <Path d="M70 96 L78 112 M120 100 L114 118 M96 110 L100 128" stroke="#000" opacity={0.08} strokeWidth={3} strokeLinecap="round" />
          {/* grass top */}
          <Ellipse cx={100} cy={58} rx={84} ry={20} fill={sky.groundDark} />
          <Ellipse cx={100} cy={54} rx={84} ry={18} fill={sky.ground} />
          {has.has('pond') ? <Ellipse cx={142} cy={58} rx={16} ry={5} fill="#9CCBFF" opacity={0.9} /> : null}
          {has.has('flowers')
            ? [
                [36, 58, '#F6B5C7'],
                [46, 62, '#FFD98A'],
                [58, 60, '#FFFFFF'],
                [124, 64, '#F6B5C7'],
                [160, 52, '#FFD98A'],
              ].map(([x, y, c], i) => <Circle key={i} cx={x as number} cy={y as number} r={2.6} fill={c as string} />)
            : null}
          {has.has('tree') ? (
            <G>
              <Path d="M152 50 L152 26" stroke="#8C6248" strokeWidth={4} strokeLinecap="round" />
              <Circle cx={152} cy={22} r={13} fill={sky.groundDark} />
              <Circle cx={144} cy={26} r={8} fill={sky.ground} />
              <Circle cx={160} cy={18} r={7} fill={sky.ground} />
            </G>
          ) : null}
          {has.has('swing') ? (
            <G stroke="#8C6248" strokeWidth={1.2}>
              <Path d="M146 30 L146 44 M154 30 L154 44" />
              <Path d="M144 44 L156 44" strokeWidth={2.4} strokeLinecap="round" />
            </G>
          ) : null}
          {/* cottage */}
          <G>
            <Path d="M66 52 L66 30 L84 18 L102 30 L102 52 Z" fill="#FFF6EC" />
            <Path d="M62 32 L84 14 L106 32" stroke="#B4386A" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Path d="M78 52 L78 40 Q84 35 90 40 L90 52 Z" fill="#7A6283" />
            <Rect x={69} y={33} width={7} height={7} rx={1.5} fill={night ? '#FFD98A' : '#B3CCFF'} />
            <Rect x={92} y={33} width={7} height={7} rx={1.5} fill={night ? '#FFD98A' : '#B3CCFF'} />
            <Path d="M84 25c-1.4-1.8-4-1.3-4 .8 0 1.8 4 4 4 4s4-2.2 4-4c0-2.1-2.6-2.6-4-.8z" fill="#E5718F" />
          </G>
          {has.has('lanterns') ? (
            <G>
              <Path d="M20 40 Q60 30 106 30" stroke="#5E4669" strokeWidth={0.8} fill="none" />
              {[30, 46, 62].map((x) => (
                <Circle key={x} cx={x} cy={36 - (x - 30) * 0.12} r={2.4} fill="#FFD98A" />
              ))}
            </G>
          ) : null}
          {has.has('mochi') ? (
            <G>
              <Ellipse cx={120} cy={56} rx={7} ry={5.5} fill="#FFFFFF" />
              <Path d="M115 52 l1.5 -3.5 2 3 M125 52 l-1.5 -3.5 -2 3" fill="#FFFFFF" />
              <Circle cx={118} cy={55.5} r={0.8} fill="#2B1A22" />
              <Circle cx={122} cy={55.5} r={0.8} fill="#2B1A22" />
              <Circle cx={116.5} cy={57.5} r={1.2} fill="#F6B5C7" opacity={0.8} />
              <Circle cx={123.5} cy={57.5} r={1.2} fill="#F6B5C7" opacity={0.8} />
            </G>
          ) : null}
        </Svg>
        {me || partner ? (
          <View style={{ position: 'absolute', /* rtl: physical (scene coordinates) */ left: iw * 0.18 - avatarSize / 2, top: ih * 0.42 - avatarSize * 0.9, flexDirection: 'row' }}>
            {me ? <Avatar spec={me.avatar} accent={me.accent} size={avatarSize} ring={false} /> : null}
            {partner ? (
              <View style={{ marginStart: -avatarSize * 0.2 }}>
                <Avatar spec={partner.avatar} accent={partner.accent} size={avatarSize} ring={false} seed={3} />
              </View>
            ) : null}
          </View>
        ) : null}
      </Animated.View>

      {/* a small moon companion orbiting the island */}
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', /* rtl: physical (scene coordinates) */ left: width / 2 - iw * 0.55, top: iy + ih * 0.35 - iw * 0.55, width: iw * 1.1, height: iw * 1.1 }, orbitStyle]}
      >
        <View style={{ position: 'absolute', /* rtl: physical (scene coordinates) */ left: iw * 0.55 - 7, top: 0 }}>
          <Svg width={14} height={14}>
            <Circle cx={7} cy={7} r={6} fill={night ? '#FFE9A8' : '#FFFFFF'} opacity={0.95} />
          </Svg>
        </View>
      </Animated.View>

      {has.has('islet') ? (
        <View style={{ position: 'absolute', /* rtl: physical (scene coordinates) */ right: width * 0.06, top: height * 0.22 }}>
          <Svg width={54} height={34} viewBox="0 0 54 34">
            <Path d="M4 12 C10 26 20 32 27 34 C34 32 44 26 50 12 Z" fill={sky.rock} />
            <Ellipse cx={27} cy={12} rx={23} ry={6} fill={sky.ground} />
            <Path d="M27 10c-1.6-2-4.6-1.4-4.6 1 0 2 4.6 4.6 4.6 4.6s4.6-2.6 4.6-4.6c0-2.4-3-3-4.6-1z" fill="#E5718F" />
          </Svg>
        </View>
      ) : null}
    </View>
  );
});

function Cloud({ w, opacity }: { w: number; opacity: number }) {
  return (
    <Svg width={w} height={w * 0.42} viewBox="0 0 100 42" opacity={opacity}>
      <Path d="M14 38 C2 38 2 22 16 22 C16 8 38 4 44 16 C50 4 74 6 74 22 C92 20 96 38 84 38 Z" fill="#FFFFFF" />
    </Svg>
  );
}
