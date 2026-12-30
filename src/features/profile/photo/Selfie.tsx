export type SelfieProps = { onShot: (photo: HTMLCanvasElement) => void; onClose: () => void; onBlocked: (why: 'denied' | 'absent') => void };

/** Only the web app has its own camera; elsewhere the phone's is used. */
export const canFilm = () => false;
export const Selfie = (_: SelfieProps) => null;
