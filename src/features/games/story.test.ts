import { describe, expect, it } from 'vitest';
import type { GameMove } from './model';
import { memoryState } from './logic';
import { rememberQuestions, rememberScores, sentenceRounds, sentenceScores, shiftMonth, splitSentence, type StoryMaterial } from './story';

const story: StoryMaterial = {
  began: '2023-06-14',
  places: [
    { title: 'Sidi Bou Said', on: '2024-05-02', emoji: '🌊' },
    { title: 'Djerba', on: '2024-08-20', emoji: '🏝️' },
    { title: 'Paris', on: '2025-02-14', emoji: '🗼' },
    { title: 'Tozeur', on: '2025-11-01', emoji: '🏜️' },
  ],
  events: [{ title: 'First date', on: '2023-07-01', kind: 'first_date' }],
  dates: [{ title: 'Sunset picnic', on: '2025-06-10' }],
  songs: [
    { title: 'La Vie en rose', artist: 'Édith Piaf', place: 'Paris', ours: true },
    { title: 'Ya Lili', artist: 'Balti', place: 'Djerba', ours: false },
    { title: 'Perfect', artist: 'Ed Sheeran', place: null, ours: false },
  ],
};

const mv = (player: string, round: number, slot: string, payload: { choice: number }): GameMove<{ choice: number }> => ({
  id: `${player}${round}${slot}`,
  seq: round,
  session_id: 's',
  round,
  slot,
  player,
  sealed: false,
  payload,
  created_at: '',
});

describe('Remember when…', () => {
  it('builds the same questions from the same seed, each with one right answer', () => {
    const a = rememberQuestions(story, 42, 7);
    const b = rememberQuestions(story, 42, 7);
    expect(a).toEqual(b);
    expect(a).toHaveLength(7);
    for (const q of a) {
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.options.length);
      expect(q.options.length).toBeGreaterThanOrEqual(2);
      // no option appears twice
      expect(new Set(q.options.map((o) => `${o.t}:${o.v.toLowerCase()}`)).size).toBe(q.options.length);
    }
    expect(rememberQuestions(story, 43, 7)).not.toEqual(a);
  });

  it('asks the right month, with decoys that never come after our latest memory', () => {
    for (let seed = 1; seed < 40; seed++) {
      for (const q of rememberQuestions(story, seed, 7)) {
        if (q.kind === 'whenBegan') expect(q.options[q.answer]).toEqual({ t: 'month', v: '2023-06' });
        if (q.kind === 'whenEvent') expect(q.options[q.answer]).toEqual({ t: 'month', v: '2023-07' });
        if (q.kind === 'whenPlace' && q.params.title === 'Paris') expect(q.options[q.answer].v).toBe('2025-02');
        if (q.kind === 'ourSong') expect(q.options[q.answer].v).toBe('La Vie en rose');
        if (q.kind === 'songPlace' && q.params.title === 'Ya Lili') expect(q.options[q.answer].v).toBe('Djerba');
        if (q.kind === 'whereOn' && q.params.date === '2024-08-20') expect(q.options[q.answer].v).toBe('Djerba');
        for (const o of q.options) if (o.t === 'month') expect(o.v <= '2025-11').toBe(true);
      }
    }
  });

  it('works with only two memories and counts points per right answer', () => {
    const small: StoryMaterial = { began: '2024-01-01', places: [{ title: 'Home', on: '2024-03-01', emoji: null }], events: [{ title: 'Trip', on: '2024-09-09', kind: 'trip' }] };
    const qs = rememberQuestions(small, 9, 3);
    expect(qs).toHaveLength(3);
    const moves = [mv('me', 0, 'answer', { choice: qs[0].answer }), mv('you', 0, 'answer', { choice: (qs[0].answer + 1) % qs[0].options.length }), mv('you', 1, 'answer', { choice: qs[1].answer })];
    expect(rememberScores(moves, qs, 'me')).toEqual({ mine: 1, theirs: 1 });
  });

  it('shifts months across years', () => {
    expect(shiftMonth('2024-01', -1)).toBe('2023-12');
    expect(shiftMonth('2024-12', 1)).toBe('2025-01');
    expect(shiftMonth('2024-06', -24)).toBe('2022-06');
  });
});

describe('Finish my sentence', () => {
  const sentences: StoryMaterial = {
    sentences: [
      { by: 'lina', at: '2026-01-01', text: 'I still think about our first walk by the sea every single day.' },
      { by: 'lina', at: '2026-02-01', text: 'You make even the longest Mondays feel light and warm.' },
      { by: 'sam', at: '2026-03-01', text: 'When you laugh at my terrible jokes I fall for you again.' },
      { by: 'sam', at: '2026-04-01', text: 'Thank you for the tea you left on my desk this morning.' },
    ],
  };

  it('splits about halfway, keeping both parts', () => {
    expect(splitSentence('one two three four five')).toEqual({ start: 'one two three', end: 'four five' });
    expect(splitSentence('a b c d e f g h')).toEqual({ start: 'a b c d', end: 'e f g h' });
  });

  it('alternates who guesses, never asks you to finish your own sentence, and keeps the real ending', () => {
    const rounds = sentenceRounds(sentences, 5, ['lina', 'sam'], 4);
    expect(rounds).toEqual(sentenceRounds(sentences, 5, ['lina', 'sam'], 4));
    expect(rounds.map((r) => r.guesser)).toEqual(['lina', 'sam', 'lina', 'sam']);
    for (const r of rounds) {
      expect(r.guesser).not.toBe(r.author);
      expect(r.options).toHaveLength(3);
      const full = sentences.sentences!.find((s) => s.text.startsWith(r.start))!;
      expect(`${r.start} ${r.options[r.answer]}`).toBe(full.text);
      expect(full.by).toBe(r.author);
    }
    // each sentence is used once
    expect(new Set(rounds.map((r) => r.start)).size).toBe(4);
  });

  it('uses the other partner’s sentences when one of you has written none, and scores only the guesser', () => {
    const one: StoryMaterial = { sentences: sentences.sentences!.filter((s) => s.by === 'lina').concat({ by: 'lina', at: '2026-05-01', text: 'Every photo of us makes me smile like a fool.' }) };
    const rounds = sentenceRounds(one, 3, ['lina', 'sam'], 3);
    expect(rounds.every((r) => r.author === 'lina' && r.guesser === 'sam')).toBe(true);
    const moves = [mv('sam', 0, 'guess', { choice: rounds[0].answer }), mv('lina', 1, 'guess', { choice: rounds[1].answer }), mv('sam', 2, 'guess', { choice: (rounds[2].answer + 1) % 3 })];
    expect(sentenceScores(moves, rounds, 'sam')).toEqual({ mine: 1, theirs: 0 });
  });

  it('needs at least three sentences', () => {
    expect(sentenceRounds({ sentences: sentences.sentences!.slice(0, 2) }, 1, ['lina', 'sam'], 2)).toEqual([]);
  });
});

describe('Memory Match with our photos', () => {
  it('deals every photo twice', () => {
    const st = memoryState(11, [], ['a', 'b'], 6, 'photos');
    expect(st.faces).toHaveLength(12);
    for (let i = 0; i < 6; i++) expect(st.faces.filter((f) => f === i)).toHaveLength(2);
    expect(memoryState(11, [], ['a', 'b'], 6, 'photos').faces).toEqual(st.faces);
  });
});
