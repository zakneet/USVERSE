import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';
import { deleteMedia, uploadMedia } from '@/features/places/media';
import { voiceExt, voiceMime } from './model';

export type Recording = { uri: string; ms: number };

/** Uploads a recording into the private bucket under `dir` and returns its path and type. */
export async function uploadVoice(dir: string, rec: Recording): Promise<{ path: string; mime: string }> {
  let mime = 'audio/mp4';
  if (Platform.OS === 'web') mime = voiceMime((await (await fetch(rec.uri)).blob()).type, 'audio/webm');
  const path = `${dir}/${randomUUID()}.${voiceExt(mime)}`;
  await uploadMedia(path, rec.uri, mime);
  return { path, mime };
}

export const removeVoice = (path: string) => deleteMedia(path).catch(() => undefined);
