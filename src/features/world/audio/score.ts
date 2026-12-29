import type { Voice } from './notes';
import type { DrumName } from './synth';

/**
 * The music, written as patterns. `x` is a hit, `o` a soft one, `.` silence; in
 * tonal lines a digit is a note of the current chord (counting up through the
 * octaves), and tunes are written with real note names, `-` holding the note.
 */
type Line = { gain: number; from?: number; to?: number; every?: number; swing?: number };
type Drum = Line & { drum: DrumName; hits: string };
type Part = Line & { voice: Voice; oct: number; notes: string };
type Tune = Line & { voice: Voice; tune: string; echo?: number };
type Pad = Line & { pad: number };
export type Layer = Drum | Part | Tune | Pad;
export type Track = { bpm: number; faster?: number; steps: number; perBeat: number; chords: string; layers: Layer[]; room: number };

const NOTES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUALITY: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus4: [0, 5, 7],
  '7sus4': [0, 5, 7, 10],
  add9: [0, 4, 7, 14],
  '6': [0, 4, 7, 9],
  dim: [0, 3, 6],
};
export const midi = (name: string) => {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(name);
  return 12 * (Number(m[3]) + 1) + NOTES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};
export const hertz = (m: number) => 440 * 2 ** ((m - 69) / 12);
export function chord(name: string) {
  const m = /^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/.exec(name);
  const tones = m && QUALITY[m[3]];
  if (!m || !tones) throw new Error(name);
  const pc = (l: string, a: string) => (NOTES[l] + (a === '#' ? 1 : a === 'b' ? -1 : 0) + 12) % 12;
  const root = pc(m[1], m[2]);
  return { root, bass: m[4] ? pc(m[4], m[5]) : root, tones };
}

export const TRACKS = {
  /** Late afternoon on the island: a guitar, a music box now and then. */
  island: {
    bpm: 76,
    steps: 8,
    perBeat: 2,
    room: 0.35,
    chords: 'Dadd9 D/F# Gmaj7 A7sus4 Bm7 F#m7 Gmaj7 A7 Gmaj7 A7/G F#m7 Bm7 Em7 A7sus4 Dadd9 Dadd9',
    layers: [
      { voice: 'guitar', oct: 3, notes: '0 2 3 4 3 2 4 2', gain: 0.5 },
      { voice: 'bass', oct: 2, notes: 'r . . . r . . .', gain: 0.4 },
      { pad: 4, gain: 0.32 },
      {
        voice: 'box',
        every: 2,
        gain: 0.26,
        echo: 0.3,
        tune: 'F#5 - - A5 - - E5 - | D5 - - F#5 - - - . | B5 - - A5 - F#5 - E5 | E5 - - - D5 - E5 - | F#5 - - D5 - - B4 - | A4 - - C#5 - - - . | B4 - D5 - G5 - F#5 - | E5 - - - - - . . | B5 - - A5 - - G5 - | A5 - - G5 - - E5 - | F#5 - - A5 - - C#6 - | B5 - - - F#5 - - . | G5 - - F#5 - E5 - - | E5 - D5 - E5 - G5 - | F#5 - - - D5 - - - | D5 - - - - - . .',
      },
      { drum: 'shaker', hits: '. . o . . . o .', gain: 0.16, from: 0.4 },
    ],
  },
  /** Under the stars: harp and piano, slowly. */
  night: {
    bpm: 58,
    steps: 8,
    perBeat: 2,
    room: 0.6,
    chords: 'Cmaj7 Am7 Fmaj7 G6 Em7 Am7 Dm7 G7sus4 Fmaj7 G/F Em7 Am7 Dm7 G7 Cadd9 Cadd9',
    layers: [
      { voice: 'harp', oct: 3, notes: '0 1 2 4 5 4 2 1', gain: 0.42 },
      { voice: 'bass', oct: 2, notes: 'r . . . . . . .', gain: 0.3 },
      { pad: 4, gain: 0.4 },
      {
        voice: 'piano',
        every: 2,
        gain: 0.34,
        echo: 0.35,
        tune: 'E5 - - - G5 - - - | E5 - - D5 C5 - - - | A4 - - - C5 - E5 - | D5 - - - - - . . | B4 - - - D5 - G5 - | E5 - - - C5 - - - | F5 - - E5 D5 - C5 - | D5 - - - - - - . | A5 - - - G5 - E5 - | D5 - - - G5 - - - | G5 - - F#5 G5 - B4 - | C5 - - - E5 - - - | F5 - - - E5 - D5 - | B4 - - - D5 - - - | C5 - - - - - G4 - | C5 - - - - - . .',
      },
    ],
  },
  /** The pizza kitchen: a tarantella that gets faster as orders pile up. */
  kitchen: {
    bpm: 124,
    faster: 34,
    steps: 6,
    perBeat: 3,
    room: 0.14,
    chords: 'Am Am E7 E7 E7 E7 Am Am Am A7 Dm Dm Am E7 Am Am C C G G Dm Dm Am Am Dm Am E7 Am Dm Am E7 Am',
    layers: [
      { voice: 'bass', oct: 2, notes: 'r . . f . .', gain: 0.55 },
      { voice: 'accordion', oct: 3, notes: '. . 123 . . 123', gain: 0.24 },
      { drum: 'tamb', hits: 'x . o x . o', gain: 0.3 },
      { drum: 'kick', hits: 'x . . x . .', gain: 0.42, from: 0.35 },
      { drum: 'clap', hits: '. . . x . .', gain: 0.26, from: 0.6 },
      { drum: 'snare', hits: '. o o x o o', gain: 0.18, from: 0.8 },
      {
        voice: 'mandolin',
        gain: 0.34,
        tune: 'A4 - C5 E5 - C5 | A4 - C5 E5 - - | D5 - B4 G#4 - B4 | D5 C5 B4 E5 - - | E5 - D5 B4 - D5 | F5 - E5 D5 - B4 | C5 - B4 A4 - C5 | E5 - - - - . | A5 - G5 E5 - C5 | A5 - G5 E5 - C#5 | F5 - E5 D5 - F5 | A5 - - F5 - - | E5 - C5 A4 - C5 | B4 - D5 G#4 - B4 | A4 - E5 C5 - A4 | A4 - - - - . | G5 - E5 C5 - E5 | G5 A5 G5 E5 - - | D5 - B4 G4 - B4 | D5 E5 D5 B4 - - | F5 - D5 A4 - D5 | F5 G5 F5 D5 - - | E5 - C5 A4 - C5 | E5 - - - - . | A5 - F5 D5 - F5 | E5 - C5 A4 - C5 | D5 - B4 G#4 - B4 | C5 B4 C5 E5 - - | A5 - F5 D5 - F5 | E5 - C5 A4 - C5 | B4 - E5 G#4 - B4 | A4 - - - - .',
      },
      { voice: 'accordion', oct: 4, notes: '1 . 2 3 . 2', gain: 0.12, from: 0.5 },
    ],
  },
  /** The race: driving drums and a tune with wind in it. */
  race: {
    bpm: 148,
    faster: 10,
    steps: 16,
    perBeat: 4,
    room: 0.18,
    chords: 'Em C G D Em C D Bm C D Em G C D E7sus4 E',
    layers: [
      { drum: 'kick', hits: 'x . . . . . x . x . . . . . o .', gain: 0.62 },
      { drum: 'snare', hits: '. . . . x . . . . . . . x . . o', gain: 0.4 },
      { drum: 'hat', hits: 'x . o . x . o . x . o . x . o .', gain: 0.24 },
      { drum: 'openhat', hits: '. . x . . . x . . . x . . . x .', gain: 0.16, from: 0.6 },
      { voice: 'bass', oct: 2, notes: 'r . r . r . r . r . r . f . u .', gain: 0.6 },
      { voice: 'stab', oct: 4, notes: '012 . . 012 . . 012 . . . 012 . . 012 . .', gain: 0.18 },
      { pad: 4, gain: 0.22 },
      { voice: 'marimba', oct: 5, notes: '0 . 1 . 2 . 1 . 0 . 2 . 1 . 2 .', gain: 0.16, from: 0.35 },
      {
        voice: 'piano',
        every: 2,
        gain: 0.36,
        tune: 'E5 - - - - - G5 - - - B5 - - - - - | A5 - - - G5 - - - E5 - - - - - - . | D5 - - - - - G5 - - - A5 - B5 - - - | A5 - - - - - - - F#5 - - - - - - . | G5 - - - - - B5 - - - D6 - - - - - | C6 - - - B5 - - - G5 - - - - - - . | A5 - - - F#5 - - - A5 - - - D6 - - - | B5 - - - - - - - - - - - . . . . | E6 - - - D6 - - - C6 - - - G5 - - - | F#5 - - - A5 - - - D6 - - - - - - . | B5 - - - G5 - - - E5 - - - G5 - - - | D6 - - - - - B5 - - - - - - - - . | E6 - - - C6 - - - G5 - - - E5 - - - | F#5 - - - A5 - - - F#6 - - - - - - . | E6 - - - - - - - D6 - - - B5 - - - | E6 - - - - - - - - - - - . . . .',
      },
    ],
  },
  /** The tower: small careful notes and a clock. */
  tower: {
    bpm: 92,
    steps: 8,
    perBeat: 2,
    room: 0.55,
    chords: 'Dm Dm Bb A7 Gm Dm Bb A7sus4 Dm C Bb Gm Dm Bb Asus4 A',
    layers: [
      { voice: 'pizz', oct: 3, notes: '0 . 2 . 1 . 2 3', gain: 0.4 },
      { voice: 'bass', oct: 2, notes: 'r . . . . . f .', gain: 0.34 },
      { drum: 'rim', hits: 'o . . . o . . .', gain: 0.16 },
      { pad: 4, gain: 0.26 },
      {
        voice: 'box',
        every: 2,
        gain: 0.24,
        echo: 0.4,
        tune: 'D5 - - - F5 - A5 - | G5 - F5 - E5 - F5 - | D5 - - - Bb4 - D5 - | C#5 - - - - - . . | G5 - - - Bb5 - A5 - | F5 - - - D5 - - - | F5 - E5 - D5 - F5 - | E5 - - - - - . . | A5 - - - D6 - C6 - | C6 - Bb5 - G5 - E5 - | D5 - F5 - Bb5 - - - | A5 - G5 - F5 - G5 - | A5 - - - F5 - D5 - | F5 - - - D5 - Bb4 - | A4 - D5 - E5 - G5 - | C#5 - - - - - . .',
      },
    ],
  },
  /** Before and during a duel. */
  duel: {
    bpm: 126,
    faster: 16,
    steps: 16,
    perBeat: 4,
    room: 0.16,
    chords: 'Am Am F G Am Am Dm E7',
    layers: [
      { drum: 'kick', hits: 'x . . x . . x . . . x . . . . .', gain: 0.5 },
      { drum: 'rim', hits: '. . x . . x . . x . . x . . x .', gain: 0.24 },
      { drum: 'clap', hits: '. . . . x . . . . . . . x . . .', gain: 0.32 },
      { drum: 'shaker', hits: 'o o x o o o x o o o x o o o x o', gain: 0.18 },
      { voice: 'bass', oct: 2, notes: 'r . . r . . r . . . f . r . u .', gain: 0.55 },
      { voice: 'pizz', oct: 4, notes: '0 . . 1 . . 2 . . . 1 . 3 . 2 .', gain: 0.3 },
      { voice: 'marimba', oct: 5, notes: '. . 2 . . 3 . . 2 . . 1 . . 0 .', gain: 0.2, from: 0.5 },
    ],
  },
  /** The blue café: an oud over a darbuka, in the mode called hijaz. */
  cafe: {
    bpm: 98,
    steps: 8,
    perBeat: 2,
    room: 0.22,
    chords: 'D D Gm D D Gm Cm D Gm Gm Gm D Cm D Cm D',
    layers: [
      { drum: 'dum', hits: 'x . . . x . . .', gain: 0.4 },
      { drum: 'tek', hits: '. x . x . . x .', gain: 0.22 },
      { drum: 'tek', hits: '. . . . . o . o', gain: 0.13, from: 0.4 },
      { drum: 'tamb', hits: 'o . o . o . o .', gain: 0.1, from: 0.4 },
      { voice: 'bass', oct: 2, notes: 'r . . . f . r .', gain: 0.36 },
      {
        voice: 'oud',
        gain: 0.42,
        tune: 'D5 - Eb5 F#5 G5 - F#5 Eb5 | D5 - - - A4 - D5 - | G5 - F#5 G5 Bb5 - A5 G5 | F#5 - Eb5 - D5 - - - | A5 - - Bb5 A5 G5 F#5 A5 | G5 - A5 G5 F#5 Eb5 D5 - | Eb5 - F#5 G5 F#5 Eb5 D5 C5 | D5 - - - - - . . | G5 - - A5 Bb5 - C6 - | Bb5 - A5 G5 A5 - - - | G5 - A5 Bb5 A5 G5 F#5 Eb5 | F#5 - - - D5 - - - | C5 - D5 Eb5 F#5 - G5 - | A5 - G5 F#5 G5 F#5 Eb5 - | Eb5 - D5 C5 Eb5 - D5 C5 | D5 - - - - - . .',
      },
      { voice: 'oud', every: 2, oct: 3, notes: '. . 2 . . 1 2 .', gain: 0.16 },
      { pad: 3, gain: 0.16 },
    ],
  },
  /** For dancing in the square. */
  dance: {
    bpm: 112,
    steps: 16,
    perBeat: 4,
    room: 0.18,
    chords: 'Fmaj7 G6 Em7 Am7 Fmaj7 G6 Cmaj7 C7',
    layers: [
      { drum: 'kick', hits: 'x . . . x . . . x . . . x . . .', gain: 0.62 },
      { drum: 'clap', hits: '. . . . x . . . . . . . x . . .', gain: 0.4 },
      { drum: 'openhat', hits: '. . x . . . x . . . x . . . x .', gain: 0.24 },
      { drum: 'hat', hits: 'o o . o o o . o o o . o o o . x', gain: 0.18 },
      { voice: 'bass', oct: 2, notes: 'r . . u r . u . r . . u r . f u', gain: 0.6 },
      { voice: 'guitar', oct: 4, notes: '. . 123 . . . 123 . . 123 . . . . 123 .', gain: 0.2 },
      { voice: 'stab', oct: 4, notes: '. . . . . . . . . . . . . . 012 .', gain: 0.13 },
      {
        voice: 'marimba',
        gain: 0.36,
        tune: 'A5 - . C6 . A5 - . G5 - . A5 . . . . | B5 - . D6 . B5 - . G5 - . . . . . . | G5 - . B5 . G5 - . E5 - . G5 . . . . | A5 - . . E5 - A5 - C6 - . B5 . A5 - . | A5 - . C6 . E6 - . C6 - . A5 . . . . | B5 - . D6 . G6 - . D6 - . . . . . . | E6 - . D6 . C6 - . G5 - . E5 . . . . | G5 - A5 - . C6 - . . . . . . . . .',
      },
    ],
  },
} satisfies Record<string, Track>;
export type TrackName = keyof typeof TRACKS;

/** One thing to play: at which step inside the bar, how long, how loud. */
export type Event = { step: number; gain: number } & ({ drum: DrumName } | { voice: Voice; midi: number } | { pad: number[]; bars: number });

type Ready = { chords: ReturnType<typeof chord>[]; layers: { layer: Layer; bars: string[][] }[] };
const cache = new Map<Track, Ready>();
const ready = (t: Track): Ready => {
  let r = cache.get(t);
  if (!r) {
    r = {
      chords: t.chords.split(' ').map(chord),
      layers: t.layers.map((layer) => ({
        layer,
        bars: ('hits' in layer ? layer.hits : 'notes' in layer ? layer.notes : 'tune' in layer ? layer.tune : '').split('|').map((b) => b.trim().split(/\s+/)),
      })),
    };
    cache.set(t, r);
  }
  return r;
};

/** Everything that sounds in one bar, for a mood between calm (0) and wild (1). */
export function bar(t: Track, n: number, mood = 0): Event[] {
  const { chords, layers } = ready(t);
  const at = n % chords.length;
  const c = chords[at];
  const pass = Math.floor(n / chords.length);
  const out: Event[] = [];
  for (const { layer, bars } of layers) {
    if (mood < (layer.from ?? 0) || mood > (layer.to ?? 1)) continue;
    // Some tunes rest every other time, so that one can listen for hours.
    if (layer.every && pass % layer.every !== 0) continue;
    if ('pad' in layer) {
      out.push({ step: 0, gain: layer.gain, pad: [48 + c.root, ...c.tones.slice(1, layer.pad).map((x) => 48 + c.root + x)].map((m) => (m > 64 ? m - 12 : m)), bars: 1 });
      continue;
    }
    bars[at % bars.length].forEach((s, step) => {
      if (s === '.' || s === '-') return;
      if ('drum' in layer) out.push({ step, gain: layer.gain * (s === 'o' ? 0.55 : 1), drum: layer.drum });
      else if ('tune' in layer) {
        out.push({ step, gain: layer.gain, voice: layer.voice, midi: midi(s) });
        if (layer.echo) out.push({ step: step + 3, gain: layer.gain * layer.echo, voice: layer.voice, midi: midi(s) });
      } else {
        const base = 12 * (layer.oct + 1);
        for (const k of s) {
          const low = base + (c.bass > 7 ? c.bass - 12 : c.bass);
          // r: root, u: root an octave up, f: fifth.
          const m =
            k === 'r'
              ? low
              : k === 'u'
                ? low + 12
                : k === 'f'
                  ? base + ((c.root > 7 ? c.root - 12 : c.root) + 7)
                  : base + c.root + c.tones[Number(k) % c.tones.length] + 12 * Math.floor(Number(k) / c.tones.length);
          out.push({ step, gain: layer.gain / Math.sqrt(s.length), voice: layer.voice, midi: m });
        }
      }
    });
  }
  return out;
}
