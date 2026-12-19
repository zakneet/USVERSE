import { Image } from 'expo-image';
import { Mic, Play, Smartphone } from 'lucide-react-native';
import { View } from 'react-native';
import { Avatar, OrbitLoader, Tap, Text, Sticker } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { formatDuration, waveBars } from '@/features/voice/model';
import type { MemoryItem, Profile } from '@/lib/types';
import { useMediaUri, type DeviceItem } from './media';

export type Tile = { source: 'shared'; item: MemoryItem } | { source: 'device'; item: DeviceItem } | { source: 'uploading'; id: string; uri: string; kind: 'photo' | 'video' };

export const tileId = (t: Tile) => (t.source === 'uploading' ? t.id : t.item.id);

function SharedVisual({ item }: { item: MemoryItem }) {
  const { colors } = useTheme();
  const { uri, error } = useMediaUri(item.kind === 'photo' ? item.storage_path : null);
  if (item.kind === 'photo') {
    return uri ? (
      <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" transition={200} recyclingKey={item.id} />
    ) : (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSunken }}>{error ? <Text variant="caption">⚠︎</Text> : <OrbitLoader size={28} />}</View>
    );
  }
  if (item.kind === 'video') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2E1E37' }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF33', alignItems: 'center', justifyContent: 'center' }}>
          <Play size={20} color="#FFF" fill="#FFF" />
        </View>
        {item.duration_ms ? (
          <Text variant="caption" color="#FFF" style={{ position: 'absolute', bottom: 8, end: 10 }}>
            {Math.round(item.duration_ms / 1000)}s
          </Text>
        ) : null}
      </View>
    );
  }
  if (item.kind === 'audio') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[2], backgroundColor: accents.peach.soft }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: accents.peach.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Mic size={20} color="#FFF" />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', height: 18, gap: 2, width: '64%' }}>
          {waveBars(item.id, 12).map((h, i) => (
            <View key={i} style={{ flex: 1, height: `${h * 100}%`, borderRadius: 2, backgroundColor: accents.peach.ink, opacity: 0.55 }} />
          ))}
        </View>
        {item.duration_ms ? (
          <Text variant="caption" color={accents.peach.ink}>
            {formatDuration(item.duration_ms)}
          </Text>
        ) : null}
      </View>
    );
  }
  if (item.kind === 'sticker') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Sticker emoji={item.sticker} size={84} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, padding: space[3], backgroundColor: colors.memoryPaper }}>
      <Text variant="quote" color={colors.memoryInk} numberOfLines={6} style={{ fontSize: 16, lineHeight: 22 }}>
        {item.body}
      </Text>
    </View>
  );
}

export function MemoryTile({ tile, author, onPress }: { tile: Tile; author?: Profile | null; onPress: () => void }) {
  const { colors } = useTheme();
  const tilt = (tileId(tile).charCodeAt(0) % 5) - 2;
  return (
    <Tap onPress={onPress} pressScale={0.96} disabled={tile.source === 'uploading'} accessibilityLabel={tile.source === 'shared' ? (tile.item.caption ?? tile.item.kind) : 'memory'}>
      <View
        style={{
          aspectRatio: tile.source === 'shared' && tile.item.kind === 'note' ? 0.9 : 1,
          borderRadius: radius.md,
          overflow: 'hidden',
          backgroundColor: colors.surface,
          transform: [{ rotate: `${tilt * 0.6}deg` }],
          borderWidth: 4,
          borderColor: colors.memoryPaper,
        }}
      >
        {tile.source === 'shared' ? <SharedVisual item={tile.item} /> : null}
        {tile.source === 'device' ? (
          tile.item.kind === 'photo' ? (
            <Image source={{ uri: tile.item.uri }} style={{ flex: 1 }} contentFit="cover" />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2E1E37' }}>
              <Play size={20} color="#FFF" fill="#FFF" />
            </View>
          )
        ) : null}
        {tile.source === 'uploading' ? (
          <View style={{ flex: 1 }}>
            {tile.kind === 'photo' ? <Image source={{ uri: tile.uri }} style={{ flex: 1, opacity: 0.5 }} contentFit="cover" /> : null}
            <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
              <OrbitLoader size={30} />
            </View>
          </View>
        ) : null}
        {tile.source === 'device' ? (
          <View style={{ position: 'absolute', top: 6, end: 6, padding: 5, borderRadius: 10, backgroundColor: '#22152ACC' }}>
            <Smartphone size={12} color="#FFF" />
          </View>
        ) : null}
        {author ? (
          <View style={{ position: 'absolute', bottom: 6, start: 6 }}>
            <Avatar spec={author.avatar} accent={author.accent} size={22} ring={false} />
          </View>
        ) : null}
      </View>
    </Tap>
  );
}
