import type { Href } from 'expo-router';
import type { TFunction } from 'i18next';
import { accents } from '@/design/tokens';
import { CATEGORY_TINT } from '@/features/future/ui';
import { missionFor } from '@/features/parallel/model';
import { isolate } from '@/i18n/format';
import type { Moment } from './model';

export type Tint = (typeof accents)[keyof typeof accents];
export type Described = { emoji: string; title: string; detail: string | null; href: Href | null; tint: Tint };

/** What a moment says, where it leads, and its colour. */
export function describe(m: Moment, c: { t: TFunction; name: string; mine: boolean; coupleId: string; listFormat: (items: string[]) => string }): Described {
  const { t, name, mine } = c;
  const d = (emoji: string, title: string, tint: Tint, detail: string | null = null, href: Href | null = null): Described => ({ emoji, title, detail, href, tint });
  switch (m.kind) {
    case 'began':
      return d('💫', t('story.moment.began'), accents.rose);
    case 'joined':
      return d('🔗', t('story.moment.joined'), accents.lavender);
    case 'event':
      return d('📅', isolate(m.title), accents.peach);
    case 'place':
      return d(m.emoji || '📍', isolate(m.title), accents.sky, m.detail ? isolate(m.detail) : null, { pathname: '/folder/[id]', params: { id: m.id } });
    case 'letter':
      return d('💌', mine ? t('story.moment.letterMine') : t('story.moment.letter', { name }), accents.rose, m.title ? isolate(m.title) : null, { pathname: '/letters/[id]', params: { id: m.id } });
    case 'capsuleSealed':
      return d('⏳', mine ? t('story.moment.capsuleSealedMine') : t('story.moment.capsuleSealed', { name }), accents.lavender, null, {
        pathname: '/letters/[id]',
        params: { id: m.id.replace(/-sealed$/, '') },
      });
    case 'surpriseOpened':
      return d('🎁', mine ? t('story.moment.surpriseMine') : t('story.moment.surprise', { name }), accents.peach, m.title ? isolate(m.title) : null, {
        pathname: '/letters/[id]',
        params: { id: m.id },
      });
    case 'song':
      return d('🎶', t('story.moment.song'), accents.sky, m.detail ? `${isolate(m.title)} · ${isolate(m.detail)}` : isolate(m.title), { pathname: '/songs' });
    case 'capsuleOpened':
      return d('🎁', t('story.moment.capsuleOpened'), accents.lavender, m.title ? isolate(m.title) : null, { pathname: '/letters/[id]', params: { id: m.id } });
    case 'parallel':
      return d('🌗', t('story.moment.parallel'), accents.mint, t(`parallel.m.${missionFor(c.coupleId, m.day)}`), { pathname: '/parallel', params: { day: m.day } });
    case 'date':
      return d('🥂', t('story.moment.date'), accents.peach, isolate(m.title), '/dates');
    case 'dream':
      return d('🌠', t('story.moment.dream'), CATEGORY_TINT.celebration, isolate(m.title), { pathname: '/future/[id]', params: { id: m.id } });
    case 'house':
      return d('🏡', t('story.moment.house'), accents.honey, isolate(m.title), { pathname: '/house/[id]', params: { id: m.id } });
    case 'games':
      return d('🎲', t('story.moment.games', { count: m.games.length }), accents.berry, c.listFormat(m.games.map((g) => t(`games.g.${g}.name`))), '/play');
  }
}
