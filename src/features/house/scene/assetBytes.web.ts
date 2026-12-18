import { Asset } from 'expo-asset';

/** The bytes of a bundled asset (a required module). */
export async function assetBytes(module: number): Promise<ArrayBuffer> {
  const res = await fetch(Asset.fromModule(module).uri);
  if (!res.ok) throw new Error('not_found');
  return res.arrayBuffer();
}
