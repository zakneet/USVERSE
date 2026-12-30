import type { Who } from '../people/look';

/** What the picture of an avatar needs to know. */
export type StandProps = {
  who: Who;
  /** Counts the times to be glad: at each new number the person waves. */
  cheer: number;
  label: string;
  /** `off` where 3D cannot run: the page then keeps the flat avatar. */
  onState: (s: 'loading' | 'there' | 'off') => void;
};
