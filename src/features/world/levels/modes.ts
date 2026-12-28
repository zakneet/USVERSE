import type { Session } from '../hud';
import type { Island, Mode } from './island';

/** Opens the game asked for. Each comes with its own code, loaded when first played. */
export async function startMode(island: Island, s: Session): Promise<Mode | null> {
  void island;
  void s;
  return null;
}
