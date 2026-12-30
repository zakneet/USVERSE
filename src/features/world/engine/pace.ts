/** What is given up, step by step, when a device cannot keep up; the sharpness of each step is in `sharp.ts`. */
export type Step = { grass: number; smooth: number };
export const STEPS: readonly Step[] = [
  { grass: 1, smooth: 4 },
  { grass: 0.7, smooth: 2 },
  { grass: 0.4, smooth: 2 },
  { grass: 0.35, smooth: 2 },
  { grass: 0.28, smooth: 2 },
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

  /** `least`: how many pictures a second are enough before anything is given up. */
  constructor(
    public step = 0,
    private readonly least = 50,
  ) {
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
    this.slow = this.mean > 1 / this.least ? this.slow + dt : 0;
    this.quick = this.mean < 1 / 57 ? this.quick + dt : 0;
    if (this.slow > 0.9) {
      if (this.step === LAST) {
        // Now and then a little under fifty is no reason for a poorer world.
        this.spent = this.mean > 1 / 28;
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

  /** Starts judging afresh, after something else has filled the time. */
  hold() {
    this.slow = this.quick = 0;
    this.rest = 0.6;
    this.mean = 1 / 57;
  }

  private go(step: number) {
    this.step = step;
    this.slow = this.quick = 0;
    this.rest = 0.8;
    this.mean = 1 / 57;
  }
}
