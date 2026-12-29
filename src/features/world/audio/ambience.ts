import { BROOK, CAMPFIRE, groundHeight, LOVE_TREE, POND, type Point } from '../island/map';
import type { LoopName, SoundName } from './synth';
import type { Playing, Sound } from './sound';

type Now = { /** Only a picture behind the app: not a sound. */ quiet: boolean; night: number; rain: boolean; snow: boolean; cold: boolean; ear: { x: number; y: number; z: number } };
const BIRDS: SoundName[] = ['bird1', 'bird2', 'bird3', 'bird4'];

/** What the island sounds like when nobody does anything. */
export class Ambience {
  private loops = new Map<string, Playing>();
  private bird = 2;
  private owl = 14;
  private clock = 0;

  constructor(
    private readonly sound: Sound,
    private readonly pond: boolean,
  ) {
    sound.prepare([], ['wind', 'fire', 'leaves', 'brook', 'falls', 'crickets']);
  }

  private keep(key: string, name: LoopName, gain: number, at?: Point & { y?: number }, reach?: number) {
    let l = this.loops.get(key);
    if (!l) {
      l = this.sound.loop(name, { gain: 0, reach });
      this.loops.set(key, l);
    }
    l.set({ gain, at: at && { x: at.x, y: at.y ?? groundHeight(at.x, at.z) + 0.4, z: at.z } });
  }

  private hushed = false;
  update(dt: number, n: Now) {
    if (n.quiet) {
      if (!this.hushed) for (const l of this.loops.values()) l.set({ gain: 0 });
      this.hushed = true;
      return;
    }
    this.hushed = false;
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock = 0.12;
      const { ear } = n;
      const edge = Math.min(1, Math.hypot(ear.x, ear.z) / 30);
      this.keep('wind', 'wind', (0.16 + 0.22 * edge + Math.max(0, ear.y - 6) * 0.02) * (n.rain ? 1.3 : 1));
      this.keep('fire', 'fire', 0.85, CAMPFIRE, 4);
      this.keep('leaves', 'leaves', n.cold ? 0.12 : 0.3, { ...LOVE_TREE, y: 6 }, 6);
      if (this.pond) {
        // The nearest point of the brook.
        const b = BROOK.reduce((a, c) => (Math.hypot(c.x - ear.x, c.z - ear.z) < Math.hypot(a.x - ear.x, a.z - ear.z) ? c : a), POND as Point);
        this.keep('brook', 'brook', 0.42, b, 3.4);
        this.keep('falls', 'falls', 0.4, { ...BROOK[BROOK.length - 1], y: -3 }, 7);
      }
      this.keep('crickets', 'crickets', n.cold || n.rain ? 0 : Math.max(0, n.night - 0.4) * 0.22);
      if (n.rain || this.loops.has('rain')) this.keep('rain', 'rain', n.rain ? 0.5 : 0);
    }
    const around = (r: number, y: number) => {
      const a = Math.random() * Math.PI * 2;
      const d = r * (0.6 + Math.random() * 0.8);
      return { x: n.ear.x + Math.sin(a) * d, y: n.ear.y + y, z: n.ear.z + Math.cos(a) * d };
    };
    this.bird -= dt;
    if (this.bird < 0) {
      this.bird = (n.cold ? 9 : 2.5) + Math.random() * (n.cold ? 16 : 7);
      if (n.night < 0.6 && !n.rain) {
        const name = BIRDS[Math.floor(Math.random() * BIRDS.length)];
        const at = around(14, 5);
        const rate = 0.85 + Math.random() * 0.3;
        this.sound.play(name, { at, gain: 0.3, rate, reach: 14 });
        if (Math.random() < 0.45) this.sound.play(name, { at, gain: 0.24, rate, reach: 14, delay: 0.7 + Math.random() * 0.6 });
      }
    }
    this.owl -= dt;
    if (this.owl < 0) {
      this.owl = 22 + Math.random() * 30;
      if (n.night > 0.8 && !n.rain) this.sound.play('owl', { at: around(20, 6), gain: 0.32, reach: 18 });
    }
  }

  dispose() {
    for (const l of this.loops.values()) l.stop(0.6);
    this.loops.clear();
  }
}
