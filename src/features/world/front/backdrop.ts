import type { Ref } from 'react';
import type { NudgeKind } from '@/lib/types';
import type { Margins, View } from './view';

/** On its way, flying down, there, or not possible on this device (the picture stays). */
export type BackdropState = 'loading' | 'flying' | 'there' | 'off';
export type BackdropHand = {
  /** My figure sends this to theirs. */
  give(kind: NudgeKind): void;
  /** Ends the flight. */
  land(): void;
  /** Something has just fallen into the mailbox. */
  ring(): void;
};
export type BackdropProps = {
  view: View;
  /** Comes down from the clouds the first time. */
  fly: boolean;
  margins: Margins;
  /** Whether the picture is in sight. */
  awake: boolean;
  /** Whose picture, of which day: it is kept for the next time. None: not kept. */
  keep: string | null;
  onState: (s: BackdropState) => void;
  hand?: Ref<BackdropHand>;
};
