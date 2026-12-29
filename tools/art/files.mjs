// Lists every packed file of the 3D world for the bundler: node tools/art/files.mjs
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
const root = new URL('../../assets/world/', import.meta.url);
const kinds = [
  ['tex', '.webp'],
  ['sky', '.webp'],
  ['model', '.bin'],
];
let out = `import { Asset } from 'expo-asset';

/** Written by tools/art/files.mjs: every picture and model of the world, in two sizes. */
export type Detail = 'hi' | 'lo';
type Kind = 'tex' | 'sky' | 'model';
const SOUND: Record<string, number> = { effects: require('../../../../assets/world/sound/effects.bin') };

const FILES: Record<Kind, Record<Detail, Record<string, number>>> = {\n`;
for (const [kind, ext] of kinds) {
  out += `  ${kind}: {\n`;
  for (const detail of ['hi', 'lo']) {
    const dir = new URL(`${kind}/${detail}/`, root);
    const names = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(ext) && !f.startsWith('try')) : [];
    out += `    ${detail}: {\n${names.map((f) => `      ${/^[a-z]\w*$/i.test(f.slice(0, -ext.length)) ? f.slice(0, -ext.length) : `'${f.slice(0, -ext.length)}'`}: require('../../../../assets/world/${kind}/${detail}/${f}'),\n`).join('')}    },\n`;
  }
  out += '  },\n';
}
out += `};

export function fileUrl(kind: Kind | 'sound', name: string, detail: Detail = 'hi') {
  const id = kind === 'sound' ? SOUND[name] : FILES[kind][detail][name];
  if (id === undefined) throw new Error(\`\${kind} \${name}\`);
  return Asset.fromModule(id).uri;
}

/** Every file there is, in both sizes. */
export const allFiles = () => [SOUND, ...Object.values(FILES).flatMap((f) => [f.hi, f.lo])].flatMap((f) => Object.values(f).map((id) => Asset.fromModule(id).uri));
`;
writeFileSync(new URL('../../src/features/world/engine/files.ts', import.meta.url), out);
