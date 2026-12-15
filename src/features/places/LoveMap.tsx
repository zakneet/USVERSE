import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import MapView, { Marker, Polyline, type Region } from 'react-native-maps';
import { Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import type { MemoryFolder } from '@/lib/types';

export type LoveMapProps = {
  folders: MemoryFolder[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  height: number;
};

/** Native Love Map: every pinned folder, joined by the dotted path of "us". */
export function LoveMap({ folders, selectedId, onSelect, height }: LoveMapProps) {
  const { colors, accent, dark } = useTheme();
  const map = useRef<MapView>(null);
  const pinned = useMemo(() => folders.filter((f) => f.latitude != null && f.longitude != null), [folders]);
  const path = useMemo(
    () =>
      [...pinned]
        .sort((a, b) => a.visited_on.localeCompare(b.visited_on))
        .map((f) => ({ latitude: f.latitude!, longitude: f.longitude! })),
    [pinned],
  );

  useEffect(() => {
    if (!pinned.length) return;
    const t = setTimeout(() => {
      map.current?.fitToCoordinates(
        pinned.map((f) => ({ latitude: f.latitude!, longitude: f.longitude! })),
        { edgePadding: { top: 60, bottom: 60, left: 60, right: 60 }, animated: true },
      );
    }, 300);
    return () => clearTimeout(t);
  }, [pinned]);

  const initial: Region = pinned[0]
    ? { latitude: pinned[0].latitude!, longitude: pinned[0].longitude!, latitudeDelta: 20, longitudeDelta: 20 }
    : { latitude: 30, longitude: 10, latitudeDelta: 60, longitudeDelta: 60 };

  return (
    <View style={{ height, borderRadius: 28, overflow: 'hidden' }}>
      <MapView ref={map} style={{ flex: 1 }} initialRegion={initial} userInterfaceStyle={dark ? 'dark' : 'light'} showsPointsOfInterests={false} toolbarEnabled={false}>
        {path.length > 1 ? <Polyline coordinates={path} strokeColor={colors.love} strokeWidth={3} lineDashPattern={[6, 8]} /> : null}
        {pinned.map((f) => (
          <Marker key={f.id} coordinate={{ latitude: f.latitude!, longitude: f.longitude! }} onPress={() => onSelect(f.id)} tracksViewChanges={false} title={f.title}>
            <View
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                width: selectedId === f.id ? 52 : 42,
                height: selectedId === f.id ? 52 : 42,
                borderRadius: 26,
                backgroundColor: '#FFFFFF',
                borderWidth: 3,
                borderColor: selectedId === f.id ? colors.love : accent.base,
              }}
            >
              <Text style={{ fontSize: selectedId === f.id ? 24 : 20 }}>{f.emoji ?? '📍'}</Text>
            </View>
          </Marker>
        ))}
      </MapView>
    </View>
  );
}
