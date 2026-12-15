import { Check } from 'lucide-react-native';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { materialOf, materialsFor, type Use } from '../../catalog/materials';
import type { Finish } from '../../model/types';

const TINTS = [null, '#FFFFFF', '#F3E9DC', '#E8D5F2', '#FAD3C0', '#F7C5D0', '#CFE8DA', '#CFE0F5', '#B0745A', '#6B4F7A', '#3A3A3F'];

/** Inline swatches so the change is visible live in the 3D view. */
export const MaterialStrip = memo(function MaterialStrip({ label, use, value, onChange, tints = false }: { label: string; use: Use; value: Finish; onChange: (f: Finish) => void; tints?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const list = useMemo(() => materialsFor(use), [use]);
  const current = materialOf(value.mat);
  return (
    <View style={{ gap: space[2] }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[2] }}>
        <Text variant="label" tone="muted">
          {label}
        </Text>
        <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
          {t(`house.mat.${current.id}`)}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2], paddingVertical: 2 }}>
        {list.map((m) => {
          const on = m.id === value.mat;
          return (
            <Tap
              key={m.id}
              haptic="select"
              onPress={() => onChange({ mat: m.id, tint: null })}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(`house.mat.${m.id}`)}
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: m.base,
                borderWidth: on ? 3 : 1,
                borderColor: on ? colors.text : colors.border,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {m.alt ? <View style={{ position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: m.alt }} /> : null}
              {on ? <Check size={16} color={luma(m.base) > 0.6 ? '#2A2030' : '#FFFFFF'} /> : null}
            </Tap>
          );
        })}
      </ScrollView>
      {tints ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2], paddingVertical: 2 }}>
          {TINTS.map((tint) => {
            const on = (value.tint ?? null) === tint;
            return (
              <Tap
                key={tint ?? 'none'}
                haptic="select"
                onPress={() => onChange({ mat: value.mat, tint })}
                accessibilityLabel={tint ? t('house.tint') : t('house.tintNone')}
                accessibilityState={{ selected: on }}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: tint ?? current.base,
                  borderWidth: on ? 3 : 1,
                  borderColor: on ? colors.text : colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {!tint ? <View style={{ width: 18, height: 2, backgroundColor: colors.textMuted, transform: [{ rotate: '45deg' }] }} /> : null}
              </Tap>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
});

function luma(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
