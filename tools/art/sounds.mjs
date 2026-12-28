// Works out every sound of the world and packs them: node --experimental-strip-types tools/art/sounds.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { pack } from '../../src/features/world/audio/bank.ts';
import { KIT, LOOPS, SOUNDS, TAKES } from '../../src/features/world/audio/synth.ts';

const RATE = 24000;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const out = [];
for (const [k, f] of Object.entries(SOUNDS)) for (let i = 0; i < (TAKES[k] ?? 1); i++) out.push([`fx:${k}:${i}`, f(RATE, rnd)]);
for (const [k, f] of Object.entries(LOOPS)) out.push([`loop:${k}`, f(RATE, rnd)]);
for (const [k, f] of Object.entries(KIT)) out.push([`kit:${k}`, f(RATE, rnd)]);
const file = pack(RATE, out);
const dir = new URL('../../assets/world/sound/', import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('effects.bin', dir), file);
console.log(`${out.length} sounds, ${(out.reduce((n, [, b]) => n + b.length, 0) / RATE).toFixed(0)} s, ${(file.length / 1024).toFixed(0)} KB`);
