import { LinearGradient } from 'expo-linear-gradient';
import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Dices, Heart, House, MapPinned } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Tap, Text } from '@/design/components';
import { Rail, useLying } from '@/design/page';
import { useTheme } from '@/design/theme';
import { elevation, gradients, radius, space } from '@/design/tokens';
import { useMe } from '@/features/session/store';

export default function AppTabs() {
  const lying = useLying();
  return (
    <Rail.Provider value={lying ? 64 : 0}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <FloatingTabBar {...props} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="play" />
        <Tabs.Screen name="places" />
        <Tabs.Screen name="house" />
        <Tabs.Screen name="me" />
      </Tabs>
    </Rail.Provider>
  );
}

function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { t } = useTranslation();
  const { colors, dark, rtl } = useTheme();
  const lying = useLying();
  const insets = useSafeAreaInsets();
  const me = useMe();
  const items = [
    { name: 'index', label: t('tabs.us'), Icon: Heart },
    { name: 'play', label: t('tabs.play'), Icon: Dices },
    { name: 'places', label: t('tabs.places'), Icon: MapPinned },
    { name: 'house', label: t('tabs.house'), Icon: House },
    { name: 'me', label: t('tabs.me'), Icon: null },
  ];
  return (
    <View
      pointerEvents="box-none"
      style={
        lying
          ? { position: 'absolute', top: 0, bottom: 0, start: Math.max(rtl ? insets.right : insets.left, space[2]), justifyContent: 'center' }
          : { position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, space[3]), alignItems: 'center' }
      }
    >
      <View
        accessibilityRole="tablist"
        style={[
          {
            flexDirection: lying ? 'column' : 'row',
            gap: space[1],
            padding: 6,
            borderRadius: radius.pill,
            backgroundColor: dark ? 'rgba(34,21,42,0.94)' : 'rgba(255,255,255,0.96)',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
            shadowColor: colors.shadow,
          },
          elevation.lifted,
        ]}
      >
        {items.map((it, i) => {
          const focused = state.index === i;
          const route = state.routes[i];
          return (
            <Tap
              key={it.name}
              haptic="select"
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={it.label}
              testID={`tab-${it.name}`}
              onPress={() => {
                const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !e.defaultPrevented) navigateToTab(route.key);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                justifyContent: 'center',
                height: 48,
                width: lying ? 48 : undefined,
                paddingHorizontal: lying ? 0 : focused ? space[4] : space[3],
                borderRadius: radius.pill,
                overflow: 'hidden',
              }}
            >
              {focused ? <LinearGradient colors={gradients.love} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
              {it.Icon ? (
                // The View keeps the icon above the gradient: a bare SVG is painted under it on the web.
                <View>
                  <it.Icon size={21} color={focused ? '#FFFFFF' : colors.textMuted} fill={focused && it.name === 'index' ? 'rgba(255,255,255,0.35)' : 'transparent'} />
                </View>
              ) : (
                <Avatar spec={me?.avatar} accent={me?.accent} size={26} ring={false} />
              )}
              {focused && !lying ? (
                <Text variant="label" color="#FFFFFF">
                  {it.label}
                </Text>
              ) : null}
            </Tap>
          );
        })}
      </View>
    </View>
  );
}
