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
