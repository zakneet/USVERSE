import { forwardRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../theme';
import { fonts, radius, space } from '../tokens';
import { Text } from './Text';

type Props = TextInputProps & { label: string; error?: string | null; hint?: string };

export const Field = forwardRef<ComponentRef<typeof TextInput>, Props>(function Field({ label, error, hint, style, ...rest }, ref) {
  const { colors, rtl, lang, accent } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={colors.textSubtle}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        style={[
          {
            minHeight: rest.multiline ? 96 : 52,
            borderRadius: radius.md,
            paddingHorizontal: space[4],
            paddingVertical: rest.multiline ? space[3] : 0,
            backgroundColor: colors.surface,
            borderWidth: focused ? 2 : StyleSheet.hairlineWidth * 2,
            borderColor: error ? colors.danger : focused ? accent.base : colors.borderStrong,
            color: colors.text,
            fontFamily: lang === 'ar' ? fonts.arabic : fonts.body,
            fontSize: 16,
            textAlign: rtl ? 'right' : 'left',
            textAlignVertical: rest.multiline ? 'top' : 'center',
          },
          style,
        ]}
      />
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="subtle">
          {hint}
        </Text>
      ) : null}
    </View>
  );
});
