import { describe, expect, it } from 'vitest';
import { searchLinks, serviceOf, sortSongs, type Song } from './model';

describe('our songs', () => {
  it('accepts links to known music services only, over https', () => {
    expect(serviceOf('https://open.spotify.com/track/7')).toBe('spotify');
    expect(serviceOf('https://music.apple.com/fr/album/x?i=1')).toBe('apple');
    expect(serviceOf('https://youtu.be/abc')).toBe('youtube');
    expect(serviceOf('https://www.anghami.com/song/1')).toBe('anghami');
    expect(serviceOf('http://open.spotify.com/track/7')).toBeNull();
    expect(serviceOf('https://open.spotify.com.evil.example/x')).toBeNull();
    expect(serviceOf('https://evil.example/open.spotify.com')).toBeNull();
    expect(serviceOf('javascript:alert(1)')).toBeNull();
    expect(serviceOf('')).toBeNull();
  });

  it('builds search pages for a song without a link', () => {
    const links = searchLinks('La Vie en rose', 'Édith Piaf');
    expect(links.map((l) => l.service)).toEqual(['spotify', 'apple', 'youtube']);
    expect(links[1].url).toBe('https://music.apple.com/search?term=La%20Vie%20en%20rose%20%C3%89dith%20Piaf');
  });

  it('puts our song first, then the newest', () => {
    const s = (id: string, created_at: string, is_ours = false) => ({ id, created_at, is_ours }) as Song;
    expect(sortSongs([s('a', '2026-01-01'), s('b', '2026-02-01'), s('c', '2025-01-01', true)]).map((x) => x.id)).toEqual(['c', 'b', 'a']);
  });
});
