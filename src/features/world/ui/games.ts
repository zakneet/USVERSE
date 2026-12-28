import type { Game } from '../hud';

/** What can be played, in the order shown. `opts` travel with the invitation. */
export const PLAYABLE: { game: Game; emoji: string; solo: boolean; opts?: () => Record<string, unknown> }[] = [];
