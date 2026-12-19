import type { LucideIcon } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { gradients, minTouch, radius, space } from '../tokens';
import { Tap } from './Pressable';
import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'love' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  mirror,
  loading,
  disabled,
  style,
  full,
  accessibilityHint,
  testID,
}: {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  icon?: LucideIcon;
  /** Flip the icon horizontally, for arrows in right-to-left layouts. */
  mirror?: boolean;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  full?: boolean;
  accessibilityHint?: string;
  testID?: string;
}) {
  const { colors, accent, dark } = useTheme();
  const palette: Record<Variant, { bg: string; fg: string; border?: string }> = {
    primary: { bg: 'transparent', fg: '#FFFFFF' },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.borderStrong },
    soft: { bg: accent.soft, fg: accent.ink },
    ghost: { bg: 'transparent', fg: colors.text },
    love: { bg: colors.love, fg: '#FFFFFF' },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
  };
  const p = palette[variant];
  const height = size === 'lg' ? 56 : size === 'sm' ? 36 : 48;
  return (
    <Tap
      testID={testID}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      hitSlop={size === 'sm' ? { top: 6, bottom: 6, left: 4, right: 4 } : undefined}
      style={[
        styles.base,
        {
          backgroundColor: p.bg,
          minHeight: Math.max(height, size === 'sm' ? 36 : minTouch),
          paddingHorizontal: size === 'sm' ? space[3] : space[6],
          borderColor: p.border ?? 'transparent',
          borderWidth: p.border ? StyleSheet.hairlineWidth * 2 : 0,
          alignSelf: full ? 'stretch' : 'auto',
          overflow: variant === 'primary' ? 'hidden' : undefined,
        },
        style,
      ]}
    >
      {variant === 'primary' ? <LinearGradient colors={dark ? gradients.loveDark : gradients.love} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {Icon ? <Icon size={size === 'sm' ? 16 : 19} color={p.fg} strokeWidth={2.2} style={mirror ? { transform: [{ scaleX: -1 }] } : undefined} /> : null}
          <Text variant={size === 'sm' ? 'label' : 'bodyStrong'} color={p.fg} numberOfLines={1}>
            {label}
          </Text>
        </View>
      )}
    </Tap>
  );
}

export function IconButton({
  icon: Icon,
  onPress,
  label,
  tone = 'surface',
  size = 44,
  active,
  disabled,
  color,
  mirror,
  testID,
}: {
  icon: LucideIcon;
  onPress?: () => void;
  label: string;
  tone?: 'surface' | 'plain' | 'primary' | 'glass';
  size?: number;
  active?: boolean;
  disabled?: boolean;
  color?: string;
  /** Flip the icon horizontally, for arrows in right-to-left layouts. */
  mirror?: boolean;
  testID?: string;
}) {
  const { colors, accent, dark } = useTheme();
  const bg =
    tone === 'primary' ? colors.primary : active ? accent.soft : tone === 'surface' ? colors.surface : tone === 'glass' ? (dark ? 'rgba(34,21,42,0.72)' : 'rgba(255,251,246,0.86)') : 'transparent';
  const fg = color ?? (tone === 'primary' ? colors.onPrimary : active ? accent.ink : colors.text);
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      hitSlop={size < 44 ? { top: (44 - size) / 2, bottom: (44 - size) / 2, left: (44 - size) / 2, right: (44 - size) / 2 } : undefined}
      style={{
        width: size,
        height: size,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
        borderWidth: tone === 'surface' ? StyleSheet.hairlineWidth * 2 : 0,
        borderColor: colors.border,
      }}
    >
      <Icon size={Math.round(size * 0.45)} color={fg} strokeWidth={2.1} style={mirror ? { transform: [{ scaleX: -1 }] } : undefined} />
    </Tap>
  );
}

const styles = StyleSheet.create({ base: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' }, row: { flexDirection: 'row', alignItems: 'center', gap: space[2] } });
