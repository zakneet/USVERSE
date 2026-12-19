import { useRouter } from 'expo-router';
import { ArrowLeft, ArrowRight } from 'lucide-react-native';
import type { ReactNode, Ref } from 'react';
import { ScrollView, View, type ScrollViewInstance, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme';
import { space } from '../tokens';
import { IconButton } from './Button';
import { Text } from './Text';

/** Page scaffold: safe areas, max readable width, optional header. */
export function Screen({
  children,
  scroll = true,
  title,
  eyebrow,
  back,
  right,
  background,
  contentStyle,
  refreshControl,
  scrollRef,
  padded = true,
  overlay,
}: {
  children: ReactNode;
  scroll?: boolean;
  title?: string;
  eyebrow?: string;
  back?: boolean;
  right?: ReactNode;
  background?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: ScrollViewProps['refreshControl'];
  scrollRef?: Ref<ScrollViewInstance>;
  padded?: boolean;
  /** Drawn above the content and outside the scroll, e.g. a celebration. */
  overlay?: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const header = title || back || right ? <ScreenHeader title={title} eyebrow={eyebrow} back={back} right={right} /> : null;
  const inner: StyleProp<ViewStyle> = [
    {
      paddingTop: insets.top + space[2],
      // Clears the floating tab bar (60 tall, at least 12 above the bottom edge) with room to spare.
      paddingBottom: insets.bottom + space[16] * 2,
      paddingHorizontal: padded ? space[5] : 0,
      width: '100%',
      maxWidth: 760,
      alignSelf: 'center',
      gap: space[5],
    },
    contentStyle,
  ];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {background}
      {scroll ? (
        <ScrollView ref={scrollRef} contentContainerStyle={inner} keyboardShouldPersistTaps="handled" refreshControl={refreshControl} showsVerticalScrollIndicator={false}>
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[inner, { flex: 1 }]}>
          {header}
          {children}
        </View>
      )}
      {overlay}
    </View>
  );
}

export function ScreenHeader({ title, eyebrow, back, right }: { title?: string; eyebrow?: string; back?: boolean; right?: ReactNode }) {
  const router = useRouter();
  const { rtl } = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 48 }}>
      {back ? <IconButton icon={rtl ? ArrowRight : ArrowLeft} label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} /> : null}
      <View style={{ flex: 1 }}>
        {eyebrow ? (
          <Text variant="overline" tone="muted">
            {eyebrow}
          </Text>
        ) : null}
        {title ? (
          <Text variant="title" accessibilityRole="header" numberOfLines={2}>
            {title}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}
