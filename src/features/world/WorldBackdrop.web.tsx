import { useEffect, useImperativeHandle, useRef } from 'react';
import type { BackdropProps } from './front/backdrop';
import { keepPicture } from './front/still';
import { isWide } from './front/view';
import { useHud } from './ui/glass';
import { useWorld } from './useWorld';
import type { World } from './world';

/** Seconds without a touch after which the picture holds still, to spare the battery. */
const REST = 90;
const thrifty = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

/** Our living world behind a page of the app: looked at, not walked in. Whoever saves data keeps the picture. */
export function WorldBackdrop(props: BackdropProps) {
  return thrifty() ? <Off {...props} /> : <Live {...props} />;
}
function Off({ onState }: BackdropProps) {
  useEffect(() => onState('off'), [onState]);
  return null;
}

function Live(props: BackdropProps) {
  const box = useRef<HTMLDivElement>(null);
  const { world } = useWorld(box, null);
  const { onState } = props;
  useEffect(() => {
    if (!world) onState('loading');
  }, [world, onState]);
  return (
    <>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {world ? <Shown world={world} {...props} /> : null}
    </>
  );
}

function Shown({ world, view, fly, margins, awake, keep, onState, hand }: BackdropProps & { world: World }) {
  const loading = useHud(world, (h) => h.loading !== null);
  const failed = useHud(world, (h) => h.failed);
  const front = useHud(world, (h) => h.front);
  const state = failed ? 'off' : loading || !front ? 'loading' : front;
  useEffect(() => onState(state), [onState, state]);

  const shown = useRef(false);
  useEffect(() => {
    world.margins = margins;
  }, [world, margins]);
  const key = JSON.stringify(view);
  useEffect(() => {
    world.show(view, shown.current ? 'glide' : fly && view.at === 'home' ? 'fly' : 'cut');
    shown.current = true;
    // The view itself is a new object each time: only what it says counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, key]);

  useEffect(() => {
    if (!awake) {
      world.engine.paused = true;
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stir = () => {
      world.engine.paused = false;
      clearTimeout(timer);
      timer = setTimeout(() => (world.engine.paused = true), REST * 1000);
    };
    stir();
    window.addEventListener('pointerdown', stir, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', stir, true);
    };
  }, [world, awake, key]);

  // Once everything has settled, this is what the page looks like until the next start is ready.
  useEffect(() => {
    if (!keep || state !== 'there' || view.at !== 'home') return;
    const timer = setTimeout(() => {
      const { engine } = world;
      if (engine.paused) return;
      engine.frame(1e-4);
      void keepPicture(keep, isWide(engine.size.w, engine.size.h) ? 'wide' : 'tall', engine.canvas);
    }, 1800);
    return () => clearTimeout(timer);
  }, [world, keep, state, view.at]);

  useImperativeHandle(
    hand,
    () => ({
      give: (kind) => {
        world.sound.wake();
        world.island?.perch?.give(kind);
      },
      land: () => world.island?.perch?.land(),
      ring: () => world.island?.front?.ring(),
    }),
    [world],
  );
  return null;
}
