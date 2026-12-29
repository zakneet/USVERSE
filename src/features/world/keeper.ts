import { World, type Setup } from './world';

type Kept = { sign: string; world: World; canvas: HTMLCanvasElement; touch: HTMLDivElement };
const FILL = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none';
/** How long the world stays ready after the last screen that showed it. */
const PATIENCE = 120_000;

let kept: Kept | null = null;
let host: HTMLElement | null = null;
let watch: ResizeObserver | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * There is one world for the whole app. Its picture moves from screen to
 * screen (the first page, the games, the island itself), so it is loaded once
 * and never twice in memory. Screens that do not show it let it sleep.
 */
export const keeper = {
  /** Shows the world in this box. `sign` says what it is built from: when that changes, it is built again. */
  take(box: HTMLElement, sign: string, setup: (canvas: HTMLCanvasElement, touch: HTMLElement) => Setup, hands: string | null): World {
    clearTimeout(timer);
    if (kept && kept.sign !== sign) keeper.end();
    if (!kept) {
      const canvas = document.createElement('canvas');
      canvas.style.cssText = FILL;
      canvas.setAttribute('aria-hidden', 'true');
      const touch = document.createElement('div');
      touch.style.cssText = FILL;
      touch.tabIndex = -1;
      kept = { sign, canvas, touch, world: new World(setup(canvas, touch)) };
      if (__DEV__) Object.assign(globalThis, { world: kept.world });
    }
    const { world, canvas, touch } = kept;
    host = box;
    box.append(canvas);
    // Fingers only reach the world where one walks in it.
    if (hands === null) touch.remove();
    else {
      touch.setAttribute('role', 'application');
      touch.setAttribute('aria-label', hands);
      box.append(touch);
    }
    const fit = () => canvas.clientWidth && world.engine.resize(canvas.clientWidth, canvas.clientHeight);
    fit();
    watch?.disconnect();
    watch = new ResizeObserver(fit);
    watch.observe(canvas);
    world.wake();
    return world;
  },
  /** This box no longer shows it. */
  drop(box: HTMLElement) {
    if (host !== box || !kept) return;
    host = null;
    watch?.disconnect();
    watch = null;
    kept.world.sleep();
    kept.canvas.remove();
    kept.touch.remove();
    timer = setTimeout(() => keeper.end(), PATIENCE);
  },
  /** Frees everything: another 3D screen needs the room, or someone else signs in. */
  end() {
    clearTimeout(timer);
    watch?.disconnect();
    watch = null;
    const k = kept;
    kept = null;
    host = null;
    if (!k) return;
    k.canvas.remove();
    k.touch.remove();
    k.world.dispose();
  },
};

document.addEventListener('visibilitychange', () => kept && host && kept.world.sound.rest(document.hidden));
