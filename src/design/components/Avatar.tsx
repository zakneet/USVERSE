import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { accentOf } from '../theme';
import { type AvatarSpec, hairOf, normalizeAvatar, skinOf } from './avatar-spec';

type Props = { spec?: Partial<AvatarSpec> | null; accent?: string | null; size?: number; ring?: boolean; seed?: number; label?: string };

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  const r = c((n >> 16) & 255);
  const g = c((n >> 8) & 255);
  const b = c(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Procedural kawaii portrait. Pure vector: crisp at any size, tiny to store. */
export const Avatar = memo(function Avatar({ spec, accent, size = 56, ring = true, seed = 0, label }: Props) {
  const a = normalizeAvatar(spec, seed);
  const ac = accentOf(accent);
  const skin = skinOf(a);
  const hair = hairOf(a);
  const hairDark = shade(hair, -0.08);
  const id = `av${skin.slice(1)}${hair.slice(1)}${a.hair}${ac.base.slice(1)}`;
  const ink = '#2B1A22';

  const back = {
    long: 'M23 47C23 24 35 17 50 17C65 17 77 24 77 47L79 86C71 91 62 89 60 82L60 46L40 46L40 82C38 89 29 91 21 86Z',
    bob: 'M25 47C25 26 36 18 50 18C64 18 75 26 75 47L75 63C71 68 66 67 64 62L64 42L36 42L36 62C34 67 29 68 25 63Z',
    curls: 'M21 46C20 24 35 16 50 16C65 16 80 24 79 46C84 54 78 60 82 67C80 76 72 78 66 74C62 70 63 62 62 46L38 46C37 62 38 70 34 74C28 78 20 76 18 67C22 60 16 54 21 46Z',
    wavy: 'M24 47C24 25 36 18 50 18C64 18 76 25 76 47C78 58 74 66 78 74C72 80 64 77 62 70L62 46L38 46L38 70C36 77 28 80 22 74C26 66 22 58 24 47Z',
  } as Record<string, string>;
  const front = {
    short: 'M27 45C26 29 37 20 50 20C64 20 74 29 73 44C67 37 59 33 51 34C43 32 34 37 27 45Z',
    bob: 'M27 43C29 27 39 20 50 20C62 20 72 28 73 43C64 39 59 31 52 30C46 36 36 39 27 43Z',
    long: 'M27 44C28 27 39 19 51 19C63 19 73 27 73 43C66 41 58 34 54 27C48 36 38 41 27 44Z',
    wavy: 'M27 44C28 27 39 19 51 19C63 19 73 27 73 43C67 40 63 33 58 31C52 37 41 41 27 44Z',
    bun: 'M27 45C26 29 37 21 50 21C64 21 74 29 73 44C66 38 58 35 50 35C42 35 33 38 27 45Z',
    buzz: 'M28 42C29 29 38 22 50 22C62 22 71 29 72 42C65 37 57 35 50 35C43 35 35 37 28 42Z',
  } as Record<string, string>;

  const eye = (cx: number, wink = false) => {
    if (a.eyes === 'round' && !wink) return <Ellipse cx={cx} cy={47} rx={2.3} ry={2.9} fill={ink} />;
    if (a.eyes === 'sleepy') return <Path d={`M${cx - 2.8} 46.5q2.8 2.2 5.6 0`} stroke={ink} strokeWidth={1.9} strokeLinecap="round" fill="none" />;
    return <Path d={`M${cx - 2.8} 48q2.8-3.2 5.6 0`} stroke={ink} strokeWidth={1.9} strokeLinecap="round" fill="none" />;
  };

  return (
    <View accessible={!!label} accessibilityLabel={label} accessibilityRole={label ? 'image' : undefined} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={`${id}bg`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={ac.soft} />
            <Stop offset="1" stopColor={ac.mid} />
          </LinearGradient>
          <ClipPath id={`${id}clip`}>
            <Circle cx={50} cy={50} r={ring ? 46 : 50} />
          </ClipPath>
        </Defs>
        {ring ? <Circle cx={50} cy={50} r={49} fill="none" stroke={ac.base} strokeWidth={2.2} /> : null}
        <G clipPath={`url(#${id}clip)`}>
          <Rect x={0} y={0} width={100} height={100} fill={`url(#${id}bg)`} />
          <Circle cx={80} cy={22} r={10} fill="#FFFFFF" opacity={0.35} />
          {back[a.hair] ? <Path d={back[a.hair]} fill={hairDark} /> : null}
          <Path d="M16 104C18 80 33 71 50 71C67 71 82 80 84 104Z" fill={ac.base} />
          <Path d="M41 71C44 77 56 77 59 71" fill="none" stroke={shade(ac.base, 0.18)} strokeWidth={2.4} strokeLinecap="round" />
          <Rect x={44} y={60} width={12} height={13} rx={5} fill={shade(skin, -0.06)} />
          <Circle cx={50} cy={45} r={23} fill={skin} />
          <Ellipse cx={27.5} cy={48} rx={3.2} ry={4.2} fill={shade(skin, -0.05)} />
          <Ellipse cx={72.5} cy={48} rx={3.2} ry={4.2} fill={shade(skin, -0.05)} />
          {a.hair === 'curly' || a.hair === 'curls'
            ? [
                [32, 34, 8],
                [40, 26, 8.5],
                [50, 23, 9],
                [60, 26, 8.5],
                [68, 34, 8],
                [28, 44, 6.5],
                [72, 44, 6.5],
              ].map(([cx, cy, r], i) => <Circle key={i} cx={cx} cy={cy} r={r} fill={hair} />)
            : null}
          {a.hair === 'bun' ? <Circle cx={50} cy={17} r={9} fill={hair} /> : null}
          {front[a.hair] ? <Path d={front[a.hair]} fill={hair} opacity={a.hair === 'buzz' ? 0.85 : 1} /> : null}
          {eye(42)}
          {eye(58, a.eyes === 'wink')}
          {a.eyes === 'wink' ? <Path d="M55.2 47.5q2.8-2.6 5.6 0" stroke={ink} strokeWidth={1.9} strokeLinecap="round" fill="none" /> : null}
          {a.blush ? (
            <G opacity={0.5}>
              <Ellipse cx={36.5} cy={53} rx={4.3} ry={2.5} fill="#F08AA4" />
              <Ellipse cx={63.5} cy={53} rx={4.3} ry={2.5} fill="#F08AA4" />
            </G>
          ) : null}
          {a.accessory === 'freckles'
            ? [
                [38, 51],
                [41, 52.5],
                [59, 52.5],
                [62, 51],
              ].map(([cx, cy], i) => <Circle key={i} cx={cx} cy={cy} r={0.9} fill={shade(skin, -0.3)} />)
            : null}
          {a.beard === 'full' || a.beard === 'stubble' ? (
            <Path d="M28 50C30 53 36 53 41 52.6C46 50.4 54 50.4 59 52.6C64 53 70 53 72 50C72 62 62 69.5 50 69.5C38 69.5 28 62 28 50Z" fill={hair} opacity={a.beard === 'full' ? 0.92 : 0.3} />
          ) : null}
          {a.beard === 'goatee' ? <Path d="M43 59C46 61.4 54 61.4 57 59C57.6 65 54 69 50 69C46 69 42.4 65 43 59Z" fill={hair} opacity={0.92} /> : null}
          {a.beard === 'goatee' || a.beard === 'moustache' ? (
            <Path d="M42 54.6C45 51.4 48.6 51.8 50 52.8C51.4 51.8 55 51.4 58 54.6C54.6 54.2 52 54.6 50 54.4C48 54.6 45.4 54.2 42 54.6Z" fill={hair} opacity={0.92} />
          ) : null}
          <Path d="M46 55.5q4 3.6 8 0" stroke={ink} strokeWidth={1.9} strokeLinecap="round" fill="none" />
          {a.accessory === 'glasses' ? (
            <G stroke={ink} strokeWidth={1.6} fill="none">
              <Circle cx={42} cy={47} r={6} />
              <Circle cx={58} cy={47} r={6} />
              <Path d="M48 47h4" />
            </G>
          ) : null}
          {a.accessory === 'flower' ? (
            <G>
              {[0, 72, 144, 216, 288].map((deg) => (
                <Circle key={deg} cx={67 + 4 * Math.cos((deg * Math.PI) / 180)} cy={27 + 4 * Math.sin((deg * Math.PI) / 180)} r={3.4} fill="#FFB3C6" />
              ))}
              <Circle cx={67} cy={27} r={2.4} fill="#FFD98A" />
            </G>
          ) : null}
          {a.accessory === 'beanie' ? (
            <G>
              <Path d="M26 38C27 22 38 14 50 14C62 14 73 22 74 38Z" fill={ac.ink} />
              <Rect x={24} y={34} width={52} height={8} rx={4} fill={shade(ac.ink, 0.12)} />
              <Circle cx={50} cy={13} r={4} fill={ac.mid} />
            </G>
          ) : null}
          {a.accessory === 'earring' ? <Circle cx={27.5} cy={55} r={1.9} fill="#FFD98A" stroke="#B8860B" strokeWidth={0.6} /> : null}
          {a.accessory === 'bow' ? (
            <G fill="#E5718F">
              <Path d="M62 22l-9 -5v10z" />
              <Path d="M62 22l9 -5v10z" />
              <Circle cx={62} cy={22} r={2.6} fill="#B4386A" />
            </G>
          ) : null}
        </G>
      </Svg>
    </View>
  );
});

/** Two avatars leaning together: the couple's mark. */
export function CouplePortrait({
  me,
  partner,
  size = 64,
}: {
  me: { avatar?: Partial<AvatarSpec> | null; accent?: string | null; name?: string };
  partner?: { avatar?: Partial<AvatarSpec> | null; accent?: string | null; name?: string } | null;
  size?: number;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ transform: [{ rotate: '-6deg' }], zIndex: 2 }}>
        <Avatar spec={me.avatar} accent={me.accent} size={size} label={me.name} />
      </View>
      {partner ? (
        <View style={{ marginStart: -size * 0.28, transform: [{ rotate: '6deg' }] }}>
          <Avatar spec={partner.avatar} accent={partner.accent} size={size} seed={3} label={partner.name} />
        </View>
      ) : null}
    </View>
  );
}
