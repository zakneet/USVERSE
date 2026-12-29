// Writes the island's layout and heights for the modelling scripts:
//   node --experimental-strip-types tools/art/map.mjs <out>
import { mkdirSync, writeFileSync } from 'node:fs';
import * as m from '../../src/features/world/island/map.ts';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const N = 740;
const half = 37;
const h = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = m.groundHeight(((i + 0.5) / N) * 2 * half - half, ((j + 0.5) / N) * 2 * half - half);
writeFileSync(`${out}/height.bin`, h);
const edge = Array.from({ length: 1440 }, (_, i) => m.edgeAt((i / 1440) * Math.PI * 2));
const {
  PLAZA,
  HOUSE,
  PIZZERIA,
  LOVE_TREE,
  TOWER,
  DOCK,
  STAGE,
  EASEL,
  POND,
  CAMPFIRE,
  MAILBOX,
  SWING,
  PET_HOME,
  GARDEN,
  BROOK,
  MEMORIES,
  LOGS,
  BENCHES,
  PLANTS,
  PATHS,
  POND_LEVEL,
  TABLES,
  POLES,
  BRIDGE,
  PIER,
  LANTERNS,
  CAFE,
} = m;
writeFileSync(
  `${out}/map.json`,
  JSON.stringify({
    N,
    half,
    edge,
    PLAZA,
    HOUSE,
    PIZZERIA,
    LOVE_TREE,
    TOWER,
    DOCK,
    STAGE,
    EASEL,
    POND,
    CAMPFIRE,
    MAILBOX,
    SWING,
    PET_HOME,
    GARDEN,
    BROOK,
    MEMORIES,
    LOGS,
    BENCHES,
    PLANTS,
    PATHS,
    POND_LEVEL,
    TABLES,
    POLES,
    BRIDGE,
    PIER,
    LANTERNS,
    CAFE,
  }),
);
