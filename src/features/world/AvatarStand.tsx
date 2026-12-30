import { useEffect } from 'react';
import type { StandProps } from './front/stand';

/** The 3D engine runs in the web app; elsewhere the flat avatar stays. */
export function AvatarStand({ onState }: StandProps) {
  useEffect(() => onState('off'), [onState]);
  return null;
}
