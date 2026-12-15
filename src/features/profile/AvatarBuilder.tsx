import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { Avatar, Chip, Tap, Text } from '@/design/components';
import { ACCESSORIES, EYES, HAIR_COLORS, HAIR_STYLES, SKINS, type AvatarSpec } from '@/design/components/avatar-spec';
import { useTheme } from '@/design/theme';
import { accentNames, accents, radius, space, type AccentName } from '@/design/tokens';

function Swatches({ colors, value, onChange, label }: { colors: readonly string[]; value: number; onChange: (i: number) => void; label: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {colors.map((c, i) => (
          <Tap
            key={c}
            haptic="select"
            accessibilityLabel={`${label} ${i + 1}`}
            accessibilityState={{ selected: value === i }}
            onPress={() => onChange(i)}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: c,
              borderWidth: 3,
              borderColor: value === i ? theme.colors.text : 'transparent',
            }}
          />
        ))}
      </View>
    </View>
  );
}

function Options<T extends string>({ items, value, onChange, label, prefix }: { items: readonly T[]; value: T; onChange: (v: T) => void; label: string; prefix: string }) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
        {items.map((it) => (
          <Chip key={it} label={t(`${prefix}.${String(it)}` as string)} selected={value === it} onPress={() => onChange(it)} />
        ))}
      </ScrollView>
    </View>
  );
}

export function AvatarBuilder({
  spec,
  onChange,
  accent,
  onAccent,
}: {
  spec: AvatarSpec;
  onChange: (s: AvatarSpec) => void;
  accent: AccentName;
  onAccent: (a: AccentName) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const set = <K extends keyof AvatarSpec>(k: K, v: AvatarSpec[K]) => onChange({ ...spec, [k]: v });
  return (
    <View style={{ gap: space[5] }}>
      <View style={{ alignItems: 'center', paddingVertical: space[2] }}>
        <View style={{ padding: space[2], borderRadius: radius.pill, backgroundColor: colors.surface }}>
          <Avatar spec={spec} accent={accent} size={148} label={t('profile.avatarPreview')} />
        </View>
      </View>
      <View style={{ gap: space[2] }}>
        <Text variant="label" tone="muted">
          {t('profile.color')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {accentNames.map((a) => (
            <Chip key={a} label={t(`accents.${a}`)} selected={accent === a} tint={accents[a].base} onPress={() => onAccent(a)} />
          ))}
        </View>
      </View>
      <Swatches label={t('profile.skin')} colors={SKINS} value={spec.skin} onChange={(i) => set('skin', i)} />
      <Options label={t('profile.hair')} prefix="avatar.hair" items={HAIR_STYLES} value={spec.hair} onChange={(v) => set('hair', v)} />
      <Swatches label={t('profile.hairColor')} colors={HAIR_COLORS} value={spec.hairColor} onChange={(i) => set('hairColor', i)} />
      <Options label={t('profile.eyes')} prefix="avatar.eyes" items={EYES} value={spec.eyes} onChange={(v) => set('eyes', v)} />
      <Options label={t('profile.accessory')} prefix="avatar.accessory" items={ACCESSORIES} value={spec.accessory} onChange={(v) => set('accessory', v)} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Chip label={t('profile.blush')} selected={spec.blush} onPress={() => set('blush', !spec.blush)} />
      </View>
    </View>
  );
}
