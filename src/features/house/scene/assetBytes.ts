import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

/** The bytes of a bundled asset (a required module). */
export async function assetBytes(module: number): Promise<ArrayBuffer> {
  const asset = await Asset.fromModule(module).downloadAsync();
  if (!asset.localUri) throw new Error('not_found');
  return new File(asset.localUri).arrayBuffer();
}
