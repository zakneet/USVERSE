import type { Session } from '../hud';
import type { Island, Mode } from './island';

/** Opens the game asked for. Each comes with its own code, loaded when first played. */
export async function startMode(island: Island, s: Session): Promise<Mode | null> {
  const { world } = island;
  switch (s.game) {
    case 'kitchen':
      await (await import('../kitchen/level')).openKitchen(world, s);
      return null;
    case 'escape':
      await (await import('../escape/level')).openEscape(world, s);
      return null;
    case 'race': {
      const mode = await (await import('../race/level')).RaceMode.load(island, s);
      world.match.ready(3.6);
      return mode;
    }
    case 'duel': {
      const mode = new (await import('../duel/level')).DuelMode(island, s);
      await world.engine.warm(island);
      world.match.ready(3.6);
      return mode;
    }
    case 'draw': {
      const mode = new (await import('../draw/level')).DrawMode(island, s);
      await world.engine.warm(island);
      world.match.ready(3.6);
      return mode;
    }
    case 'stars': {
      const mode = new (await import('../stars/level')).StarsMode(island, s);
      await world.engine.warm(island);
      world.match.ready(3.6);
      return mode;
    }
    case 'hunt': {
      const mode = await (await import('../hunt/level')).HuntMode.load(island, s);
      world.match.ready(3.6);
      return mode;
    }
    default:
      return null;
  }
}
