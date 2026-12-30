import { Asset } from 'expo-asset';
import { grab } from '@/features/world/engine/store';

/** Written by tools/face.mjs. */
const FILES = {
  tool: require('../../../../assets/face/tool.bin'),
  loader: require('../../../../assets/face/loader.bin'),
  engine: require('../../../../assets/face/engine.bin'),
  face: require('../../../../assets/face/face.bin'),
  hair: require('../../../../assets/face/hair.bin'),
} as Record<'tool' | 'loader' | 'engine' | 'face' | 'hair', number>;

/** One part of the face reader, unpacked. */
export async function unpack(name: keyof typeof FILES): Promise<ArrayBuffer> {
  const r = await grab(Asset.fromModule(FILES[name]).uri);
  if (!r.ok || !r.body) throw new Error(`face ${name}`);
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
