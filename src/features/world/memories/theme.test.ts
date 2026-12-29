import { describe, expect, it } from 'vitest';
import { FOLDER_EMOJI } from '@/features/places/stickers';
import { themeOf, THEMES } from './theme';

describe('the place a memory gets', () => {
  it('makes a pizzeria of our pizza date, whatever its sticker', () => {
    expect(themeOf('📍', 'Our pizza date')).toBe('pizza');
    expect(themeOf('🏙️', 'Pizza à La Marsa')).toBe('pizza');
    expect(themeOf('📍', 'أول بيتزا')).toBe('pizza');
    expect(themeOf('🍝', 'Ce soir-là')).toBe('pizza');
  });
  it('listens to the sticker, then to the name', () => {
    expect(themeOf('🏖️', 'Été')).toBe('sea');
    expect(themeOf('☕', 'Hammamet')).toBe('cafe');
    expect(themeOf('📍', 'Hammamet')).toBe('sea');
    expect(themeOf('📍', 'Sidi Bou Saïd')).toBe('trip');
    expect(themeOf('📍', 'عين دراهم')).toBe('wild');
    expect(themeOf('📍', 'Nous deux')).toBe('rose');
    expect(themeOf('', '')).toBe('rose');
  });
  it('knows every sticker one can choose', () => {
    const seen = new Set(FOLDER_EMOJI.map((e) => themeOf(e, '')));
    expect([...seen].sort()).toEqual([...THEMES].sort());
  });
});
