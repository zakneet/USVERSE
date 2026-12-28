import { Asset } from 'expo-asset';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { SRGBColorSpace, type Texture, TextureLoader } from 'three';
import { stickerFor } from '@/design/components';
import { FOLDER_TINTS } from '@/features/places/FolderCard';
import { useMediaUri } from '@/features/places/media';
import type { IslandPlace } from './Scenery';

/** Loads a picture for the scene. Browsers only: on native the frame shows its colour. */
function usePicture(uri: string | null) {
  const [state, setState] = useState<{ uri: string; texture: Texture } | null>(null);
  useEffect(() => {
    if (!uri || Platform.OS !== 'web') return;
    let alive = true;
    let mine: Texture | null = null;
    new TextureLoader().setCrossOrigin('anonymous').load(
      uri,
      (t) => {
        if (!alive) {
          t.dispose();
          return;
        }
        mine = t;
        t.colorSpace = SRGBColorSpace;
        // Fill the square frame, cropping the longer side.
        const { width: w, height: h } = t.image as { width: number; height: number };
        if (w > h) {
          t.repeat.set(h / w, 1);
          t.offset.set((1 - h / w) / 2, 0);
        } else if (h > w) {
          t.repeat.set(1, w / h);
          t.offset.set(0, (1 - w / h) / 2);
        }
        setState({ uri, texture: t });
      },
      undefined,
      // No picture: the frame keeps its colour and sticker.
      () => undefined,
    );
    return () => {
      alive = false;
      mine?.dispose();
    };
  }, [uri]);
  return state && state.uri === uri ? state.texture : null;
}

/** One of our places, framed: its cover photo, or its sticker on a colour. */
export function Picture({ place, index }: { place: IslandPlace; index: number }) {
  const { uri } = useMediaUri(place.cover);
  const photo = usePicture(uri);
  const sticker = stickerFor(place.emoji ?? '📍') as number | undefined;
  const emoji = usePicture(place.cover || !sticker || Platform.OS !== 'web' ? null : Asset.fromModule(sticker).uri);
  return (
    <group position={[0, 1.02, 0]} rotation={[-0.14, 0, 0]}>
      <mesh position={[0, 0, 0.012]}>
        <planeGeometry args={[0.76, 0.76]} />
        <meshBasicMaterial key={photo ? 'photo' : 'tint'} map={photo} color={photo ? '#FFFFFF' : (place.tint ?? FOLDER_TINTS[index % FOLDER_TINTS.length])} toneMapped={false} />
      </mesh>
      {!photo && emoji ? (
        <mesh position={[0, 0, 0.02]}>
          <planeGeometry args={[0.52, 0.52]} />
          <meshBasicMaterial map={emoji} transparent toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}
