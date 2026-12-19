import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { ChevronLeft, ChevronRight, Heart, Trash2, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, useReducedMotion, useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, IconButton, OrbitLoader, Text, Sticker } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import type { Profile } from '@/lib/types';
import { StoredVoice } from '@/features/voice/ui';
import { useMediaUri } from './media';
import type { Tile } from './MemoryTile';

function VideoPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  return <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls />;
}

function KenBurns({ uri, active }: { uri: string; active: boolean }) {
  const reduced = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    s.value = 1;
    if (active && !reduced) s.value = withTiming(1.08, { duration: 6000, easing: Easing.out(Easing.quad) });
  }, [uri, active, reduced, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Animated.View style={[{ width: '100%', height: '100%' }, style]}>
      <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="contain" transition={300} />
    </Animated.View>
  );
}

function SharedMedia({ path, kind, slideshow }: { path: string; kind: 'photo' | 'video'; slideshow: boolean }) {
  const { uri } = useMediaUri(path);
  if (!uri) return <OrbitLoader />;
  return kind === 'photo' ? <KenBurns uri={uri} active={slideshow} /> : <VideoPlayer uri={uri} />;
}

/**
 * Full-screen memory viewer. In "rewind" mode (opened from a reminder) it
 * plays the folder as a gentle slideshow.
 */
export function MemoryViewer({
  tiles,
  index,
  onIndex,
  onClose,
  authorOf,
  canDelete,
  onDelete,
  onCover,
  slideshow = false,
}: {
  tiles: Tile[];
  index: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
  authorOf: (t: Tile) => Profile | null;
  canDelete: (t: Tile) => boolean;
  onDelete: (t: Tile) => void;
  onCover?: (t: Tile) => void;
  slideshow?: boolean;
}) {
  const { t } = useTranslation();
  const { colors, rtl } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [playing, setPlaying] = useState(slideshow);
  const tile = index != null ? tiles[index] : null;

  useEffect(() => setPlaying(slideshow), [slideshow]);
  useEffect(() => {
    if (!playing || index == null) return;
    const kind = tile?.source === 'shared' ? tile.item.kind : null;
    const ms = kind === 'video' ? 12000 : 5000;
    const timer = setTimeout(() => onIndex((index + 1) % tiles.length), ms);
    return () => clearTimeout(timer);
  }, [playing, index, tiles.length, onIndex, tile]);

  if (!tile || index == null) return null;
  const author = authorOf(tile);
  const caption = tile.source === 'shared' ? tile.item.caption : tile.source === 'device' ? tile.item.caption : null;
  const Prev = rtl ? ChevronRight : ChevronLeft;
  const Next = rtl ? ChevronLeft : ChevronRight;

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#120B16', direction: rtl ? 'rtl' : 'ltr' }}>
        <View style={{ position: 'absolute', top: insets.top + space[2], left: space[4], right: space[4], zIndex: 2, flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <IconButton icon={X} label={t('common.close')} onPress={onClose} tone="glass" />
          <View style={{ flex: 1, flexDirection: 'row', gap: 3 }}>
            {tiles.map((_, i) => (
              <View key={i} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i <= index ? '#FFFFFF' : '#FFFFFF44' }} />
            ))}
          </View>
          {slideshow ? <IconButton icon={Heart} label={t('places.rewindPause')} tone="glass" active={playing} onPress={() => setPlaying(!playing)} /> : null}
        </View>
        <Animated.View key={index} entering={FadeIn.duration(350)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {tile.source === 'shared' && (tile.item.kind === 'photo' || tile.item.kind === 'video') ? (
            <SharedMedia path={tile.item.storage_path!} kind={tile.item.kind} slideshow={playing} />
          ) : tile.source === 'device' ? (
            tile.item.kind === 'photo' ? (
              <KenBurns uri={tile.item.uri} active={playing} />
            ) : (
              <VideoPlayer uri={tile.item.uri} />
            )
          ) : tile.source === 'shared' && tile.item.kind === 'audio' && tile.item.storage_path ? (
            <View style={{ width: Math.min(width - 48, 420), padding: space[6], gap: space[4], borderRadius: 24, backgroundColor: colors.memoryPaper, alignItems: 'center' }}>
              <Sticker emoji="🎙️" size={72} />
              <View style={{ alignSelf: 'stretch' }}>
                <StoredVoice path={tile.item.storage_path} ms={tile.item.duration_ms ?? 0} />
              </View>
            </View>
          ) : tile.source === 'shared' && tile.item.kind === 'sticker' ? (
            <Sticker emoji={tile.item.sticker} size={200} />
          ) : tile.source === 'shared' ? (
            <View style={{ maxWidth: Math.min(width - 48, 520), padding: space[6], borderRadius: 24, backgroundColor: colors.memoryPaper }}>
              <Text variant="quote" color={colors.memoryInk}>
                {tile.item.body}
              </Text>
            </View>
          ) : null}
        </Animated.View>
        <View style={{ position: 'absolute', bottom: insets.bottom + space[4], left: space[4], right: space[4], gap: space[3] }}>
          {caption ? (
            <Text color="#FFFFFF" align="center">
              {caption}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <IconButton icon={Prev} label={t('common.previous')} tone="glass" disabled={index === 0} onPress={() => onIndex(index - 1)} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              {author ? <Avatar spec={author.avatar} accent={author.accent} size={28} ring={false} /> : null}
              {onCover && tile.source === 'shared' && tile.item.kind === 'photo' ? <IconButton icon={Heart} label={t('places.setCover')} tone="glass" onPress={() => onCover(tile)} /> : null}
              {canDelete(tile) ? <IconButton icon={Trash2} label={t('common.delete')} tone="glass" onPress={() => onDelete(tile)} /> : null}
            </View>
            <IconButton icon={Next} label={t('common.next')} tone="glass" disabled={index >= tiles.length - 1} onPress={() => onIndex(index + 1)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
