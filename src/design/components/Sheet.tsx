import { X } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { elevation, radius, space } from '../tokens';
import { IconButton } from './Button';
import { Text } from './Text';

/** Bottom sheet with a soft entrance; scrolls when content is tall. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  maxHeight = '86%',
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxHeight?: `${number}%` | number;
}) {
  const { colors, rtl } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(open);
  useEffect(() => {
    if (open) setVisible(true);
    else {
      const t = setTimeout(() => setVisible(false), reduced ? 0 : 220);
      return () => clearTimeout(t);
    }
  }, [open, reduced]);
  if (!visible) return null;
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr' }}>
        {open ? (
          <Animated.View entering={reduced ? undefined : FadeIn.duration(200)} exiting={FadeOut.duration(180)} style={StyleSheet.absoluteFill}>
            <Pressable
              style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
            />
          </Animated.View>
        ) : null}
        <View style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
          {open ? (
            <Animated.View
              entering={reduced ? undefined : SlideInDown.springify().damping(20).stiffness(180)}
              exiting={reduced ? undefined : SlideOutDown.duration(200)}
              accessibilityViewIsModal
              style={[
                {
                  backgroundColor: colors.bgElevated,
                  borderTopLeftRadius: radius.xl,
                  borderTopRightRadius: radius.xl,
                  maxHeight,
                  paddingBottom: Math.max(insets.bottom, space[4]),
                  shadowColor: colors.shadow,
                  width: '100%',
                  maxWidth: 640,
                  alignSelf: 'center',
                },
                elevation.floating,
              ]}
            >
              <View style={{ alignItems: 'center', paddingTop: space[2] }}>
                <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong }} />
              </View>
              {title ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[5], paddingTop: space[3], gap: space[3] }}>
                  <Text variant="headline" style={{ flex: 1 }} accessibilityRole="header">
                    {title}
                  </Text>
                  <IconButton icon={X} label="Close" onPress={onClose} size={36} tone="plain" />
                </View>
              ) : null}
              <ScrollView
                contentContainerStyle={{ padding: space[5], gap: space[4] }}
                keyboardShouldPersistTaps="handled"
                bounces={false}
              >
                {children}
              </ScrollView>
              {footer ? <View style={{ paddingHorizontal: space[5], paddingTop: space[2] }}>{footer}</View> : null}
            </Animated.View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
