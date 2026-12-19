import { describe, expect, it } from 'vitest';
import { formatDuration, voiceExt, voiceMime, waveBars } from './model';

describe('voice notes', () => {
  it('formats lengths as m:ss', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(9_400)).toBe('0:09');
    expect(formatDuration(180_000)).toBe('3:00');
  });

  it('maps recorder types to the ones storage accepts', () => {
    expect(voiceMime('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(voiceMime('audio/mp4;codecs=mp4a.40.2')).toBe('audio/mp4');
    expect(voiceMime('audio/x-m4a')).toBe('audio/mp4');
    expect(voiceMime('')).toBe('audio/mp4');
    expect(voiceExt('audio/webm')).toBe('webm');
    expect(voiceExt('audio/mp4')).toBe('m4a');
  });

  it('draws the same bars for the same recording', () => {
    expect(waveBars('a/b.webm')).toEqual(waveBars('a/b.webm'));
    expect(waveBars('a/b.webm')).not.toEqual(waveBars('a/c.webm'));
    expect(waveBars('x').every((v) => v >= 0.25 && v <= 1)).toBe(true);
  });
});
