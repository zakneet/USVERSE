import { type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Level } from '@/features/games/model';
import type { Session } from '../hud';
import { ahead, clamp, EASEL, floorHeight, smooth } from '../island/map';
import type { Island, Mode } from '../levels/island';
import type { Packet } from '../net/flow';
import type { Person } from '../people/person';
import { SHEET_H } from './easel';
import { HIGH, Paper, readInk, type Stroke, WIDE } from './paper';
import { DRAW_SECONDS, figureOf, HALF_SECONDS, levelIn, PICK_SECONDS, plan, ROUNDS, starsFor, type Way, wayOf, WORDS, worth } from './rules';

export type DrawHud = {
  count: number;
  way: Way;
  level: Level;
  /** pick: a word is chosen. show: the word, or the two halves, are shown. */
  phase: 'wait' | 'pick' | 'draw' | 'show' | 'over';
  r: number;
  /** I hold the brush. */
  pen: boolean;
  half: 0 | 1 | null;
  /** The three words to choose from, for the one who draws. */
  choices: number[] | null;
  word: number | null;
  figure: number;
  left: number;
  /** Letters the other one has put down. */
  attempt: string;
  found: boolean;
  won: number;
  score: number;
  /** I am done with my half, and so is the other. */
  done: boolean;
  theirDone: boolean;
  /** The sheet lies flat in front of us and can be painted on. */
  flat: boolean;
  /** Something of mine can be taken back. */
  undo: boolean;
  alone: boolean;
  over: { stars: number | null; found: number } | null;
};

const v = new Vector3();
const v2 = new Vector3();
const n = new Vector3();
const q = new Quaternion();
const q2 = new Quaternion();
const look = new Vector3();
const FOV = 40;
type Rect = { x: number; y: number; w: number; h: number; sw: number; sh: number };

/** Painting at the easel, alone or together. */
export class DrawMode implements Mode {
  readonly walks = false;
  readonly paper = new Paper();
  readonly way: Way;
  readonly level: Level;
  /** Where the sheet lies on the screen; the buttons decide, the camera follows. */
  rect: Rect | null = null;
  /** The other one's brush, in thousandths of the sheet. */
  readonly their = { x: 500, y: 500, at: -9 };
  private readonly words: number[][];
  private readonly seats: { person: Person; side: number; at: number[] }[] = [];
  private duo: boolean;
  private phase: DrawHud['phase'] = 'wait';
  private r = 0;
  /** Shared time at which this part began, and at which the next one does. */
  private at = 0;
  private next: number | null = null;
  private word: number | null = null;
  private attempt = '';
  private got = false;
  private won = 0;
  private score = 0;
  private finished = { me: false, you: false };
  private stroke: Stroke | null = null;
  private fresh: number[] = [];
  private flushed = 0;
  private count = 0;
  private n = 4;
  private readonly past: { ids: string[]; hid: boolean }[] = [];
  private brush = { x: 500, y: 500, at: -9 };
  private admire = 0;
  private overAt = 0;
  private time = 0;
  private key = '';
  private ticked = 99;
  private seen = -1;
  private readonly album: { canvas: HTMLCanvasElement; word: number }[] = [];
  /** Writes the words under the pictures of the album; the buttons know the language. */
  caption: (word: number) => string = () => '';

  constructor(
    private readonly island: Island,
    private readonly session: Session,
  ) {
    const { world } = island;
    this.duo = session.duo && !!world.looks.you;
    this.way = this.duo ? wayOf(session.opts) : 'free';
    this.level = levelIn(session.opts);
    this.words = plan(session.seed, ROUNDS, WORDS);
    if (this.way === 'halves') this.paper.half = this.leads ? 0 : 1;
    this.seats.push({ person: island.me, side: this.leads ? -1 : 1, at: [] });
    if (this.duo && island.you) this.seats.push({ person: island.you, side: this.leads ? 1 : -1, at: [] });
    world.input.steers = false;
    island.easel.show(this.paper.canvas);
    world.sound.prepare(['tick', 'go', 'ok', 'no', 'ding', 'pop', 'tap', 'applause', 'solved', 'drumroll', 'gong', 'shutter', 'heart', 'hug', 'sparkle', 'swish']);
    world.sound.score('island');
  }
  private get leads() {
    return !this.session.duo || this.island.world.link.leads;
  }
  private get artist() {
    return (this.r % 2 === 0) === this.leads;
  }
  private now() {
    return this.island.world.link.now();
  }
  private get pen() {
    if (this.phase !== 'draw') return false;
    return this.way === 'free' || (this.way === 'guess' ? this.artist : !this.finished.me);
  }

  /** Where the other one paints, as a share of the sheet. */
  brushOf() {
    const { x, y, at } = this.their;
    return { x: x / 1000, y: y / 1000, on: this.time - at < 1.4 && this.phase === 'draw' };
  }

  // ─────────── the brush
  down(x: number, y: number, c: number, w: number) {
    if (!this.pen) return;
    this.lift();
    this.stroke = this.paper.begin(`${this.leads ? 'a' : 'b'}${++this.count}`, true, c, w);
    if (!this.stroke) return;
    this.past.push({ ids: [this.stroke.id], hid: false });
    this.move(x, y);
  }
  move(x: number, y: number) {
    const s = this.stroke;
    if (!s) return;
    const [px, py] = [Math.round(clamp(x, 0, 1) * 1000), Math.round(clamp(y, 0, 1) * 1000)];
    this.brush = { x: px, y: py, at: this.time };
    const l = s.p.length;
    if (l && Math.hypot(s.p[l - 2] - px, s.p[l - 1] - py) < 2.5) return;
    this.paper.extend(s, [px, py]);
    this.fresh.push(px, py);
    // One very long line becomes two.
    if (s.p.length > 1600) {
      const { c, w } = s;
      this.lift();
      const more = this.paper.begin(`${this.leads ? 'a' : 'b'}${++this.count}`, true, c, w);
      if (!more) return;
      this.stroke = more;
      this.past.at(-1)!.ids.push(more.id);
      this.paper.extend(more, [px, py]);
      this.fresh.push(px, py);
    }
  }
  lift() {
    this.flush();
    this.stroke = null;
  }
  private flush() {
    const s = this.stroke;
    if (s && this.fresh.length && this.duo) this.island.world.link.send({ k: 'ink', i: s.id, c: s.c, w: s.w, p: this.fresh });
    this.fresh = [];
    this.flushed = this.time;
  }
  /** Takes back what I did last. */
  undo() {
    if (!this.pen) return;
    this.lift();
    const last = this.past.pop();
    if (!last) return;
    this.hide(last.ids, !last.hid);
    this.island.world.sound.play('swish', { gain: 0.35 });
  }
  /** Takes away all I drew. */
  clear() {
    if (!this.pen) return;
    this.lift();
    const ids = this.paper.strokes.filter((s) => s.mine && !s.off).map((s) => s.id);
    if (!ids.length) return;
    this.past.push({ ids, hid: true });
    this.hide(ids, true);
    this.island.world.sound.play('swish', { gain: 0.5 });
  }
  private hide(ids: string[], off: boolean) {
    this.paper.hide(ids, off);
    if (this.duo) for (let i = 0; i < ids.length; i += 120) this.island.world.link.send({ k: 'hide', i: ids.slice(i, i + 120), v: off });
  }

  // ─────────── rounds
  pick(word: number) {
    if (this.phase !== 'pick' || !this.artist || !this.words[this.r].includes(word)) return;
    const at = this.now() + 0.3;
    this.island.world.link.send({ k: 'word', r: this.r, w: word, at });
    this.start(word, at);
  }
  private start(word: number, at: number) {
    this.word = word;
    this.at = at;
    this.phase = 'draw';
    this.ticked = 99;
    this.island.world.sound.play('go', { gain: 0.5 });
  }
  /** The letters I have put down; the other one watches. */
  tried(s: string) {
    if (this.phase !== 'draw' || this.artist || s === this.attempt) return;
    this.attempt = s;
    this.island.world.link.send({ k: 'try', r: this.r, s });
  }
  solved() {
    if (this.phase !== 'draw' || this.way !== 'guess' || this.artist) return;
    this.settle(DRAW_SECONDS - (this.now() - this.at));
  }
  private settle(left: number | null) {
    const next = this.now() + 5;
    this.island.world.link.send({ k: 'got', r: this.r, left, next });
    this.told(left, next);
  }
  private told(left: number | null, next: number) {
    if (this.phase !== 'draw') return;
    this.lift();
    const { sound } = this.island.world;
    this.got = left !== null;
    this.phase = 'show';
    this.next = next;
    if (left !== null) {
      this.won++;
      this.score += worth(left, this.level);
      sound.play('ding', { gain: 0.7 });
      sound.play('applause', { gain: 0.35 });
      for (const s of this.seats) s.person.act('cheer');
      navigator.vibrate?.([30, 40, 60]);
    } else {
      sound.play('gong', { gain: 0.35 });
      for (const s of this.seats) s.person.act('laugh');
    }
    // A small copy for the album.
    const c = document.createElement('canvas');
    c.width = WIDE / 3;
    c.height = HIGH / 3;
    c.getContext('2d')!.drawImage(this.paper.canvas, 0, 0, c.width, c.height);
    this.album.push({ canvas: c, word: this.word ?? 0 });
  }
  private round(r: number, at: number) {
    this.r = r;
    this.phase = 'pick';
    this.at = at;
    this.word = null;
    this.attempt = '';
    this.got = false;
    this.next = null;
    this.past.length = 0;
    this.paper.wipe();
    for (const s of this.seats) s.person.act(null);
  }
  /** Done with my half, or with the whole picture. */
  finish() {
    if (this.phase !== 'draw' || this.way === 'guess') return;
    this.lift();
    if (this.way === 'free') {
      if (this.duo) this.island.world.link.send({ k: 'fin' });
      this.end();
      return;
    }
    if (this.finished.me) return;
    this.finished.me = true;
    this.island.world.sound.play('ok', { gain: 0.5 });
    if (this.duo) this.island.world.link.send({ k: 'fin' });
    this.unfold();
  }
  /** Both halves are ready: the sheet is unfolded. */
  private unfold() {
    if (this.phase !== 'draw' || !this.finished.me || !(this.finished.you || !this.duo)) return;
    this.phase = 'show';
    this.next = this.now() + 5.2;
    const { sound } = this.island.world;
    sound.play('drumroll', { gain: 0.5 });
    this.island.later(1.3, () => {
      this.paper.half = null;
      this.paper.redraw();
      sound.play('sparkle', { gain: 0.6 });
      sound.play('applause', { gain: 0.4 });
      for (const s of this.seats) s.person.act('laugh');
    });
  }
  private end() {
    if (this.phase === 'over') return;
    this.lift();
    if (this.way === 'guess') this.montage();
    this.paper.half = null;
    if (this.way !== 'guess') this.paper.redraw();
    this.phase = 'over';
    this.overAt = this.time;
    const { sound } = this.island.world;
    sound.play('solved', { gain: 0.55 });
    this.island.easel.fresh();
    if (this.paper.strokes.length || this.album.length) this.island.easel.keep(this.paper.canvas);
    const p = this.island.easel.mesh.position;
    this.island.later(1, () => this.island.bits.burst({ kind: 'confetti', at: { x: p.x, y: p.y + 0.9, z: p.z }, n: 60, spread: 0.8, size: 0.08, speed: 3, life: 3 }));
  }
  /** All pictures of the evening on one sheet. */
  private montage() {
    const c = this.paper.canvas;
    const g = c.getContext('2d')!;
    g.fillStyle = '#F3E6D2';
    g.fillRect(0, 0, WIDE, HIGH);
    const cols = this.album.length > 4 ? 3 : 2;
    const rows = Math.max(1, Math.ceil(this.album.length / cols));
    const w = Math.min((WIDE - 40 * (cols + 1)) / cols, ((HIGH - 40 * (rows + 1)) / rows - 62) * (WIDE / HIGH));
    const h = (w * HIGH) / WIDE;
    this.album.forEach((a, i) => {
      const x = (WIDE - cols * w - (cols - 1) * 40) / 2 + (i % cols) * (w + 40);
      const y = (HIGH - rows * (h + 62) - (rows - 1) * 30) / 2 + Math.floor(i / cols) * (h + 92);
      g.save();
      g.translate(x + w / 2, y + h / 2);
      g.rotate((((i * 37) % 7) - 3) * 0.008);
      g.shadowColor = 'rgba(60,30,20,0.35)';
      g.shadowBlur = 16;
      g.shadowOffsetY = 6;
      g.fillStyle = '#FFFFFF';
      g.fillRect(-w / 2 - 10, -h / 2 - 10, w + 20, h + 72);
      g.shadowColor = 'transparent';
      g.drawImage(a.canvas, -w / 2, -h / 2, w, h);
      g.fillStyle = '#5A3A2E';
      g.font = `600 ${cols > 2 ? 32 : 38}px "DM Sans", "Noto Sans Arabic", system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(this.caption(a.word), 0, h / 2 + 28, w);
      g.restore();
    });
    this.paper.version++;
  }

  // ─────────── the line
  hear(p: Packet) {
    if (p.k === 'ink') {
      const ink = readInk(p);
      if (!ink || (this.way === 'guess' && this.artist)) return;
      const s = this.paper.get(ink.id) ?? this.paper.begin(ink.id, false, ink.c, ink.w);
      if (!s || s.mine) return;
      this.paper.extend(s, ink.p);
      const l = ink.p.length;
      if (l) Object.assign(this.their, { x: ink.p[l - 2], y: ink.p[l - 1], at: this.time });
    } else if (p.k === 'hide' && Array.isArray(p.i)) {
      const ids = (p.i as unknown[]).filter((i): i is string => typeof i === 'string' && this.paper.get(i)?.mine === false);
      this.paper.hide(ids, p.v === true);
    } else if (p.k === 'word' && p.r === this.r && this.way === 'guess' && !this.artist && typeof p.w === 'number' && typeof p.at === 'number' && p.w >= 0 && p.w < WORDS)
      this.start(Math.floor(p.w), p.at);
    else if (p.k === 'try' && p.r === this.r && typeof p.s === 'string' && this.artist) {
      this.attempt = p.s.slice(0, 40);
      this.island.world.sound.play('tap', { gain: 0.25 });
    } else if (p.k === 'got' && p.r === this.r && typeof p.next === 'number') this.told(typeof p.left === 'number' ? clamp(p.left, 0, DRAW_SECONDS) : null, p.next);
    else if (p.k === 'fin') {
      if (this.way === 'free') this.end();
      else {
        this.finished.you = true;
        this.unfold();
      }
    }
  }
  here(on: boolean) {
    if (on || !this.duo) return;
    this.duo = false;
    const gone = this.seats[1];
    if (gone) this.seats.pop();
    if (this.phase === 'over') return;
    if (this.way === 'guess') {
      if (this.album.length) this.end();
      else this.island.world.match.leave();
    } else if (this.way === 'halves') {
      this.finished = { me: true, you: true };
      this.unfold();
    }
  }

  update(dt: number, time: number) {
    this.time = time;
    const { world } = this.island;
    const { match, sound, link } = world;
    const start = match.startAt;
    if (this.phase === 'wait') {
      const since = start === null ? -99 : this.now() - start;
      const k = since < -90 ? 4 : clamp(Math.ceil(-since), 0, 4);
      if (k !== this.n) {
        if (k > 0 && k < 4) sound.play('tick', { gain: 0.5 });
        this.n = k;
      }
      if (since >= 0) {
        if (this.way === 'guess') this.round(0, start!);
        else {
          this.phase = 'draw';
          this.at = start!;
          sound.play('go', { gain: 0.5 });
        }
      }
    } else if (this.phase === 'pick') {
      if (this.artist && this.now() - this.at > PICK_SECONDS) this.pick(this.words[this.r][0]);
    } else if (this.phase === 'draw') {
      if (time - this.flushed > (link.direct ? 0.09 : 0.24)) this.flush();
      const left = this.left();
      if (left !== null) {
        const s = Math.ceil(left);
        if (s < this.ticked && s <= 5 && s > 0) sound.play('tick', { gain: 0.5, rate: 1 + (5 - s) * 0.06 });
        this.ticked = s;
        if (this.way === 'guess') {
          // The one who guesses keeps the time; if nothing comes from there, so does the other.
          if (left <= 0 && !this.artist) this.settle(null);
          else if (left < -4) this.told(null, this.now() + 5);
        } else if (left <= 0) {
          this.lift();
          this.finished = { me: true, you: true };
          this.unfold();
        }
      }
    } else if (this.phase === 'show' && this.next !== null && this.now() >= this.next) {
      if (this.way === 'guess' && this.r + 1 < ROUNDS) this.round(this.r + 1, this.next);
      else this.end();
    }
    const goal = this.phase === 'over' ? 1 : 0;
    this.admire = goal ? clamp((time - this.overAt) / (world.setup.still ? 0.01 : 1.9), 0, 1) : 0;
    if (this.paper.version !== this.seen && (this.admire > 0 || time % 0.5 < dt)) {
      this.seen = this.paper.version;
      this.island.easel.fresh();
    }
    this.pose(dt);
    this.show();
  }
  private left(): number | null {
    if (this.way === 'free' || this.phase !== 'draw') return null;
    return (this.way === 'guess' ? DRAW_SECONDS : HALF_SECONDS) - (this.now() - this.at);
  }

  private pose(dt: number) {
    const y = floorHeight(EASEL.x, EASEL.z);
    const done = this.phase === 'over' && this.admire > 0.4;
    this.seats.forEach((s, i) => {
      const { person, side } = s;
      // On one side stands the stool with the colours.
      const spot = side > 0 ? ahead(EASEL, 0.62, 1.2) : ahead(EASEL, 0.45, -1.0);
      const fy = Math.max(y - 0.2, floorHeight(spot.x, spot.z));
      person.root.position.set(spot.x, fy, spot.z);
      // Half turned to the sheet while painting, then to whoever admires it.
      const to = done ? EASEL.yaw - side * 0.5 : EASEL.yaw + Math.PI + side * 1.0;
      let d = (to - person.root.rotation.y) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      person.root.rotation.set(0, person.root.rotation.y + d * (1 - Math.exp(-dt * 5)), 0);
      const b = i === 0 ? this.brush : this.their;
      const paints = this.phase === 'draw' && this.time - b.at < 1.2;
      const m = this.island.easel.mesh;
      if (this.phase === 'over') {
        const t = this.time - this.overAt;
        person.act(t < 1.2 ? null : t < 4.4 ? 'cheer' : null);
      } else if (this.phase === 'draw') {
        if (paints) {
          // The hand goes where the brush is.
          v.set((b.x / 1000 - 0.5) * 1.3, (0.5 - b.y / 1000) * SHEET_H, 0.1);
          m.localToWorld(v);
          person.root.updateMatrixWorld();
          person.root.worldToLocal(v);
          s.at = [clamp(v.x, -0.5, 0.35), clamp(v.y, 0.8, 1.6), clamp(v.z, 0.25, 0.62)];
          person.act('paint', { at: s.at as [number, number, number] });
        } else person.act(this.pen || this.way === 'halves' ? 'think' : null);
      }
      const eyes = done ? null : m.position;
      person.update(dt, { speed: 0, up: false, look: eyes, hold: null, ground: (x, z) => floorHeight(x, z) });
    });
  }

  /** While painting, the sheet lies exactly where the buttons leave room; then one steps back. */
  camera(): boolean {
    const { island } = this;
    const camera = island.camera as PerspectiveCamera;
    const m = island.easel.mesh;
    const { rect } = this;
    const tall = camera.aspect < 0.85;
    m.updateMatrixWorld();
    m.getWorldQuaternion(q);
    n.set(0, 0, 1).applyQuaternion(q);
    const half = Math.tan((FOV * Math.PI) / 360);
    const share = rect ? rect.h / rect.sh : 0.7;
    const near = SHEET_H / (2 * half * share);
    const k = smooth(this.admire, 0, 1);
    v.copy(m.position).addScaledVector(n, near);
    // Admiring: from a little to the side, with both of us and the garden in the picture.
    const far = tall ? 8.6 : 3.7;
    const side = tall ? 0 : 0.15;
    const back = ahead(EASEL, far, side);
    v2.set(back.x, floorHeight(EASEL.x, EASEL.z) + (tall ? 1.9 : 1.55), back.z);
    camera.position.lerpVectors(v, v2, k);
    const c = ahead(EASEL, 0.1, tall ? 0 : 0.95);
    look.set(c.x, floorHeight(EASEL.x, EASEL.z) + (tall ? 0.2 : 1.12), c.z);
    camera.up.set(0, 1, 0);
    camera.position.copy(v2);
    camera.lookAt(look);
    q2.copy(camera.quaternion);
    camera.position.lerpVectors(v, v2, k);
    camera.quaternion.slerpQuaternions(q, q2, k);
    camera.fov = FOV;
    if (rect && k < 1) {
      const dx = (rect.x + rect.w / 2 - rect.sw / 2) * (1 - k);
      const dy = (rect.y + rect.h / 2 - rect.sh / 2) * (1 - k);
      camera.setViewOffset(rect.sw, rect.sh, -dx, -dy, rect.sw, rect.sh);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    island.follow.at.copy(m.position);
    island.tag.on = false;
    return true;
  }

  private show() {
    const left = this.left();
    const next: DrawHud = {
      count: this.phase === 'wait' ? this.n : 0,
      way: this.way,
      level: this.level,
      phase: this.phase,
      r: this.r,
      pen: this.pen,
      half: this.way === 'halves' ? (this.leads ? 0 : 1) : null,
      choices: this.phase === 'pick' && this.artist ? this.words[this.r] : null,
      word: this.way === 'guess' ? this.word : null,
      figure: figureOf(this.session.seed),
      left: left === null ? 0 : Math.max(0, Math.ceil(left)),
      attempt: this.attempt,
      found: this.got,
      won: this.won,
      score: this.score,
      done: this.finished.me,
      theirDone: this.finished.you,
      flat: this.phase !== 'over',
      undo: this.past.length > 0,
      alone: !this.duo,
      over: this.phase === 'over' && this.time - this.overAt > 2.6 ? { stars: this.way === 'guess' ? starsFor(this.won) : null, found: this.won } : null,
    };
    const key = JSON.stringify(next);
    if (key === this.key) return;
    this.key = key;
    this.island.world.hud.setState({ game: next });
  }

  dispose() {
    const { island } = this;
    for (const s of this.seats) s.person.act(null);
    (island.camera as PerspectiveCamera).clearViewOffset();
    island.world.input.steers = true;
    island.arrive();
  }
}
