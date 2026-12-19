import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, Switch, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { elevation, radius, space } from '../tokens';
import { Tap } from './Pressable';
import { Sticker } from './Sticker';
import { Text } from './Text';

export function Surface({
  children,
  style,
  tone = 'surface',
  lift = 'soft',
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'surface' | 'alt' | 'sunken' | 'paper' | 'accent';
  lift?: keyof typeof elevation;
  padded?: boolean;
}) {
  const { colors, accent, dark } = useTheme();
  // The accent tint stays light in light mode and turns deep in dark mode, so text keeps its contrast.
  const bg = { surface: colors.glass, alt: colors.surfaceAlt, sunken: colors.surfaceSunken, paper: colors.memoryPaper, accent: dark ? accent.ink : accent.soft }[tone];
  return (
    <View
      style={[
        { backgroundColor: bg, borderRadius: radius.lg, padding: padded ? space[4] : 0, shadowColor: colors.shadow, borderWidth: tone === 'surface' ? 1 : 0, borderColor: colors.glassBorder },
        elevation[lift],
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Chip({ label, selected, onPress, icon: Icon, emoji, tint }: { label: string; selected?: boolean; onPress?: () => void; icon?: LucideIcon; emoji?: string; tint?: string }) {
  const { colors, accent } = useTheme();
  const active = tint ?? accent.base;
  return (
    <Tap
      onPress={onPress}
      haptic="select"
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 38,
        paddingHorizontal: space[3],
        borderRadius: radius.pill,
        backgroundColor: selected ? active : colors.surface,
        borderWidth: StyleSheet.hairlineWidth * 2,
        borderColor: selected ? active : colors.border,
      }}
    >
      {emoji ? <Sticker emoji={emoji} size={22} /> : null}
      {Icon ? <Icon size={16} color={selected ? '#FFFFFF' : colors.textMuted} /> : null}
      <Text variant="label" color={selected ? '#FFFFFF' : colors.text}>
        {label}
      </Text>
    </Tap>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  compact,
}: {
  value: T;
  options: { value: T; label: string; icon?: LucideIcon }[];
  onChange: (v: T) => void;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: colors.surfaceSunken, borderRadius: radius.pill, padding: 3, gap: 2 }}>
      {options.map((o) => {
        const on = o.value === value;
        const Icon = o.icon;
        return (
          <Tap
            key={o.value}
            haptic="select"
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={{
              flex: compact ? undefined : 1,
              flexDirection: 'row',
              gap: 6,
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 36,
              paddingHorizontal: space[3],
              borderRadius: radius.pill,
              backgroundColor: on ? colors.surface : 'transparent',
              ...(on ? elevation.soft : null),
              shadowColor: colors.shadow,
            }}
          >
            {Icon ? <Icon size={16} color={on ? colors.text : colors.textMuted} /> : null}
            <Text variant="label" color={on ? colors.text : colors.textMuted} numberOfLines={1}>
              {o.label}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space[3], gap: space[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flex: 1 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.love }} />
        <Text variant="headline" accessibilityRole="header" style={{ fontSize: 21, lineHeight: 26, flex: 1 }} numberOfLines={2}>
          {title}
        </Text>
      </View>
      {action ? (
        <Tap onPress={onAction} haptic="select" hitSlop={10}>
          <Text variant="label" tone="love">
            {action}
          </Text>
        </Tap>
      ) : null}
    </View>
  );
}

export function ListRow({
  icon: Icon,
  title,
  subtitle,
  onPress,
  right,
  danger,
  testID,
}: {
  icon?: LucideIcon;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  danger?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 52, paddingVertical: space[2] }}>
      {Icon ? (
        <View style={{ width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? colors.dangerSoft : colors.surfaceAlt }}>
          <Icon size={18} color={danger ? colors.danger : colors.text} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" tone={danger ? 'danger' : 'default'}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
  return onPress ? (
    <Tap onPress={onPress} pressScale={0.98} accessibilityLabel={title} testID={testID}>
      {body}
    </Tap>
  ) : (
    body
  );
}

export function SwitchRow({ title, subtitle, value, onChange, icon }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; icon?: LucideIcon }) {
  const { colors, accent } = useTheme();
  // On the web the knob follows the root View's `dir` (see app/_layout.tsx): in
  // right-to-left layouts "on" moves it towards the start, as native switches do.
  // `activeThumbColor` is web-only: without it the "on" knob is teal there.
  const right = (
    <Switch
      value={value}
      onValueChange={onChange}
      accessibilityLabel={title}
      trackColor={{ true: accent.base, false: colors.borderStrong }}
      thumbColor="#FFFFFF"
      {...({ activeThumbColor: '#FFFFFF' } as object)}
    />
  );
  return <ListRow icon={icon} title={title} subtitle={subtitle} right={right} />;
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: space[2] }} />;
}

export function Pill({ label, color, bg }: { label: string; color?: string; bg?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: bg ?? colors.surfaceAlt }}>
      <Text variant="caption" weight="medium" color={color ?? colors.textMuted}>
        {label}
      </Text>
    </View>
  );
}
