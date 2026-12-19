import type { LucideIcon } from 'lucide-react-native';
import { BookOpen, Brain, Grid3x3, Hand, HelpCircle, Lightbulb, Palette, Puzzle, Scale, Search, Sparkles, SplitSquareHorizontal, Telescope, UserRound, VenetianMask } from 'lucide-react-native';
import type { GameId } from '../model';

export const GAME_ICONS: Record<GameId, LucideIcon> = {
  'mind-reader': Brain,
  'who-knows': UserRound,
  'this-or-that': SplitSquareHorizontal,
  'would-you-rather': Scale,
  'truth-or-dare': VenetianMask,
  'memory-match': Grid3x3,
  'doodle-duel': Palette,
  'emoji-detective': Search,
  'story-together': BookOpen,
  'two-truths': HelpCircle,
  'couple-trivia': Lightbulb,
  'puzzle-partners': Puzzle,
  'future-predictions': Telescope,
  'love-bingo': Sparkles,
  'secret-mission': Hand,
};

/** The 3D sticker each game wears on its card. */
export const GAME_STICKER: Record<GameId, string> = {
  'mind-reader': '💭',
  'who-knows': '🧸',
  'this-or-that': '🍒',
  'would-you-rather': '🌈',
  'truth-or-dare': '🔥',
  'memory-match': '🍓',
  'doodle-duel': '🦋',
  'emoji-detective': '🧭',
  'story-together': '✉️',
  'two-truths': '🎭',
  'couple-trivia': '🏆',
  'puzzle-partners': '🔗',
  'future-predictions': '🌠',
  'love-bingo': '🎟️',
  'secret-mission': '🎁',
};
