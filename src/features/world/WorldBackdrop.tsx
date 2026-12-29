import { useEffect } from 'react';
import type { BackdropProps } from './front/backdrop';

/** The 3D world lives on the web: here the screen keeps its picture. */
export function WorldBackdrop({ onState }: BackdropProps) {
  useEffect(() => onState('off'), [onState]);
  return null;
}
