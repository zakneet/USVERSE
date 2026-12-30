import { bar, hertz, type Track, type TrackName, TRACKS } from './score';
import { fileUrl } from '../engine/files';
import { grab } from '../engine/store';
import { type Bank, openBank } from './bank';
import { note, type Voice } from './notes';
import type { LoopName, SoundName } from './synth';

export type Spot3 = { x: number; y: number; z: number };
export type Playing = { set(v: { gain?: number; rate?: number; at?: Spot3 }): void; stop(fade?: number): void };
type Opts = { gain?: number; rate?: number; at?: Spot3; delay?: number; reach?: number };

const RATE = 24000;
/** How many takes of a sound there are is read from the file. */
const MANY = 4;

const audioContext = () => {
  const W = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return W.AudioContext ?? W.webkitAudioContext;
};

/**
 * Sound for the 3D world: effects placed in space, sounds that go on, and
 * music that follows the game. The instruments are worked out on the device, a
 * little at a time, so that nothing stutters.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private fx!: GainNode;
  private tune!: GainNode;
  private room!: GainNode;
  private roomOut!: GainNode;
  private ready = new Map<string, AudioBuffer>();
  private queue: string[] = [];
  private loops = new Set<{ stop(fade?: number): void }>();
  private ear: Spot3 = { x: 0, y: 0, z: 0 };
  private right: Spot3 = { x: 1, y: 0, z: 0 };
  private volume = 1;
  private song = 1;
  // Music.
  private track: Track | null = null;
  private trackName: TrackName | null = null;
  private barAt = 0;
  private barNo = 0;
  private startAt = 0;
  private mood = 0;
  private pads: { stop(at: number): void }[] = [];
  private seed = 1;

  private rnd = () => {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  };

  /** Browsers only allow sound after a touch: call this from one. */
  wake() {
    const Ctx = audioContext();
    if (!Ctx) return;
    if (!this.ctx) {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      // Our sounds mix with music the person already plays, and obey the silent switch.
      if (nav.audioSession) nav.audioSession.type = 'ambient';
      const c = new Ctx({ latencyHint: 'interactive' });
      this.ctx = c;
      const limit = c.createDynamicsCompressor();
      limit.threshold.value = -10;
      limit.knee.value = 8;
      limit.ratio.value = 6;
      limit.attack.value = 0.003;
      limit.release.value = 0.18;
      this.master = c.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(limit).connect(c.destination);
      this.fx = c.createGain();
      this.fx.gain.value = 0.85;
      this.fx.connect(this.master);
      this.tune = c.createGain();
      this.tune.gain.value = 0;
      this.tune.connect(this.master);
      const echo = c.createConvolver();
      echo.buffer = this.hall(c, 1.9);
      this.room = c.createGain();
      this.roomOut = c.createGain();
      this.roomOut.gain.value = 0.16;
      this.room.connect(echo).connect(this.roomOut).connect(this.master);
      if (this.track) this.begin();
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  /** The echo of a soft, open place. */
  private hall(c: AudioContext, seconds: number) {
    // An echo must have the same rate as the device's output.
    const n = Math.floor(c.sampleRate * seconds);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const k = (0.65 - 0.5 * t) * (RATE / c.sampleRate);
        lp += (this.rnd() * 2 - 1 - lp) * k;
        d[i] = lp * (1 - t) ** 3.2 * Math.min(1, i / (c.sampleRate * 0.01));
      }
    }
    return b;
  }

  /** `space` from 0 (a small room) to 1 (a cathedral). */
  space(v: number) {
    if (this.ctx) this.roomOut.gain.setTargetAtTime(v, this.ctx.currentTime, 0.4);
  }

  set level(v: number) {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  set music(v: number) {
    this.song = v;
    if (this.ctx) this.tune.gain.setTargetAtTime(this.track ? v * 0.62 : 0, this.ctx.currentTime, 0.4);
  }

  // ─────────── making the sounds
  /** Fetches the packed effects; the game goes on without them until then. */
  async load() {
    try {
      const r = await grab(fileUrl('sound', 'effects'));
      if (r.ok) this.bank = openBank(await r.arrayBuffer());
    } catch {
      // Offline or blocked: a silent game is still a game.
    }
  }
  private bank: Bank | null = null;
  private missing = new Set<string>();
  private make(key: string): AudioBuffer | null {
    if (this.missing.has(key) || typeof AudioBuffer === 'undefined') return null;
    const got = this.ready.get(key);
    if (got) return got;
    const [kind, name, pitch] = key.split(':');
    const data = kind === 'note' ? note(RATE, this.rnd, name as Voice, hertz(Number(pitch))) : this.bank?.get(key);
    if (!data) {
      if (this.bank) this.missing.add(key);
      return null;
    }
    // Needs no running sound: much is ready before the first touch.
    const b = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate: RATE });
    b.copyToChannel(data, 0);
    this.ready.set(key, b);
    return b;
  }

  /** Sounds a place will need: unpacked one by one between two pictures. */
  prepare(names: readonly SoundName[], loops: readonly LoopName[] = []) {
    for (const n of names) this.queue.push(`fx:${n}:0`);
    for (const n of loops) this.queue.push(`loop:${n}`);
  }

  /** Every frame: where the listener is, and the notes that come next. */
  update(ear: Spot3, right: Spot3) {
    this.ear = ear;
    this.right = right;
    const t0 = performance.now();
    while (this.bank && this.queue.length && performance.now() - t0 < 2) this.make(this.queue.shift()!);
    if (this.ctx?.state === 'running') this.compose();
  }

  /** The instruments of the bars to come go to the front of the queue. */
  private ahead(from: number) {
    const t = this.track;
    if (!t || this.song <= 0) return;
    const soon = new Set<string>();
    for (let n = from; n < from + 3; n++)
      for (const e of bar(t, n, this.mood)) {
        if ('pad' in e) continue;
        const key = 'drum' in e ? `kit:${e.drum}` : `note:${e.voice}:${e.midi}`;
        if (!this.ready.has(key) && !this.missing.has(key)) soon.add(key);
      }
    if (soon.size) this.queue = [...soon, ...this.queue.filter((k) => !soon.has(k))];
  }

  // ─────────── effects
  /** Loudness and side of a sound somewhere in the world. */
  private place(at: Spot3 | undefined, reach: number) {
    if (!at) return { near: 1, pan: 0 };
    const [dx, dy, dz] = [at.x - this.ear.x, at.y - this.ear.y, at.z - this.ear.z];
    const d = Math.hypot(dx, dy, dz);
    const near = 1 / (1 + (Math.max(0, d - 2) / reach) ** 2);
    return { near: near < 0.012 ? 0 : near, pan: d > 0.3 ? Math.max(-0.85, Math.min(0.85, ((dx * this.right.x + dy * this.right.y + dz * this.right.z) / d) * Math.min(1, d / 4))) : 0 };
  }
  private chain(gain: number, pan: number, wet: number) {
    const c = this.ctx!;
    const g = c.createGain();
    g.gain.value = gain;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    if (p) {
      p.pan.value = pan;
      g.connect(p).connect(this.fx);
    } else g.connect(this.fx);
    if (wet > 0.01) {
      const w = c.createGain();
      w.gain.value = wet;
      g.connect(w).connect(this.room);
    }
    return { g, p };
  }

  play(name: SoundName, { gain = 1, rate = 1, at, delay = 0, reach = 7 }: Opts = {}) {
    const c = this.ctx;
    if (!c || c.state !== 'running' || this.volume <= 0) return;
    const { near, pan } = this.place(at, reach);
    if (near * gain <= 0) return;
    const b = this.make(`fx:${name}:${Math.floor(this.rnd() * MANY)}`) ?? this.make(`fx:${name}:0`);
    if (!b) return;
    const s = c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate * (0.97 + this.rnd() * 0.06);
    s.connect(this.chain(gain * near, pan, 0.5 + (1 - near) * 0.5).g);
    s.start(c.currentTime + delay);
  }

  /** Something that keeps sounding; silent until the first touch, like everything else. */
  loop(name: LoopName, { gain = 1, rate = 1, at, reach = 7 }: Opts = {}): Playing {
    let now = { gain, rate, at };
    let live: { s: AudioBufferSourceNode; g: GainNode; p: StereoPannerNode | null } | null = null;
    let over = false;
    const apply = (soon = 0.08) => {
      const c = this.ctx;
      if (!c || over) return;
      if (!live) {
        if (now.gain <= 0 || c.state !== 'running') return;
        const b = this.ready.get(`loop:${name}`);
        if (!b) {
          if (!this.queue.includes(`loop:${name}`)) this.queue.unshift(`loop:${name}`);
          return;
        }
        const s = c.createBufferSource();
        s.buffer = b;
        s.loop = true;
        const ch = this.chain(0, 0, 0.12);
        s.connect(ch.g);
        s.start(0, this.rnd() * b.duration);
        live = { s, ...ch };
      }
      const { near, pan } = this.place(now.at, reach);
      live.g.gain.setTargetAtTime(now.gain * near, c.currentTime, soon);
      live.p?.pan.setTargetAtTime(pan, c.currentTime, soon);
      live.s.playbackRate.setTargetAtTime(now.rate, c.currentTime, soon);
    };
    const me = {
      set: (v: { gain?: number; rate?: number; at?: Spot3 }) => {
        now = { ...now, ...v };
        apply();
      },
      stop: (fade = 0.25) => {
        over = true;
        this.loops.delete(me);
        const c = this.ctx;
        if (!live || !c) return;
        live.g.gain.setTargetAtTime(0, c.currentTime, fade / 3);
        live.s.stop(c.currentTime + fade + 0.05);
        live = null;
      },
    };
    this.loops.add(me);
    apply();
    return me;
  }

  // ─────────── music
  /** Changes the music; the same one goes on as it was. */
  score(name: TrackName | null) {
    if (name === this.trackName) return;
    this.trackName = name;
    this.track = name ? TRACKS[name] : null;
    this.mood = 0;
    this.ahead(0);
    if (this.ctx) this.begin();
  }
  /** From calm (0) to wild (1): more instruments, and faster where the track says so. */
  drive(mood: number) {
    this.mood = Math.max(0, Math.min(1, mood));
  }
  private begin() {
    const c = this.ctx!;
    const now = c.currentTime;
    for (const p of this.pads.splice(0)) p.stop(now + 0.5);
    this.tune.gain.cancelScheduledValues(now);
    this.tune.gain.setTargetAtTime(0, now, 0.12);
    if (!this.track) return;
    this.startAt = this.barAt = now + 0.45;
    this.barNo = 0;
    this.tune.gain.setTargetAtTime(this.song * 0.62, now + 0.4, 0.5);
  }
  private get beat() {
    const t = this.track!;
    return 60 / (t.bpm + (t.faster ?? 0) * this.mood);
  }
  /** Seconds since the music began and how long one beat lasts, for dancing in time. */
  rhythm() {
    if (!this.track || !this.ctx) return null;
    return { t: this.ctx.currentTime - this.startAt, beat: this.beat };
  }
  private compose() {
    const c = this.ctx!;
    const t = this.track;
    if (!t || this.song <= 0) {
      this.barAt = Math.max(this.barAt, c.currentTime + 0.1);
      return;
    }
    // After a pause, go on from now instead of playing everything missed.
    if (this.barAt < c.currentTime - 0.3) this.barAt = c.currentTime + 0.05;
    if (this.barAt - c.currentTime > 0.35) return;
    const step = this.beat / t.perBeat;
    const wet = t.room;
    for (const e of bar(t, this.barNo, this.mood)) {
      const at = Math.max(c.currentTime, this.barAt + e.step * step + (this.rnd() - 0.5) * 0.006);
      if ('pad' in e) this.pad(e.pad, at, step * t.steps, e.gain);
      else this.hit('drum' in e ? `kit:${e.drum}` : `note:${e.voice}:${e.midi}`, at, e.gain * (0.9 + this.rnd() * 0.2), 'drum' in e ? wet * 0.3 : wet);
    }
    this.barAt += step * t.steps;
    this.barNo++;
    this.ahead(this.barNo);
  }
  private hit(key: string, at: number, gain: number, wet: number) {
    const c = this.ctx!;
    const b = this.make(key);
    if (!b) return;
    const s = c.createBufferSource();
    s.buffer = b;
    const g = c.createGain();
    g.gain.value = gain;
    s.connect(g).connect(this.tune);
    if (wet > 0) {
      const w = c.createGain();
      w.gain.value = wet * this.song;
      g.connect(w).connect(this.room);
    }
    s.start(at);
  }
  /** A soft held chord, like a small group of strings. */
  private pad(notes: number[], at: number, long: number, gain: number) {
    const c = this.ctx!;
    const g = c.createGain();
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 620;
    f.frequency.setTargetAtTime(1150, at, long * 0.4);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain * 0.16, at + long * 0.45);
    g.gain.linearRampToValueAtTime(0, at + long * 1.22);
    f.connect(g).connect(this.tune);
    const os = notes.flatMap((m, i) =>
      [-5, 6].map((cents) => {
        const o = c.createOscillator();
        o.type = i === 0 ? 'triangle' : 'sawtooth';
        o.frequency.value = hertz(m);
        o.detune.value = cents + (this.rnd() - 0.5) * 3;
        o.connect(f);
        o.start(at);
        o.stop(at + long * 1.25);
        return o;
      }),
    );
    const p = {
      stop: (t: number) => {
        g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(0, t, 0.1);
        for (const o of os) o.stop(t + 0.5);
      },
    };
    this.pads = [...this.pads.slice(-2), p];
  }

  /** When the world is not on screen. */
  rest(quiet: boolean) {
    if (!this.ctx) return;
    if (quiet) void this.ctx.suspend().catch(() => undefined);
    else void this.ctx.resume().catch(() => undefined);
  }
  silence() {
    for (const l of [...this.loops]) l.stop(0.3);
  }
  dispose() {
    this.silence();
    this.track = null;
    const c = this.ctx;
    this.ctx = null;
    this.ready.clear();
    this.queue = [];
    if (c) void c.close().catch(() => undefined);
  }
}
