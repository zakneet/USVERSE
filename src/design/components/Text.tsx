import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { useTheme } from '../theme';
import { fonts, type as typeScale, type TypeVariant } from '../tokens';

type Props = TextProps & {
  variant?: TypeVariant;
  color?: string;
  tone?: 'default' | 'muted' | 'subtle' | 'inverse' | 'love' | 'danger' | 'success';
  align?: 'auto' | 'center' | 'start' | 'end';
  weight?: 'regular' | 'medium' | 'bold';
};

export function Text({ variant = 'body', color, tone = 'default', align = 'start', weight, style, ...rest }: Props) {
  const { colors, rtl, lang } = useTheme();
  const t = typeScale[variant];
  const arabic = lang === 'ar';
  let family: string = fonts[t.family];
  if (weight === 'bold') family = fonts.bodyBold;
  if (weight === 'medium') family = fonts.bodyMedium;
  if (arabic) {
    const isDisplay = t.family === 'display' || t.family === 'displayItalic' || t.family === 'bodyBold' || weight === 'bold';
    family = isDisplay ? fonts.arabicBold : t.family === 'bodyMedium' || weight === 'medium' ? fonts.arabicMedium : fonts.arabic;
  }
  const toneColor = {
    default: colors.text,
    muted: colors.textMuted,
    subtle: colors.textSubtle,
    inverse: colors.textInverse,
    love: colors.love,
    danger: colors.danger,
    success: colors.success,
  }[tone];
  const textAlign: TextStyle['textAlign'] =
    align === 'center' ? 'center' : align === 'end' ? (rtl ? 'left' : 'right') : rtl ? 'right' : 'left';
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[
        {
          fontFamily: family,
          fontSize: t.size,
          lineHeight: arabic ? Math.round(t.line * 1.15) : t.line,
          letterSpacing: arabic || variant === 'overline' ? (variant === 'overline' && !arabic ? t.tracking : 0) : t.tracking,
          color: color ?? toneColor,
          textAlign,
          writingDirection: rtl ? 'rtl' : 'ltr',
          textTransform: variant === 'overline' && !arabic ? 'uppercase' : undefined,
        },
        style,
      ]}
    />
  );
}
