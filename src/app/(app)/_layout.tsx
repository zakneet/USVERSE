import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Dices, Heart, House, MapPinned } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Tap, Text } from '@/design/components';
import { Rail, useLying } from '@/design/page';
import { useTheme } from '@/design/theme';
import { elevation, radius, space } from '@/design/tokens';
import { isMyTurn } from '@/features/games/turn';
import { useGameList, useTurns } from '@/features/games/useGame';
import { useMe } from '@/features/session/store';

/** The chosen tab: the blue of our island's signs. */
const TAB = '#17529C';
/** How many games wait for me. */
const ALERT = '#C2344F';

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
  const turns = useTurns((useGameList().data ?? []).filter((s) => s.status === 'active').slice(0, 12));
  const mine = [...turns.values()].filter(isMyTurn).length;
  const items = [
    { name: 'index', label: t('tabs.us'), Icon: Heart, waiting: 0 },
    { name: 'play', label: t('tabs.play'), Icon: Dices, waiting: mine },
    { name: 'places', label: t('tabs.places'), Icon: MapPinned, waiting: 0 },
    { name: 'house', label: t('tabs.house'), Icon: House, waiting: 0 },
    { name: 'me', label: t('tabs.me'), Icon: null, waiting: 0 },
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
              accessibilityLabel={it.waiting ? `${it.label}. ${t('games.yourTurn')}` : it.label}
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
                backgroundColor: focused ? TAB : 'transparent',
              }}
            >
              <View>
                {it.Icon ? (
                  <it.Icon size={22} strokeWidth={2.2} color={focused ? '#FFFFFF' : colors.textMuted} fill={focused && it.name === 'index' ? '#FFFFFF' : 'transparent'} />
                ) : (
                  <Avatar spec={me?.avatar} accent={me?.accent} size={28} ring={false} />
                )}
                {it.waiting && !focused ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: -7,
                      end: -9,
                      minWidth: 18,
                      height: 18,
                      paddingHorizontal: 4,
                      borderRadius: 9,
                      backgroundColor: ALERT,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text variant="caption" weight="bold" color="#FFFFFF" align="center" style={{ fontSize: 11, lineHeight: 18 }}>
                      {it.waiting}
                    </Text>
                  </View>
                ) : null}
              </View>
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
