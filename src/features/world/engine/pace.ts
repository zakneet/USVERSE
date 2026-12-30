/** What is given up, step by step, when a device cannot keep up: sharpness and grass. */
export type Step = { scale: number; grass: number; smooth: number };
export const STEPS: readonly Step[] = [
  { scale: 1, grass: 1, smooth: 4 },
  { scale: 0.9, grass: 0.75, smooth: 4 },
  { scale: 0.81, grass: 0.55, smooth: 2 },
  { scale: 0.73, grass: 0.4, smooth: 2 },
  { scale: 0.66, grass: 0.28, smooth: 2 },
];
const LAST = STEPS.length - 1;
/** Seconds of ease before something is given back. */
const EASE = 14;

/**
 * Watches how long each picture takes and says when to lighten the world, or
 * when there is room again. It averages the time of a picture, not its inverse:
 * uneven pictures would otherwise look faster than they are.
 */
export class Pace {
  private mean = 1 / 60;
  private slow = 0;
  private quick = 0;
  /** Right after a change nothing is judged. */
  private rest = 1.2;
  private wait = EASE;
  private since = Infinity;
  /** Cannot do more: even the lightest picture is slow. */
  spent = false;

  constructor(public step = 0) {
    this.step = Math.max(0, Math.min(LAST, Math.round(step) || 0));
  }
  get now(): Step {
    return STEPS[this.step];
  }
  get fps() {
    return 1 / this.mean;
  }

  /** One picture later. Returns whether the step has changed. */
  tick(dt: number, calm = false): boolean {
    // A pause is not slowness.
    if (dt > 0.4) return false;
    // Thirty on purpose counts as sixty.
    const t = Math.min(calm ? dt / 2 : dt, 0.1);
    this.mean += (t - this.mean) * 0.06;
    this.since += dt;
    if (this.rest > 0) {
      this.rest -= dt;
      return false;
    }
    this.slow = this.mean > 1 / 50 ? this.slow + dt : 0;
    this.quick = this.mean < 1 / 57 ? this.quick + dt : 0;
    if (this.slow > 0.9) {
      if (this.step === LAST) {
        this.spent = true;
        return false;
      }
      // What was just given back was too much: wait longer before the next try.
      if (this.since < 20) this.wait = Math.min(240, this.wait * 3);
      this.go(Math.min(LAST, this.step + (this.mean > 1 / 33 ? 2 : 1)));
      this.since = Infinity;
      return true;
    }
    if (this.quick > this.wait && this.step > 0) {
      this.go(this.step - 1);
      this.since = 0;
      return true;
    }
    return false;
  }

  private go(step: number) {
    this.step = step;
    this.slow = this.quick = 0;
    this.rest = 0.8;
    this.mean = 1 / 57;
  }
}
