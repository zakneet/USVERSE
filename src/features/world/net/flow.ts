/** Anything one phone tells the other: `k` says what it is. Never stored. */
export type Packet = { k: string } & Record<string, unknown>;
export type Frame = { n: number; b: number; p: Packet };

const AGAIN = 1.2;
const KEEP = 20;

/**
 * Keeps important messages in order and none lost, whatever carries them (a
 * direct line or the couple's channel, or one after the other).
 */
export class Flow {
  private out: { n: number; p: Packet; at: number; first: number }[] = [];
  private next = 1;
  private want = 1;
  private early = new Map<number, Packet>();

  /** A new message, ready to travel. */
  push(p: Packet, now: number): Frame {
    const m = { n: this.next++, p, at: now, first: now };
    this.out.push(m);
    return { n: m.n, b: this.out[0].n, p };
  }
  /** What arrived, in order. The same message twice is only heard once. */
  take(f: Frame): Packet[] {
    // The sender gave up on older ones: do not wait for them.
    if (f.b > this.want) {
      this.want = f.b;
      for (const n of [...this.early.keys()]) if (n < this.want) this.early.delete(n);
    }
    if (f.n < this.want) return [];
    this.early.set(f.n, f.p);
    const ready: Packet[] = [];
    while (this.early.has(this.want)) {
      ready.push(this.early.get(this.want)!);
      this.early.delete(this.want++);
    }
    return ready;
  }
  /** The last message heard without a gap; the other side may forget up to there. */
  get heard() {
    return this.want - 1;
  }
  forget(upTo: number) {
    this.out = this.out.filter((m) => m.n > upTo);
  }
  /** Messages that nobody confirmed for a while. */
  due(now: number): Frame[] {
    this.out = this.out.filter((m) => now - m.first < KEEP);
    const late = this.out.filter((m) => now - m.at > AGAIN);
    for (const m of late) m.at = now;
    return late.map((m) => ({ n: m.n, b: this.out[0].n, p: m.p }));
  }
  /** The other side started afresh. */
  restart() {
    this.out = [];
    this.want = 1;
    this.early.clear();
  }
  get waiting() {
    return this.out.length;
  }
}

/** Both phones' clocks brought together: `offset` is what to add to mine to get the leader's. */
export class SharedClock {
  offset = 0;
  rtt = 0.12;
  private best: { rtt: number; offset: number; at: number }[] = [];
  /** A question sent at `sent`, answered with the leader's time, heard at `now` (my clock). */
  learn(sent: number, theirs: number, now: number) {
    const rtt = now - sent;
    if (!(rtt >= 0 && rtt < 3)) return;
    this.rtt += (rtt - this.rtt) * 0.3;
    this.best.push({ rtt, offset: theirs + rtt / 2 - now, at: now });
    this.best = this.best.filter((b) => now - b.at < 60).slice(-12);
    // The quickest answers tell the time best.
    const good = [...this.best].sort((a, b) => a.rtt - b.rtt).slice(0, 3);
    this.offset = good.reduce((s, b) => s + b.offset, 0) / good.length;
  }
  reset() {
    this.offset = 0;
    this.best = [];
  }
}
