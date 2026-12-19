import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import type { MemoryKind } from '@/lib/types';

const BUCKET = 'memories';
const isNative = Platform.OS !== 'web';

// ───────────────────────────────── device vault (offline copies + phone-only items)
function vaultDir(...parts: string[]) {
  const dir = new Directory(Paths.document, 'usverse-vault', ...parts);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

const safeName = (path: string) => path.replace(/[^a-zA-Z0-9._-]/g, '_');

/** Local items that never leave this phone ("keep on this phone only"). */
export type DeviceItem = {
  id: string;
  folderId: string;
  kind: Extract<MemoryKind, 'photo' | 'video'>;
  uri: string;
  mime: string;
  caption: string | null;
  createdAt: string;
  width?: number | null;
  height?: number | null;
};

const indexKey = (folderId: string) => `usverse.device-items.${folderId}`;

export async function listDeviceItems(folderId: string): Promise<DeviceItem[]> {
  if (!isNative) return [];
  const raw = await AsyncStorage.getItem(indexKey(folderId));
  const items = raw ? (JSON.parse(raw) as DeviceItem[]) : [];
  return items.filter((i) => new File(i.uri).exists);
}

export async function addDeviceItem(folderId: string, src: { uri: string; mime: string; kind: DeviceItem['kind']; width?: number; height?: number }, caption: string | null) {
  const id = randomUUID();
  const ext = src.mime.split('/')[1]?.replace('quicktime', 'mov').replace('jpeg', 'jpg') ?? 'bin';
  const dest = new File(vaultDir('device', folderId), `${id}.${ext}`);
  await new File(src.uri).copy(dest);
  const item: DeviceItem = { id, folderId, kind: src.kind, uri: dest.uri, mime: src.mime, caption, createdAt: new Date().toISOString(), width: src.width ?? null, height: src.height ?? null };
  const items = await listDeviceItems(folderId);
  await AsyncStorage.setItem(indexKey(folderId), JSON.stringify([...items, item]));
  return item;
}

export async function removeDeviceItem(folderId: string, id: string) {
  const items = await listDeviceItems(folderId);
  const it = items.find((i) => i.id === id);
  if (it) {
    const f = new File(it.uri);
    if (f.exists) f.delete();
  }
  await AsyncStorage.setItem(indexKey(folderId), JSON.stringify(items.filter((i) => i.id !== id)));
}

export async function removeDeviceFolder(folderId: string) {
  if (!isNative) return;
  const dir = new Directory(Paths.document, 'usverse-vault', 'device', folderId);
  if (dir.exists) dir.delete();
  await AsyncStorage.removeItem(indexKey(folderId));
}

// ───────────────────────────────── shared media (private bucket)
export function storagePathFor(coupleId: string, folderId: string, isPrivate: boolean, userId: string, ext: string) {
  const name = `${randomUUID()}.${ext}`;
  return isPrivate ? `${coupleId}/private/${userId}/${name}` : `${coupleId}/${folderId}/${name}`;
}

export async function uploadMedia(path: string, uri: string, mime: string) {
  let body: ArrayBuffer | Blob;
  if (isNative) body = await new File(uri).arrayBuffer();
  else {
    // A browser recorder reports e.g. "audio/webm;codecs=opus": send the plain type the bucket accepts.
    const blob = await (await fetch(uri)).blob();
    body = blob.type === mime ? blob : new Blob([blob], { type: mime });
  }
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: mime, upsert: false });
  if (error) throw error;
  // Keep a local copy so the uploader's own memories work offline immediately.
  if (isNative) {
    try {
      await new File(uri).copy(new File(vaultDir('shared'), safeName(path)));
    } catch {
      // cache is best-effort
    }
  }
}

export async function deleteMedia(path: string) {
  await supabase.storage.from(BUCKET).remove([path]);
  if (isNative) {
    const f = new File(vaultDir('shared'), safeName(path));
    if (f.exists) f.delete();
  }
}

const signed = new Map<string, { url: string; exp: number }>();
async function signedUrl(path: string) {
  const hit = signed.get(path);
  if (hit && hit.exp > Date.now() + 60_000) return hit.url;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  signed.set(path, { url: data.signedUrl, exp: Date.now() + 3600_000 });
  return data.signedUrl;
}

/**
 * Resolves a storage path to something displayable. On phones the file is
 * downloaded once into the vault, so memories open offline afterwards.
 */
export async function resolveMedia(path: string): Promise<string> {
  if (!isNative) return signedUrl(path);
  const local = new File(vaultDir('shared'), safeName(path));
  if (local.exists) return local.uri;
  const url = await signedUrl(path);
  try {
    const f = await File.downloadFileAsync(url, local);
    return f.uri;
  } catch {
    return url;
  }
}

export function useMediaUri(path: string | null | undefined) {
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    setError(false);
    if (!path) {
      setUri(null);
      return;
    }
    resolveMedia(path)
      .then((u) => alive && setUri(u))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [path]);
  return { uri, error };
}

export const extFor = (mime: string) =>
  ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'video/mp4': 'mp4', 'video/quicktime': 'mov' })[mime] ?? mime.split('/')[1] ?? 'bin';

// ───────────────────────────────── cleanup
async function removeInChunks(paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    await supabase.storage.from(BUCKET).remove(paths.slice(i, i + 100));
  }
}

/** Removes my uploads whose memory row no longer exists. Safe to run often. */
export async function purgeMyOrphanedMedia() {
  const { data, error } = await supabase.rpc('my_orphaned_media');
  if (error || !data?.length) return 0;
  await removeInChunks(data as string[]);
  return (data as string[]).length;
}

/** Removes every file I uploaded (account deletion / closing our space). */
export async function purgeAllMyMedia() {
  const { data, error } = await supabase.rpc('my_media_paths');
  if (error) throw error;
  if (data?.length) await removeInChunks(data as string[]);
}

/** Forgets every memory kept on this phone (vault files + indexes). */
export async function wipeDeviceVault() {
  if (!isNative) return;
  const dir = new Directory(Paths.document, 'usverse-vault');
  if (dir.exists) dir.delete();
  const all = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(all.filter((k) => k.startsWith('usverse.device-items.')));
}
