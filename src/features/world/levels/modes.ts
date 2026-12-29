import { ChkobbaMode } from '../chkobba/level';
import { DrawMode } from '../draw/level';
import { DuelMode } from '../duel/level';
import { openEscape } from '../escape/level';
import type { Session } from '../hud';
import { HuntMode } from '../hunt/level';
import { openKitchen } from '../kitchen/level';
import { RaceMode } from '../race/level';
import { StarsMode } from '../stars/level';
import type { Island, Mode } from './island';

/**
 * Opens the game asked for. Their code comes with the world: loading it apart would share three.js
 * between two downloads, and Metro moves what is shared into the code every page starts with.
 */
export async function startMode(island: Island, s: Session): Promise<Mode | null> {
  const { world } = island;
  switch (s.game) {
    case 'kitchen':
      await openKitchen(world, s);
      return null;
    case 'escape':
      await openEscape(world, s);
      return null;
    case 'race': {
      const mode = await RaceMode.load(island, s);
      world.match.ready(3.6);
      return mode;
    }
    case 'duel': {
      const mode = new DuelMode(island, s);
      await world.engine.warm(island);
      world.match.ready(3.6);
      return mode;
    }
    case 'chkobba': {
      const mode = new ChkobbaMode(island, s);
      await world.engine.warm(island);
      world.match.ready(3.6);
      return mode;
    }
    case 'draw': {
      const mode = new DrawMode(island, s);
      await world.engine.warm(island);
      world.match.ready(3.6);
      return mode;
    }
    case 'stars': {
      const mode = new StarsMode(island, s);
      await world.engine.warm(island);
      world.match.ready(3.6);
      return mode;
    }
    case 'hunt': {
      const mode = await HuntMode.load(island, s);
      world.match.ready(3.6);
      return mode;
    }
    default:
      return null;
  }
}
