/**
 * Packs the face reader (MediaPipe Tasks, Apache-2.0) for the app: `node tools/face.mjs <folder with the two models>`.
 * It runs on the phone itself and everything it needs is served by us. As published, the library also reports how it
 * is used to Google (never pictures). Nobody here agreed to that, so our copy has that code taken out: this script
 * refuses to write a copy that still knows the address. Its licence and notice travel along in public/licenses.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const wasm = path.join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const out = path.join(root, 'assets/face');
const models = process.argv[2];
mkdirSync(out, { recursive: true });
const pack = (from, name, edit = (b) => b) => {
  const raw = edit(readFileSync(from));
  const small = gzipSync(raw, { level: 9 });
  writeFileSync(path.join(out, name), small);
  console.log(name, raw.length, '->', small.length);
};
/** Takes out the one place that sends anything, and the outside address files would come from by default. */
function quiet(code) {
  const swap = (from, to) => {
    if (code.split(from).length !== 2) throw new Error(`face tool: expected once: ${from.slice(0, 60)}`);
    code = code.replace(from, () => to);
  };
  const start = code.indexOf('flush(t,e){if(this.error)e?.("net-send-failed")');
  const end = code.indexOf('}};class ', start);
  if (start < 0 || end < 0 || end - start > 700) throw new Error('face tool: the reporting code has moved');
  swap(code.slice(start, end + 1), 'flush(t){this.j=[],t?.()}');
  swap('"https://www.gstatic.com/mediapipe/tasks-{task}/1.5.0"', '""');
  if (/https?:\/\/|\/v1\/log|x-goog/.test(code)) throw new Error('face tool: an outside address is left');
  return code;
}
// The library names a module only while running, which our bundler refuses: it stays a file of its own.
pack(
  path.join(wasm, '../vision_bundle.mjs'),
  'tool.bin',
  (b) => `/* MediaPipe Tasks Vision 1.5.0, Apache License 2.0. Changed for USVERSE: usage reports to Google removed. */\n${quiet(b.toString().replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n'))}`,
);
pack(path.join(wasm, 'vision_wasm_internal.js'), 'loader.bin');
pack(path.join(wasm, 'vision_wasm_internal.wasm'), 'engine.bin');
if (models) {
  pack(path.join(models, 'face_landmarker.task'), 'face.bin');
  pack(path.join(models, 'hair_segmenter.tflite'), 'hair.bin');
}
mkdirSync(path.join(root, 'public/licenses'), { recursive: true });
for (const f of ['LICENSE', 'NOTICE']) copyFileSync(path.join(wasm, '..', f), path.join(root, 'public/licenses', `mediapipe-${f}.txt`));
