import type { Hand } from '@/lib/pad';

export type Key = 'jump' | 'use' | 'work' | 'throw' | 'back';
const KEYS: Record<string, Key> = { Space: 'jump', KeyE: 'use', Enter: 'use', KeyF: 'work', KeyQ: 'throw', KeyR: 'throw', Escape: 'back' };
const DIRS: Record<string, [number, number]> = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const PAD: Key[] = ['jump', 'back', 'use', 'work'];

/**
 * Fingers, mouse, keyboard and game controllers, brought to the same few
 * wishes: where to go, where to look, and which buttons are down.
 */
export class Input {
  /** Drag since the last picture, in pixels. */
  drag = { x: 0, y: 0 };
  zoom = 0;
  /** A short touch, as a place on the screen from -1 to 1. */
  tap: { x: number; y: number } | null = null;
  /** The thumb stick: how far it is pushed, where its middle is, and its radius in pixels. */
  stick = { on: false, x: 0, y: 0, cx: 0, cy: 0, r: 60 };
  /** The thumb that steers. */
  hand: Hand = 'right';
  /** What the phone's rounded corners and bars take away. */
  safe = { left: 0, right: 0, bottom: 0 };
  /** Off where a game wants taps only. */
  steers = true;
  /** Any sign of life: sounds may start. */
  onTouch: (() => void) | null = null;
  /** The last way of playing used, to show the right hints. */
  by: 'touch' | 'keys' | 'pad' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  private keys = new Set<string>();
  private down = new Set<Key>();
  private hits = new Set<Key>();
  private pad = new Set<Key>();
  private look = { x: 0, y: 0 };
  private touches = new Map<number, { x: number; y: number; x0: number; y0: number; t: number; stick: boolean; moved: boolean }>();

  constructor(private readonly el: HTMLElement) {
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', this.press);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.lift);
    el.addEventListener('pointercancel', this.lift);
    el.addEventListener('wheel', this.wheel, { passive: false });
    el.addEventListener('contextmenu', this.stop);
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.clear);
  }

  /** Where the stick rests: under the thumb that steers. */
  home() {
    const { width: w, height: h } = this.size();
    const r = (this.stick.r = Math.round(Math.max(54, Math.min(76, Math.min(w, h) * 0.16))));
    const { left, right, bottom } = this.safe;
    const x = this.hand === 'right' ? w - right - r - 24 : left + r + 24;
    return { x, y: h - bottom - r - (h > w ? 34 : 22) };
  }
  private size() {
    return { width: this.el.clientWidth, height: this.el.clientHeight };
  }

  /** Where to go: x to the right, y ahead, at most 1 long. */
  get way() {
    let { x, y } = this.stick;
    for (const k of this.keys) {
      const d = DIRS[k];
      if (d) {
        x += d[0];
        y += d[1];
      }
    }
    x += this.look.x;
    y += this.look.y;
    const l = Math.hypot(x, y);
    return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }
  get slow() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }
  /** Buttons on the screen use the same names as keys. */
  hold(k: Key, on: boolean) {
    if (on) {
      if (!this.down.has(k)) this.hits.add(k);
      this.down.add(k);
      this.onTouch?.();
    } else this.down.delete(k);
  }
  held(k: Key) {
    return this.down.has(k) || this.pad.has(k);
  }
  /** Whether a button was pressed since the last picture. */
  hit(k: Key) {
    return this.hits.has(k);
  }

  /** Before each picture: controllers must be asked. */
  read() {
    const pads = navigator.getGamepads?.() ?? [];
    let any = false;
    for (const p of pads) {
      if (!p?.connected) continue;
      any = true;
      const dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : v);
      this.look = { x: dead(p.axes[0] ?? 0), y: -dead(p.axes[1] ?? 0) };
      const [rx, ry] = [dead(p.axes[2] ?? 0), dead(p.axes[3] ?? 0)];
      this.drag.x -= rx * 11;
      this.drag.y -= ry * 7;
      if (rx || ry || this.look.x || this.look.y) this.by = 'pad';
      PAD.forEach((k, i) => {
        const on = !!p.buttons[i]?.pressed;
        if (on && !this.pad.has(k)) {
          this.hits.add(k);
          this.by = 'pad';
        }
        if (on) this.pad.add(k);
        else this.pad.delete(k);
      });
      if (p.buttons[7]?.pressed) this.pad.add('jump');
      break;
    }
    if (!any) this.look = { x: 0, y: 0 };
  }
  /** After each picture. */
  done() {
    this.drag.x = this.drag.y = this.zoom = 0;
    this.tap = null;
    this.hits.clear();
  }
  clear = () => {
    this.keys.clear();
    this.down.clear();
    this.touches.clear();
    this.stick.on = false;
    this.stick.x = this.stick.y = 0;
  };

  private stop = (e: Event) => e.preventDefault();
  private press = (e: PointerEvent) => {
    this.onTouch?.();
    // Typing in a field ends when the world is touched.
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
    const r = this.el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const touch = e.pointerType !== 'mouse';
    this.by = touch ? 'touch' : 'keys';
    const near = this.hand === 'right' ? x > r.width * 0.5 : x < r.width * 0.5;
    const stick = touch && this.steers && !this.stick.on && near && y > r.height * (r.height > r.width ? 0.42 : 0.3);
    this.touches.set(e.pointerId, { x, y, x0: x, y0: y, t: performance.now(), stick, moved: false });
    if (stick) {
      const s = this.stick;
      const rest = this.home();
      // On the stick itself it tips at once; anywhere else it comes to the thumb.
      const on = Math.hypot(x - rest.x, y - rest.y) < s.r * 0.95;
      Object.assign(s, { on: true, cx: on ? rest.x : x, cy: on ? rest.y : y });
      this.tip(x, y);
    }
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      // The finger is already gone.
    }
  };
  private move = (e: PointerEvent) => {
    const p = this.touches.get(e.pointerId);
    if (!p) return;
    const r = this.el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (Math.hypot(x - p.x0, y - p.y0) > 9) p.moved = true;
    if (p.stick) {
      this.tip(x, y);
    } else if (this.touches.size > 1 && [...this.touches.values()].filter((t) => !t.stick).length > 1) {
      // Two fingers: closer or farther.
      const [a, b] = [...this.touches.values()].filter((t) => !t.stick);
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      p.x = x;
      p.y = y;
      this.zoom += (before - Math.hypot(a.x - b.x, a.y - b.y)) * 0.012;
      return;
    } else if (p.moved) {
      this.drag.x += x - p.x;
      this.drag.y += y - p.y;
    }
    p.x = x;
    p.y = y;
  };
  /** Tips the stick towards the thumb; the base follows a thumb that wanders off. */
  private tip(x: number, y: number) {
    const s = this.stick;
    let dx = x - s.cx;
    let dy = y - s.cy;
    const l = Math.hypot(dx, dy);
    if (l > s.r) {
      s.cx += (dx / l) * (l - s.r);
      s.cy += (dy / l) * (l - s.r);
      dx = x - s.cx;
      dy = y - s.cy;
    }
    const n = Math.max(1e-3, Math.hypot(dx, dy));
    // Fine near the middle, full at four fifths of the way.
    const k = Math.max(0, Math.min(1, (n / s.r - 0.1) / 0.7)) ** 1.25;
    s.x = (dx / n) * k;
    s.y = (-dy / n) * k;
  }
  private lift = (e: PointerEvent) => {
    const p = this.touches.get(e.pointerId);
    if (!p) return;
    this.touches.delete(e.pointerId);
    if (p.stick) {
      this.stick.on = false;
      this.stick.x = this.stick.y = 0;
    }
    if (!p.moved && performance.now() - p.t < 420 && e.type === 'pointerup') {
      const r = this.el.getBoundingClientRect();
      this.tap = { x: (p.x / r.width) * 2 - 1, y: 1 - (p.y / r.height) * 2 };
    }
  };
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoom += e.deltaY * 0.004;
  };
  private typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && (e.target.isContentEditable || /^(input|textarea|select)$/i.test(e.target.tagName));
  private keyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || this.typing(e)) return;
    // A focused button keeps its own Space and Enter.
    const button = e.target instanceof HTMLElement && e.target !== document.body && e.target !== this.el && e.target.closest('button,a,[role=button],[role=switch],[tabindex]');
    const k = KEYS[e.code];
    if (button && (e.code === 'Space' || e.code === 'Enter')) return;
    if (!k && !DIRS[e.code] && !e.code.startsWith('Shift')) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    this.onTouch?.();
    this.by = 'keys';
    this.keys.add(e.code);
    if (k && !e.repeat) {
      this.hits.add(k);
      this.down.add(k);
    }
  };
  private keyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    const k = KEYS[e.code];
    if (k) this.down.delete(k);
  };

  dispose() {
    const { el } = this;
    el.removeEventListener('pointerdown', this.press);
    el.removeEventListener('pointermove', this.move);
    el.removeEventListener('pointerup', this.lift);
    el.removeEventListener('pointercancel', this.lift);
    el.removeEventListener('wheel', this.wheel);
    el.removeEventListener('contextmenu', this.stop);
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('blur', this.clear);
  }
}
