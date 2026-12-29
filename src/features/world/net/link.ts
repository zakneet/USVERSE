import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { Flow, type Frame, type Packet, SharedClock } from './flow';

/** What travels: who (`u`), which visit (`s`), an important message (`f`), a passing one (`q`), and what was heard (`a`). */
type Envelope = { u: string; s: string; f?: Frame; q?: Packet; i?: number; a?: number; hi?: 1; bye?: 1; ping?: number; pong?: [number, number]; rtc?: Signal };
type Signal = { d?: { type: 'offer' | 'answer'; sdp: string }; c?: RTCIceCandidateInit; id: number };

const SLOW_TICK = 0.16;
const BEAT = 2.4;
const ALONE_BEAT = 6;
const STALE = 9;
const STUN = 'stun:stun.cloudflare.com:3478';

const seconds = () => performance.now() / 1000;

/**
 * The live line between the two of us in the 3D world. It starts on the
 * couple's private channel and moves to a direct phone-to-phone line as soon
 * as one opens; if that breaks, it goes back. Nothing is stored, and leaving
 * the world hangs up at once. On the first screen of the app the line is down:
 * nobody is told that the other one has opened it.
 */
export class Link {
  /** The other one is in the world, now. */
  here = false;
  /** Straight from phone to phone. */
  direct = false;
  readonly clock = new SharedClock();
  /** Decides ties and keeps the time: the same one of us on both phones. */
  readonly leads: boolean;
  onHere: (here: boolean) => void = () => undefined;
  private visit = '';
  private readonly base = Date.now() / 1000 - seconds();
  private theirVisit = '';
  private flow = new Flow();
  private ears = new Set<(p: Packet) => void>();
  private channel: RealtimeChannel | null = null;
  private open = false;
  private away = false;
  private closed = false;
  /** Picked up, or about to. */
  private up = false;
  private leaving: Promise<void> = Promise.resolve();
  private heardAt = 0;
  private spokeAt = 0;
  private pingAt = 0;
  private count = 0;
  private lastFast = new Map<string, number>();
  private pending = new Map<string, Packet>();
  private pendingAt = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private pc: RTCPeerConnection | null = null;
  private sure: RTCDataChannel | null = null;
  private quick: RTCDataChannel | null = null;
  private callId = 0;
  private calls = 0;
  private callAt = 0;
  private early: RTCIceCandidateInit[] = [];

  constructor(
    private readonly couple: string,
    private readonly me: string,
    partner: string | null,
  ) {
    this.leads = !partner || me < partner;
  }

  /** Shared time in seconds: the same on both phones, a few milliseconds apart. */
  now() {
    return this.base + seconds() + (this.here && !this.leads ? this.clock.offset : 0);
  }

  /** Picks up: from now on the other one can see that I am here. */
  async start() {
    if (this.closed || this.up) return;
    this.up = true;
    await this.leaving;
    if (this.closed || !this.up || this.channel) return;
    this.visit = Math.random().toString(36).slice(2, 10);
    this.away = document.visibilityState === 'hidden';
    this.calls = this.callAt = 0;
    const ch = supabase.channel(`couple:${this.couple}:world`, { config: { private: true, broadcast: { self: false } } });
    ch.on('broadcast', { event: 'w' }, ({ payload }) => this.hear(payload as Envelope));
    ch.subscribe((status) => {
      this.open = status === 'SUBSCRIBED';
      if (this.open && !this.away) this.post({ hi: 1 });
    });
    this.channel = ch;
    this.timer = setInterval(() => this.tick(), 80);
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('pagehide', this.bye);
  }

  on(ear: (p: Packet) => void) {
    this.ears.add(ear);
    return () => void this.ears.delete(ear);
  }

  /** For what must arrive, in order. */
  send(p: Packet) {
    if (!this.here) return;
    this.post({ f: this.flow.push(p, seconds()) });
  }

  /** For what changes all the time (where I am): only the latest counts. */
  fast(p: Packet) {
    if (!this.here) return;
    if (this.quick?.readyState === 'open') this.post({ q: p, i: ++this.count });
    else this.pending.set(p.k, p);
  }

  private post(e: Partial<Envelope>) {
    const m: Envelope = { u: this.me, s: this.visit, a: this.flow.heard, ...e };
    this.spokeAt = seconds();
    const line = e.q ? this.quick : this.sure;
    // Greetings and call set-up always take the channel: the direct line may not exist yet.
    if (line?.readyState === 'open' && !e.rtc && !e.hi) {
      try {
        line.send(JSON.stringify(m));
        return;
      } catch {
        // A full or closing line: the channel takes over.
      }
    }
    if (this.open) void this.channel?.send({ type: 'broadcast', event: 'w', payload: m });
  }

  private hear(e: Envelope | null) {
    if (this.closed || !e || typeof e !== 'object' || e.u === this.me || typeof e.u !== 'string' || typeof e.s !== 'string') return;
    if (e.bye) {
      if (e.s === this.theirVisit) this.lost();
      return;
    }
    const now = seconds();
    this.heardAt = now;
    if (e.s !== this.theirVisit) {
      // A new visit: earlier messages were for someone who left.
      this.theirVisit = e.s;
      this.flow.restart();
      this.lastFast.clear();
      this.clock.reset();
      this.hangUp();
      this.calls = 0;
    }
    if (!this.here && !this.away) {
      this.here = true;
      this.post({ hi: 1 });
      this.pingAt = 0;
      this.onHere(true);
    } else if (e.hi) this.post({});
    if (typeof e.a === 'number') this.flow.forget(e.a);
    if (typeof e.ping === 'number') this.post({ pong: [e.ping, this.base + now] });
    if (Array.isArray(e.pong) && e.pong.every((n) => typeof n === 'number')) this.clock.learn(e.pong[0], e.pong[1], this.base + now);
    if (e.rtc) void this.signal(e.rtc).catch(() => this.hangUp());
    if (e.q && typeof e.q.k === 'string') {
      const last = this.lastFast.get(e.q.k) ?? 0;
      if ((e.i ?? 0) > last) {
        this.lastFast.set(e.q.k, e.i ?? 0);
        this.tell(e.q);
      }
    }
    if (e.f && typeof e.f.n === 'number' && typeof e.f.b === 'number' && typeof e.f.p?.k === 'string') for (const p of this.flow.take(e.f)) this.tell(p);
  }
  private tell(p: Packet) {
    for (const ear of [...this.ears]) ear(p);
  }

  private tick() {
    const now = seconds();
    if (this.here && now - this.heardAt > STALE) this.lost();
    if (this.away) return;
    if (this.pending.size && now - this.pendingAt > SLOW_TICK) {
      this.pendingAt = now;
      for (const q of this.pending.values()) this.post({ q, i: ++this.count });
      this.pending.clear();
    }
    if (this.here) {
      for (const f of this.flow.due(now)) this.post({ f });
      if (now > this.pingAt) {
        this.pingAt = now + (this.clock.rtt && this.direct ? 3 : 5);
        this.post({ ping: this.base + now });
      }
      if (this.leads && !this.pc && this.calls < 4 && now > this.callAt) void this.call().catch(() => this.hangUp());
    }
    if (now - this.spokeAt > (this.here ? BEAT : ALONE_BEAT)) this.post(this.here ? {} : { hi: 1 });
  }

  private lost() {
    this.theirVisit = '';
    this.hangUp();
    this.pending.clear();
    this.flow.restart();
    if (!this.here) return;
    this.here = false;
    this.onHere(false);
  }

  // ─────────── the direct line
  private peer(id: number) {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] });
    this.pc = pc;
    this.callId = id;
    this.early = [];
    pc.onicecandidate = (e) => {
      if (e.candidate && this.pc === pc) this.post({ rtc: { c: e.candidate.toJSON(), id } });
    };
    pc.onconnectionstatechange = () => {
      if (this.pc === pc && (pc.connectionState === 'failed' || pc.connectionState === 'closed')) this.hangUp();
    };
    return pc;
  }
  private wire(ch: RTCDataChannel) {
    if (ch.label === 'quick') this.quick = ch;
    else this.sure = ch;
    ch.onmessage = (e) => {
      try {
        this.hear(JSON.parse(String(e.data)) as Envelope);
      } catch {
        // Not one of ours.
      }
    };
    ch.onopen = () => (this.direct = this.sure?.readyState === 'open' && this.quick?.readyState === 'open');
    ch.onclose = () => {
      if (ch === this.sure || ch === this.quick) this.hangUp();
    };
  }
  private async call() {
    if (typeof RTCPeerConnection === 'undefined') {
      this.calls = 99;
      return;
    }
    this.calls++;
    this.callAt = seconds() + 15 * this.calls;
    const id = Math.floor(Math.random() * 1e9);
    const pc = this.peer(id);
    this.wire(pc.createDataChannel('sure'));
    this.wire(pc.createDataChannel('quick', { ordered: false, maxRetransmits: 0 }));
    await pc.setLocalDescription(await pc.createOffer());
    if (this.pc !== pc) return;
    this.post({ rtc: { d: { type: 'offer', sdp: pc.localDescription!.sdp }, id } });
    // Some networks never let two phones meet: stop trying after a while.
    setTimeout(() => {
      if (this.pc === pc && !this.direct) this.hangUp();
    }, 12000);
  }
  private async signal(s: Signal) {
    if (typeof RTCPeerConnection === 'undefined' || typeof s.id !== 'number') return;
    if (s.d?.type === 'offer' && !this.leads) {
      this.hangUp();
      const pc = this.peer(s.id);
      pc.ondatachannel = (e) => this.wire(e.channel);
      await pc.setRemoteDescription(s.d);
      await pc.setLocalDescription(await pc.createAnswer());
      if (this.pc !== pc) return;
      this.post({ rtc: { d: { type: 'answer', sdp: pc.localDescription!.sdp }, id: s.id } });
      for (const c of this.early.splice(0)) await pc.addIceCandidate(c);
    } else if (s.d?.type === 'answer' && this.leads && s.id === this.callId && this.pc) {
      await this.pc.setRemoteDescription(s.d);
      for (const c of this.early.splice(0)) await this.pc?.addIceCandidate(c);
    } else if (s.c && s.id === this.callId && this.pc) {
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(s.c);
      else this.early.push(s.c);
    }
  }
  private hangUp() {
    const pc = this.pc;
    this.pc = null;
    this.direct = false;
    for (const c of [this.sure, this.quick]) {
      if (!c) continue;
      c.onclose = c.onmessage = c.onopen = null;
      c.close();
    }
    this.sure = this.quick = null;
    if (pc) {
      pc.onicecandidate = pc.onconnectionstatechange = pc.ondatachannel = null;
      pc.close();
    }
  }

  // ─────────── coming and going
  private bye = () => {
    if (this.open || this.direct) this.post({ bye: 1 });
    // The channel hears it too, in case the direct line closes first.
    if (this.direct && this.open) void this.channel?.send({ type: 'broadcast', event: 'w', payload: { u: this.me, s: this.visit, bye: 1 } });
  };
  /** Switching to another app is leaving the world. */
  private visibility = () => {
    this.away = document.visibilityState === 'hidden';
    if (this.away) {
      this.bye();
      this.lost();
    } else if (this.open) this.post({ hi: 1 });
  };

  /** Hangs up; `start` picks up again. */
  stop() {
    if (!this.up) return;
    this.up = false;
    const ch = this.channel;
    if (!ch) return;
    this.bye();
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('pagehide', this.bye);
    this.lost();
    this.channel = null;
    this.open = false;
    // The goodbye goes out first.
    this.leaving = new Promise((done) =>
      setTimeout(
        () =>
          void supabase.removeChannel(ch).then(
            () => done(),
            () => done(),
          ),
        300,
      ),
    );
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.onHere = () => undefined;
    this.stop();
    this.ears.clear();
  }
}
