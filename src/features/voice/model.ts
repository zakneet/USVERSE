/** Voice notes: longest recording, and how files are named and typed. Plain TypeScript, tested by Vitest. */
export const MAX_VOICE_SECONDS = 180;

/** m:ss, for a length in milliseconds. */
export function formatDuration(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** The type the storage bucket accepts, from what a recorder reports ("audio/webm;codecs=opus" → "audio/webm"). */
export function voiceMime(reported: string | null | undefined, fallback = 'audio/mp4') {
  const base = (reported ?? '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-m4a' || base === 'audio/m4a' || base === 'audio/aac' || base === 'audio/mp4') return 'audio/mp4';
  if (base === 'audio/webm' || base === 'audio/mpeg') return base;
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'video/mp4') return 'audio/mp4';
  return fallback;
}

export const voiceExt = (mime: string) => (mime === 'audio/webm' ? 'webm' : mime === 'audio/mpeg' ? 'mp3' : 'm4a');

/** Bar heights (0.25–1) for the drawn waveform: a decoration that stays the same for one recording. */
export function waveBars(seed: string, count = 32) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    const wave = 0.55 + 0.35 * Math.sin((i / count) * Math.PI);
    out.push(Math.max(0.25, Math.min(1, wave * (0.55 + (h % 1000) / 1100))));
  }
  return out;
}
