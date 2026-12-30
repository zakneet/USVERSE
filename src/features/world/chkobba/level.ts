import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  LatheGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type PerspectiveCamera,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import { dress } from '../engine/dress';
import { surfaceMaterial } from '../engine/surfaces';
import type { Session } from '../hud';
import { ahead, CAFE, CAFE_BASE, CAFE_DECK, CARD_TABLE, clamp, random, smooth } from '../island/map';
import type { Island, Mode } from '../levels/island';
import type { Packet } from '../net/flow';
import type { Person } from '../people/person';
import { MOCHI, type Pet } from '../people/pet';
import { skillOf } from '../duel/best';
import { think } from './ai';
import { tablecloth } from './cloth';
import { ATLAS, BACK, cellOf, drawPack } from './faces';
import { handOf, isWide, type Room } from './layout';
import { keep, kept } from './record';
import { type Card, type Done, legal, LIVING, type Match, type Move, nextDeal, otherSide, type Side, start, step, takes, type Tally } from './rules';

export const MOODS = ['laugh', 'clap', 'oops', 'blow'] as const;
export type MoodName = (typeof MOODS)[number];
const SEATED = { laugh: 'sitLaugh', clap: 'sitClap', oops: 'sitOops', blow: 'sitBlow', cheer: 'sitCheer' } as const;
type Who = 'me' | 'you';
type Two<T> = { me: T; you: T };
export type CardsHud = {
  count: number;
  phase: 'play' | 'count' | 'over';
  rival: 'you' | 'mochi';
  instead: boolean;
  goal: number;
  deal: number;
  points: Two<number>;
  /** Cards taken in this deal. */
  taken: Two<number>;
  sweeps: Two<number>;
  turn: Who | null;
  /** My cards by their place; an empty place stays empty. */
  hand: (Card | null)[];
  lifted: number | null;
  options: Card[][];
  pick: number;
  left: number;
  news: { id: number; kind: 'chkobba' | 'living'; who: Who } | null;
  said: { id: number; who: Who; mood: MoodName } | null;
  tally: {
    cards: Two<number>;
    dinari: Two<number>;
    sevens: Two<number>;
    chkobba: Two<number>;
    karta: Who | null;
    dinar: Who | null;
    bermila: Who | null;
    living: Who | null;
    points: Two<number>;
  } | null;
  last: boolean;
  over: { won: boolean } | null;
};

/** The cards are larger than real ones: they are read on a phone. */
const CARD = { w: 0.14, h: 0.1956, t: 0.0016, r: 0.0105 };
const TOP = CAFE_BASE + CAFE_DECK.h + CARD_TABLE.h;
const PULL = 0.46;
const AUTO = 25;
const v = new Vector3();
const v2 = new Vector3();
const q = new Quaternion();
const q2 = new Quaternion();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const turn = (out: Quaternion, x: number, y = 0, z = 0) => out.setFromAxisAngle(Y, y).multiply(q2.setFromAxisAngle(X, x)).multiply(q2.setFromAxisAngle(Z, z));
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

/** A card with round corners: its face, the blue back, a thin edge. */
function cardShape(i: number) {
  const { w, h, t, r } = CARD;
  const rim: [number, number][] = [];
  for (const [cx, cy, a0] of [
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, 1],
    [-w / 2 + r, -h / 2 + r, 2],
    [w / 2 - r, -h / 2 + r, 3],
  ])
    for (let k = 0; k <= 4; k++) {
      const a = ((a0 + k / 4) * Math.PI) / 2;
      rim.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  const n = rim.length;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const side = (z: number, s: number, cell: [number, number, number, number]) => {
    const from = pos.length / 3;
    for (const [x, y] of [[0, 0], ...rim]) {
      pos.push(x, y, z);
      nor.push(0, 0, s);
      const a = 0.5 + (x / w) * s;
      uv.push(cell[0] + (cell[2] - cell[0]) * a, cell[1] + (cell[3] - cell[1]) * (0.5 - y / h));
    }
    for (let k = 0; k < n; k++) idx.push(...(s > 0 ? [from, from + 1 + k, from + 1 + ((k + 1) % n)] : [from, from + 1 + ((k + 1) % n), from + 1 + k]));
  };
  side(t / 2, 1, cellOf(i));
  side(-t / 2, -1, cellOf(BACK));
  const edge = cellOf(BACK + 1);
  const from = pos.length / 3;
  for (const [x, y] of rim)
    for (const z of [t / 2, -t / 2]) {
      const l = Math.hypot(x, y) || 1;
      pos.push(x, y, z);
      nor.push(x / l, y / l, 0);
      uv.push((edge[0] + edge[2]) / 2, (edge[1] + edge[3]) / 2);
    }
  for (let k = 0; k < n; k++) {
    const a = from + k * 2;
    const b = from + ((k + 1) % n) * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

/** Where a card belongs at the moment. */
type Place =
  | { on: 'deck' }
  | { on: 'table'; slot: number }
  /** Just played: lies over the card it takes. */
  | { on: 'over'; slot: number }
  | { on: 'mine'; i: number }
  | { on: 'theirs'; i: number }
  | { on: 'pile'; who: Who }
  /** A chkobba stays visible, across the pile. */
  | { on: 'mark'; who: Who; i: number };
type Leaf = { mesh: Mesh; at: Place; from: { p: Vector3; q: Quaternion; s: number }; t0: number; len: number; arc: number; land: (() => void) | null };

/** Chkobba at the blue café: cards on the table, three in the hand, the sun going down behind. */
export class ChkobbaMode implements Mode {
  readonly walks = false;
  readonly restful = true;
  private match: Match;
  /** Which side of the rules I am: the same on both phones. */
  private readonly mine: Side;
  /** Which chair is mine: +1 looks north. */
  private readonly s: 1 | -1;
  /** The table's middle, seen from my chair: x to my right, z towards me. */
  private readonly table = new Group();
  private readonly cloth: ReturnType<typeof tablecloth>;
  private readonly leaves: Leaf[] = [];
  private readonly stacks: { deck: Mesh; me: Mesh; you: Mesh };
  private readonly rings: Mesh[] = [];
  private readonly atlas: CanvasTexture;
  private readonly paper: MeshStandardMaterial;
  private readonly gold: MeshBasicMaterial;
  private slots: (Card | null)[] = [];
  private hand: (Card | null)[] = [null, null, null];
  private fan: (Card | null)[] = [null, null, null];
  private size = { deck: 0, me: 0, you: 0 };
  private marks = { me: 0, you: 0 };
  private events: { at: number; run: () => void }[] = [];
  private busy = 0;
  private inbox: Packet[] = [];
  private time = 0;
  private count = 4;
  private phase: CardsHud['phase'] = 'play';
  private began = false;
  private countAt = 0;
  private lifted: number | null = null;
  private options: Card[][] = [];
  private pick = 0;
  private wait = 0;
  private rnd: () => number;
  private skill: number;
  private rival: Who | 'mochi';
  private instead = false;
  private person: Person | null;
  private cat: { pet: Pet; seat: Group } | null = null;
  private mood: { name: keyof typeof SEATED; until: number } | null = null;
  private reach = { k: 0, to: 0, at: new Vector3() };
  private fold = 0;
  private news: CardsHud['news'] = null;
  private said: CardsHud['said'] = null;
  private ids = 0;
  private over: CardsHud['over'] = null;
  private overAt = 0;
  private flew = 0;
  private startCam: { p: Vector3; q: Quaternion; fov: number } | null = null;
  private key = '';
  private pushed = 0;

  constructor(
    private readonly island: Island,
    private readonly session: Session,
  ) {
    const { world, scene } = island;
    const duo = session.duo && !!world.looks.you;
    this.rival = duo ? 'you' : 'mochi';
    this.mine = !duo || world.link.leads ? 0 : 1;
    this.s = this.mine === 0 ? 1 : -1;
    this.person = duo ? island.you : null;
    this.rnd = random(session.seed ^ 0x51ab);
    this.skill = skillOf({ ...kept(), reflex: null });
    const goal = Number(session.opts.goal);
    this.match = start(session.seed, goal === 0 || goal === 21 ? goal : 11);

    const at = ahead(CAFE, CARD_TABLE.z, CARD_TABLE.x);
    this.table.position.set(at.x, TOP + 0.003, at.z);
    this.table.rotation.y = this.yaw + Math.PI;
    this.table.updateMatrixWorld(true);
    scene.add(this.table);

    const small = world.engine.quality.tier < 2;
    this.cloth = tablecloth(small);
    this.table.add(this.cloth.mesh);
    const picture = drawPack(small ? 0.62 : 1);
    this.atlas = new CanvasTexture(picture);
    this.atlas.flipY = false;
    this.atlas.colorSpace = SRGBColorSpace;
    this.atlas.generateMipmaps = true;
    this.atlas.minFilter = LinearMipmapLinearFilter;
    this.atlas.magFilter = LinearFilter;
    this.atlas.anisotropy = Math.min(8, world.engine.gl.capabilities.getMaxAnisotropy());
    this.paper = new MeshStandardMaterial({ map: this.atlas, emissiveMap: this.atlas, emissive: '#ffffff', roughness: 0.62, metalness: 0 });
    this.gold = new MeshBasicMaterial({ color: '#ffc04d', transparent: true, opacity: 0.9 });

    for (let c = 0; c < ATLAS.cols * ATLAS.rows - 2; c++) {
      const mesh = new Mesh(cardShape(c), this.paper);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = false;
      scene.add(mesh);
      this.leaves.push({ mesh, at: { on: 'deck' }, from: { p: new Vector3(), q: new Quaternion(), s: 1 }, t0: -9, len: 0, arc: 0, land: null });
    }
    const pile = () => {
      // A whole pile is one card as thick as all of them.
      const m = new Mesh(cardShape(BACK), this.paper);
      m.castShadow = m.receiveShadow = true;
      m.visible = false;
      this.table.add(m);
      return m;
    };
    this.stacks = { deck: pile(), me: pile(), you: pile() };
    for (let i = 0; i < 9; i++) {
      const ring = new Mesh(cardShape(BACK + 1), this.gold);
      ring.scale.set(1.13, 1.095, 0.4);
      ring.visible = false;
      this.table.add(ring);
      this.rings.push(ring);
    }
    if (!duo) this.mochi();
    world.input.steers = false;
    world.sound.prepare(['card', 'slap', 'riffle', 'youyou', 'tick', 'ok', 'no', 'pop', 'ding', 'solved', 'applause', 'clap', 'giggle', 'kiss', 'meow', 'sparkle', 'gong']);
    world.sound.score('cafe');
  }

  /** The way I look when I sit there. */
  private get yaw() {
    return CAFE.yaw - (this.s * Math.PI) / 2;
  }
  private who(side: Side): Who {
    return side === this.mine ? 'me' : 'you';
  }
  private side(who: Who): Side {
    return who === 'me' ? this.mine : otherSide(this.mine);
  }
  private get wide() {
    return isWide(this.room());
  }
  private room(): Room {
    const { input, engine } = this.island.world;
    const el = engine.gl.domElement;
    return { w: el.clientWidth || 1, h: el.clientHeight || 1, left: input.safe.left, right: input.safe.right, bottom: input.safe.bottom, hand: input.hand };
  }

  /** The cat takes the other chair: on a cushion, in a red chechia. */
  private mochi() {
    const { world, scene } = this.island;
    const seat = new Group();
    const at = ahead(CAFE, CARD_TABLE.z, CARD_TABLE.x - this.s * (CARD_TABLE.chair - 0.03));
    seat.position.set(at.x, CAFE_BASE + CAFE_DECK.h, at.z);
    seat.rotation.y = this.yaw + Math.PI;
    const paint = surfaceMaterial(world.engine.surfaces, {});
    const cushion = (y: number, tint: string, r: number) => {
      const m = new Mesh(dress(new SphereGeometry(r, 28, 14).scale(1, 0.34, 1), { layer: 'felt', tint, size: 1.2 }), paint);
      m.position.y = y;
      m.castShadow = m.receiveShadow = true;
      seat.add(m);
    };
    cushion(0.53, '#b8323f', 0.215);
    cushion(0.63, '#2f6fb8', 0.2);
    const pet = world.pet(MOCHI, 3);
    pet.root.position.y = 0.685;
    pet.act('sit');
    seat.add(pet.root);
    pet.bones.head.add(chechia(paint, pet.size));
    scene.add(seat);
    this.cat = { pet, seat };
  }

  // ─────────── the line
  hear(p: Packet) {
    if (p.k === 'card' || p.k === 'deal') this.inbox.push(p);
    else if (p.k === 'mood' && MOODS.includes(p.m as MoodName)) this.feel('you', p.m as MoodName);
  }
  here(on: boolean) {
    if (on || this.rival !== 'you' || this.phase === 'over') return;
    // Someone left: the cat plays their cards.
    this.rival = 'mochi';
    this.instead = true;
    this.person = null;
    this.mochi();
    this.wait = 1.5;
    const { sound } = this.island.world;
    sound.play('meow', { gain: 0.6 });
    this.island.bits.burst({ kind: 'star', at: this.above(1.1), n: 20, spread: 0.4 });
  }
  private get alone() {
    return this.rival === 'mochi';
  }

  // ─────────── what fingers do
  /** Lifts one of my cards; the same one again plays it. */
  touch(i: number) {
    const card = this.hand[i];
    if (card === null || this.phase !== 'play') return;
    const { sound } = this.island.world;
    if (this.lifted === i) return this.confirm();
    this.lifted = i;
    this.options = takes(this.match.deal.table, card);
    this.pick = 0;
    sound.play('card', { gain: 0.35, rate: 1.15 });
    navigator.vibrate?.(8);
  }
  choose(k: number) {
    if (!this.options[k]) return;
    this.pick = k;
    this.island.world.sound.play('tap', { gain: 0.35 });
  }
  drop() {
    this.lifted = null;
    this.options = [];
  }
  confirm() {
    if (this.lifted === null || !this.myTurn) return;
    const card = this.hand[this.lifted];
    if (card === null) return;
    const move = { card, take: this.options[this.pick] ?? [] };
    if (!legal(this.match.deal, move)) return;
    const n = this.match.n;
    const i = this.moves;
    this.drop();
    if (!this.alone) this.island.world.link.send({ k: 'card', d: n, i, c: move.card, t: move.take });
    this.play(move);
  }
  /** On to the next deal, or to the result. */
  goOn() {
    if (this.phase !== 'count') return;
    if (this.match.winner !== null) return this.end();
    if (!this.alone) this.island.world.link.send({ k: 'deal', d: this.match.n });
    this.fresh();
  }
  react(m: MoodName) {
    if (this.time - this.pushed < 0.7) return;
    this.pushed = this.time;
    this.feel('me', m);
    if (!this.alone) this.island.world.link.send({ k: 'mood', m });
  }
  private feel(who: Who, m: MoodName) {
    const { sound } = this.island.world;
    this.said = { id: ++this.ids, who, mood: m };
    sound.play(m === 'laugh' ? 'giggle' : m === 'clap' ? 'clap' : m === 'blow' ? 'kiss' : 'pop', { gain: 0.45 });
    if (who === 'you') {
      this.mood = { name: m, until: this.time + 2.3 };
      if (m === 'blow') this.island.bits.burst({ kind: 'heart', at: this.above(0.75), n: 12, spread: 0.2 });
    } else if (this.cat) this.cat.pet.act(m === 'blow' ? 'happy' : m === 'oops' ? 'groom' : 'shake', true);
  }

  // ─────────── the game
  private get moves() {
    const { deal } = this.match;
    return 40 - 4 - deal.deck.length - deal.hands[0].length - deal.hands[1].length;
  }
  private get calm() {
    return this.began && this.phase === 'play' && this.time >= this.busy && !this.events.length;
  }
  private get myTurn() {
    return this.calm && !this.match.tally && this.match.deal.turn === this.mine;
  }
  private later(seconds: number, run: () => void) {
    const at = this.time + seconds;
    this.events.push({ at, run });
    this.busy = Math.max(this.busy, at);
  }
  private hold(seconds: number) {
    this.busy = Math.max(this.busy, this.time + seconds);
  }

  /** The pack is mixed, four cards open, three for each. */
  private fresh() {
    if (this.match.tally) this.match = nextDeal(this.match);
    this.phase = 'play';
    this.began = true;
    this.slots = [];
    this.hand = [null, null, null];
    this.fan = [null, null, null];
    this.marks = { me: 0, you: 0 };
    const { deal } = this.match;
    for (const l of this.leaves) {
      l.at = { on: 'deck' };
      l.mesh.visible = false;
      l.t0 = -9;
      l.land = null;
    }
    this.size = { deck: 40, me: 0, you: 0 };
    this.island.world.sound.play('riffle', { gain: 0.5 });
    deal.table.forEach((c, i) => {
      this.later(1.15 + i * 0.17, () => {
        this.size.deck--;
        this.fly(c, { on: 'table', slot: this.slotFor(c) }, 0.42, 0.13);
        this.flick();
      });
    });
    this.later(1.15 + 4 * 0.17 + 0.1, () => this.dealHands());
  }
  private dealHands() {
    const { deal } = this.match;
    const first = deal.turn;
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? otherSide(first) : first;
      const card = deal.hands[side][i >> 1];
      const mine = side === this.mine;
      this.later(i * 0.13, () => {
        const k = i >> 1;
        (mine ? this.hand : this.fan)[k] = card;
        this.size.deck--;
        this.fly(card, mine ? { on: 'mine', i: k } : { on: 'theirs', i: k }, 0.5, 0.12);
        this.flick(mine ? 1 : 0.6);
      });
    }
    this.hold(6 * 0.13 + 0.5);
    this.wait = 0.5 + this.rnd() * 0.5;
  }
  private flick(gain = 1) {
    this.island.world.sound.play('card', { gain: 0.42 * gain, rate: 0.92 + Math.random() * 0.2 });
  }
  private slotFor(c: Card) {
    let i = this.slots.indexOf(null);
    if (i < 0) i = this.slots.length;
    this.slots[i] = c;
    return i;
  }

  /** Shows one move, whoever made it, and plays it in the rules. */
  private play(move: Move) {
    const by = this.who(this.match.deal.turn);
    const { match, done } = step(this.match, move);
    this.match = match;
    const { sound } = this.island.world;
    const from = by === 'me' ? this.hand : this.fan;
    const i = from.indexOf(move.card);
    if (i >= 0) from[i] = null;
    const go = by === 'me' ? 0.36 : 0.5;
    if (by === 'you') {
      this.reach.to = 1;
      this.cat?.pet.act('shake', true);
    }
    const over = move.take.length ? this.slots.indexOf(move.take[0]) : -1;
    const slot = move.take.length ? over : this.slotFor(move.card);
    this.spot(slot, 0.012, this.reach.at);
    this.table.localToWorld(this.reach.at);
    this.later(by === 'me' ? 0 : 0.16, () => {
      this.fly(move.card, move.take.length ? { on: 'over', slot } : { on: 'table', slot }, go, 0.12);
    });
    this.later(go + (by === 'me' ? 0 : 0.16), () => {
      this.reach.to = 0;
      sound.play(move.take.length ? 'slap' : 'card', { gain: move.take.length ? 0.7 : 0.5 });
      if (move.take.length && by === 'me') navigator.vibrate?.(done.chkobba ? [30, 40, 30, 40, 90] : 22);
      if (done.chkobba) this.sweep(by);
      else if (move.take.includes(LIVING) || (move.take.length && move.card === LIVING)) this.tell('living', by);
    });
    let t = go + 0.2;
    if (move.take.length) {
      t += done.chkobba ? 0.75 : 0.42;
      const all = [...move.take, move.card];
      all.forEach((c, k) =>
        this.later(t + k * 0.06, () => {
          const s = this.slots.indexOf(c);
          if (s >= 0) this.slots[s] = null;
          this.gather(c, by, done.chkobba && c === move.card);
          if (k < 3) this.flick(0.7);
        }),
      );
      t += all.length * 0.06 + 0.42;
      if (done.chkobba) t += 0.7;
    }
    if (done.swept) t = this.leftovers(done.swept, t + 0.25);
    if (done.dealt) {
      this.later(t + 0.15, () => this.dealHands());
      t += 0.2;
    }
    this.hold(t);
    this.wait = 0.75 + this.rnd() * 0.9;
    if (done.over) this.later(t + 0.5, () => this.total());
  }
  private leftovers(swept: NonNullable<Done['swept']>, t: number) {
    const to = this.who(swept.to);
    swept.cards.forEach((c, k) =>
      this.later(t + k * 0.09, () => {
        const s = this.slots.indexOf(c);
        if (s >= 0) this.slots[s] = null;
        this.gather(c, to);
        this.flick(0.6);
      }),
    );
    return t + swept.cards.length * 0.09 + 0.45;
  }
  private gather(c: Card, who: Who, mark = false) {
    if (mark) return this.fly(c, { on: 'mark', who, i: this.marks[who]++ }, 0.5, 0.14);
    this.fly(c, { on: 'pile', who }, 0.42, 0.1, () => {
      this.size[who]++;
      this.leaves[c].mesh.visible = false;
    });
  }
  private tell(kind: 'chkobba' | 'living', who: Who) {
    this.news = { id: ++this.ids, kind, who };
    if (kind === 'living') this.island.world.sound.play('sparkle', { gain: 0.5 });
  }
  private sweep(who: Who) {
    const { island } = this;
    const { sound } = island.world;
    this.tell('chkobba', who);
    sound.play('youyou', { gain: 0.42 });
    sound.play('applause', { gain: 0.3, delay: 0.25 });
    this.table.getWorldPosition(v);
    island.bits.burst({ kind: 'confetti', at: { x: v.x, y: v.y + 0.35, z: v.z }, n: 90, spread: 0.3, size: 0.02, speed: 1.35, life: 2.4 });
    if (who === 'you') {
      this.mood = { name: 'cheer', until: this.time + 2.2 };
      this.cat?.pet.act('happy', true);
    } else {
      this.mood = { name: 'oops', until: this.time + 2.0 };
      this.cat?.pet.act('groom', true);
    }
  }
  private total() {
    this.phase = 'count';
    this.countAt = this.time;
    this.island.world.sound.play('ding', { gain: 0.6 });
  }
  private end() {
    const won = this.match.winner === this.mine;
    this.phase = 'over';
    this.overAt = this.time;
    this.over = { won };
    const { sound } = this.island.world;
    if (this.alone && !this.instead) keep(won);
    sound.play(won ? 'solved' : 'gong', { gain: 0.55 });
    sound.play('applause', { gain: 0.4 });
    if (won) sound.play('youyou', { gain: 0.35, delay: 0.5 });
    this.mood = { name: won ? 'clap' : 'cheer', until: this.time + 4 };
    this.cat?.pet.act(won ? 'lie' : 'happy');
    this.island.bits.burst({ kind: 'confetti', at: this.above(0.9), n: 120, spread: 0.55, size: 0.035, speed: 1.5, life: 3.2 });
    navigator.vibrate?.(won ? [40, 40, 120] : 60);
  }

  // ─────────── cards in space
  private fly(c: Card, to: Place, len: number, arc: number, land: (() => void) | null = null) {
    const l = this.leaves[c];
    if (!l.mesh.visible) this.pose(l.at, c, l.mesh.position, l.mesh.quaternion, l.mesh.scale);
    l.from.p.copy(l.mesh.position);
    l.from.q.copy(l.mesh.quaternion);
    l.from.s = l.mesh.scale.x;
    l.at = to;
    l.t0 = this.time;
    l.len = len;
    l.arc = arc;
    l.land = land;
    l.mesh.visible = true;
  }
  /** A place on the table, in its own frame: x to my right, z towards me. */
  private spot(slot: number, y: number, out: Vector3) {
    const wide = this.wide;
    const [cols, rows] = [5, 2];
    const order = [1, 2, 3, 0, 4];
    const i = slot % (cols * rows);
    const pile = Math.floor(slot / (cols * rows));
    const col = order[i % cols];
    const far = i >= cols;
    // Away from the hand that covers a corner of a lying phone.
    const aside = this.island.world.input.hand === 'right' ? -0.1 : 0.1;
    const x = (col - (cols - 1) / 2) * (wide ? 0.153 : 0.1445) + (wide ? aside : 0) + pile * 0.022;
    const z = wide ? (far ? -0.112 : 0.096) : far ? -0.252 : -0.05;
    // Nobody lays cards down like a machine.
    return out.set(x + Math.sin(slot * 12.9) * 0.003, y + pile * 0.004, z + Math.sin(slot * 7.3) * 0.004 + pile * 0.02);
  }
  private readonly pileAt = (who: Who, out: Vector3) => {
    if (who === 'me') return this.wide ? out.set(-0.43, 0, 0.3) : out.set(0.3, 0, 0.36);
    return this.wide ? out.set(0.41, 0, -0.27) : out.set(0.25, 0, -0.42);
  };
  private readonly deckAt = (out: Vector3) => out.set(-0.04, 0, this.wide ? -0.38 : -0.42);

  /** Where a card lies, in the world. */
  private pose(at: Place, c: Card, p: Vector3, r: Quaternion, s: Vector3) {
    const { t } = CARD;
    s.setScalar(1);
    switch (at.on) {
      case 'deck':
        this.deckAt(p).y = this.size.deck * t + 0.001;
        turn(r, Math.PI / 2, Math.PI / 2);
        break;
      case 'table': {
        const up = this.lit(c) ? 0.022 : 0;
        this.spot(at.slot, t / 2 + 0.0006 + up, p);
        turn(r, -Math.PI / 2, Math.sin(at.slot * 5.7 + this.match.n) * 0.045);
        break;
      }
      case 'over':
        this.spot(at.slot, t * 1.5 + 0.003, p);
        p.x += 0.026;
        p.z += 0.034;
        turn(r, -Math.PI / 2, -0.13);
        break;
      case 'pile':
        this.pileAt(at.who, p).y = this.size[at.who] * t + 0.002;
        turn(r, Math.PI / 2, at.who === 'me' ? 0.1 : 0.06);
        break;
      case 'mark':
        this.pileAt(at.who, p);
        p.x += (0.05 + at.i * 0.016) * (at.who === 'me' ? 1 : -1);
        p.y = 0.0012 + at.i * 0.0018;
        p.z += at.i * 0.006;
        turn(r, -Math.PI / 2, Math.PI / 2 + 0.1);
        break;
      case 'theirs':
        this.held(at.i, p, r, s);
        return;
      case 'mine':
        this.shown(at.i, p, r, s);
        return;
    }
    this.table.localToWorld(p);
    r.premultiply(this.table.quaternion);
  }
  /** My cards lie before the camera, exactly under their buttons. */
  private shown(i: number, p: Vector3, r: Quaternion, s: Vector3) {
    const camera = this.island.camera as PerspectiveCamera;
    const room = this.room();
    const at = handOf(room)[i];
    const up = this.lifted === i ? 1 : 0;
    this.lifts[i] += (up - this.lifts[i]) * this.soft;
    const k = this.lifts[i];
    const d = 0.62 - 0.02 * k - 0.004 * i;
    const px = (2 * Math.tan((camera.fov * Math.PI) / 360) * d) / room.h;
    const dim = this.phase === 'play' ? 0 : 1;
    p.set((at.x - room.w / 2) * px, (room.h / 2 - at.y + at.h * (0.17 * k - 0.9 * dim)) * px, -d);
    turn(r, 0, 0, -at.tilt * (1 - k));
    s.setScalar(((at.h * px) / CARD.h) * (1 + 0.07 * k));
    camera.localToWorld(p);
    r.premultiply(camera.quaternion);
  }
  private lifts = [0, 0, 0];
  private soft = 1;
  /** Theirs: in the left hand, or standing on the table before the cat. */
  private held(i: number, p: Vector3, r: Quaternion, s: Vector3) {
    const k = i - 1;
    const f = this.fold;
    s.setScalar(0.74);
    // On the table, face down.
    v2.set(-k * 0.115, 0.002 + i * 0.0015, -0.5);
    turn(q, Math.PI / 2, Math.PI + k * 0.12);
    if (this.person) {
      this.person.hand('L', p);
      this.person.root.worldToLocal(p);
      p.x += k * 0.047 - 0.015;
      p.y += 0.052 - Math.abs(k) * 0.008;
      p.z += 0.02 + i * 0.004;
      this.person.root.localToWorld(p);
      turn(r, -0.3, 0, k * 0.2);
      r.premultiply(q2.setFromAxisAngle(Y, this.yaw));
      this.table.localToWorld(v2);
      p.lerp(v2, f);
      r.slerp(q.premultiply(this.table.quaternion), f);
      return;
    }
    p.set(-k * 0.062, 0.071 - Math.abs(k) * 0.006, -0.53 + i * 0.004);
    turn(r, -0.22, Math.PI, -k * 0.16);
    r.premultiply(this.table.quaternion);
    this.table.localToWorld(p);
  }
  private lit(c: Card) {
    return this.lifted !== null && !!this.options[this.pick]?.includes(c);
  }
  /** Over the other one's head. */
  private above(y: number) {
    this.table.localToWorld(v.set(0, y, -CARD_TABLE.chair));
    return { x: v.x, y: v.y, z: v.z };
  }

  update(dt: number, time: number) {
    this.time = time;
    this.soft = 1 - Math.exp(-dt * 16);
    const { world } = this.island;
    const { match, sound, link, input } = world;
    if (!this.began) {
      const since = match.startAt === null ? -99 : link.now() - match.startAt;
      const n = since < -90 ? 4 : clamp(Math.ceil(-since), 0, 4);
      if (n !== this.count) {
        if (n > 0 && n < 4) sound.play('tick', { gain: 0.6 });
        this.count = n;
      }
      if (since >= 0) this.fresh();
    }
    for (const e of this.events.filter((x) => x.at <= time)) {
      this.events.splice(this.events.indexOf(e), 1);
      e.run();
    }
    if (this.calm || this.phase === 'count') this.listen();
    if (this.calm && !this.myTurn && this.alone && !this.match.tally) {
      this.wait -= dt;
      if (this.wait <= 0) this.play(think(this.match.deal, this.instead ? 0.5 : this.skill, this.rnd));
    }
    // Nobody is stuck because one of us put the phone down.
    if (this.phase === 'count' && time - this.countAt > AUTO) this.goOn();
    this.steer(input);
    this.people(dt);
    this.lay(dt);
    this.show();
  }
  /** What came from the other phone, one thing after the other. */
  private listen() {
    while (this.inbox.length && (this.calm || this.phase === 'count')) {
      const p = this.inbox[0];
      if (p.k === 'deal') {
        if (p.d !== this.match.n) {
          this.inbox.shift();
          continue;
        }
        if (this.phase !== 'count') return;
        this.inbox.shift();
        this.fresh();
        return;
      }
      if (typeof p.d !== 'number' || p.d < this.match.n) {
        this.inbox.shift();
        continue;
      }
      // The next deal began over there: this one is still being counted here.
      if (p.d > this.match.n) return;
      this.inbox.shift();
      const move = { card: Number(p.c), take: Array.isArray(p.t) ? p.t.map(Number) : [] };
      if (this.phase === 'play' && this.match.deal.turn !== this.mine && p.i === this.moves && legal(this.match.deal, move)) {
        this.play(move);
        return;
      }
    }
  }
  private stickAt = 0;
  /** Keys and game controllers: left and right pick, the button plays. */
  private steer(input: Island['world']['input']) {
    if (this.phase === 'count' && (input.hit('use') || input.hit('jump'))) return this.goOn();
    if (this.phase !== 'play' || !this.began) return;
    const x = input.way.x;
    if (Math.abs(x) < 0.35) this.stickAt = 0;
    else if (this.time > this.stickAt) {
      this.stickAt = this.time + 0.32;
      const d = Math.sign(x);
      for (let i = this.lifted === null ? (d > 0 ? 0 : 2) : this.lifted + d; i >= 0 && i < 3; i += d)
        if (this.hand[i] !== null) {
          this.touch(i);
          break;
        }
    }
    if (input.hit('work') && this.options.length > 1) this.choose((this.pick + 1) % this.options.length);
    if (input.hit('use') || input.hit('jump')) this.confirm();
    if (input.hit('back')) this.drop();
  }

  // ─────────── the picture
  private people(dt: number) {
    const { island } = this;
    island.me.root.visible = false;
    const thinking = this.calm && this.match.deal.turn !== this.mine && !this.match.tally;
    const mood = this.mood && this.mood.until > this.time ? this.mood.name : null;
    this.reach.k += (this.reach.to - this.reach.k) * (1 - Math.exp(-dt * 13));
    this.fold += ((mood ? 1 : 0) - this.fold) * (1 - Math.exp(-dt * 9));
    const p = this.person;
    if (p) {
      const at = ahead(CAFE, CARD_TABLE.z, CARD_TABLE.x - this.s * CARD_TABLE.chair);
      const y = CAFE_BASE + CAFE_DECK.h;
      p.root.visible = true;
      p.root.position.set(at.x, y, at.z);
      p.root.rotation.set(0, this.yaw + Math.PI, 0);
      if (mood) p.act(SEATED[mood], { seat: PULL });
      else {
        p.act('cards', { seat: PULL });
        p.root.updateMatrixWorld();
        p.root.worldToLocal(v.copy(this.reach.at));
        p.tune({ at: [clamp(v.x, -0.4, 0.4), 0.8, Math.min(v.z, 0.72)], strength: this.reach.k });
      }
      // Eyes on the table while thinking, otherwise on me.
      const eyes = mood || (!thinking && Math.sin(this.time * 0.5) > -0.2) ? v2.copy(island.camera.position) : this.table.localToWorld(v2.set(Math.sin(this.time * 0.9) * 0.2, 0, 0.05));
      p.update(dt, { speed: 0, look: eyes, ground: () => y });
    }
    if (this.cat) {
      const { pet } = this.cat;
      if (!mood && this.reach.to === 0 && this.phase !== 'over' && this.reach.k < 0.1 && pet.doing !== 'sit') pet.act('sit');
      pet.update(dt, { speed: 0, look: thinking ? this.table.localToWorld(v2.set(Math.sin(this.time * 1.3) * 0.2, 0, 0)) : v2.copy(island.camera.position) });
    }
  }
  /** Every card goes to where it belongs. */
  private lay(dt: number) {
    const { engine } = this.island.world;
    // Cards are read in any light: part of their brightness is their own.
    const e = Math.max(0.2, engine.post.exposure);
    this.paper.emissiveIntensity = 0.54 / e;
    this.cloth.light(0.2 / e);
    this.paper.color.setScalar(0.3 / Math.max(1, e * 0.9));
    this.gold.color.setRGB(1.5 / e, 0.86 / e, 0.2 / e);
    this.gold.opacity = 0.7 + 0.3 * Math.sin(this.time * 5);
    for (const [name, m] of Object.entries(this.stacks) as [keyof ChkobbaMode['size'], Mesh][]) {
      const n = this.size[name];
      m.visible = n > 0;
      if (name === 'deck') {
        this.deckAt(m.position);
        turn(m.quaternion, Math.PI / 2, Math.PI / 2);
      } else {
        this.pileAt(name, m.position);
        turn(m.quaternion, Math.PI / 2, name === 'me' ? 0.1 : 0.06);
      }
      m.scale.set(1, 1, Math.max(1, n));
      m.position.y = (n * CARD.t) / 2 + 0.0004;
    }
    const lit = this.lifted === null ? [] : (this.options[this.pick] ?? []);
    this.rings.forEach((r, i) => {
      const slot = lit[i] === undefined ? -1 : this.slots.indexOf(lit[i]);
      r.visible = slot >= 0;
      if (slot < 0) return;
      this.spot(slot, 0.0165, r.position);
      turn(r.quaternion, -Math.PI / 2, Math.sin(slot * 5.7 + this.match.n) * 0.045);
    });
    void dt;
  }
  /** After the camera moved: my own cards hang from it. */
  private settle() {
    for (let c = 0; c < this.leaves.length; c++) {
      const l = this.leaves[c];
      if (!l.mesh.visible) continue;
      const k = l.len ? clamp((this.time - l.t0) / l.len, 0, 1) : 1;
      const { position: p, quaternion: r, scale: s } = l.mesh;
      if (k < 1) {
        this.pose(l.at, c, v, this.aim, this.big);
        const g = ease(k);
        p.lerpVectors(l.from.p, v, g);
        p.y += Math.sin(k * Math.PI) * l.arc;
        r.slerpQuaternions(l.from.q, this.aim, smooth(k, 0.05, 0.9));
        s.setScalar(l.from.s + (this.big.x - l.from.s) * g);
        continue;
      }
      if (l.land) {
        const f = l.land;
        l.land = null;
        f();
      }
      // Lifted cards rise softly.
      if (l.at.on === 'table') {
        this.pose(l.at, c, v, r, s);
        p.lerp(v, this.soft);
      } else this.pose(l.at, c, p, r, s);
      l.mesh.castShadow = l.at.on !== 'mine';
    }
  }
  private readonly aim = new Quaternion();
  private readonly big = new Vector3();

  /** From my chair, over my cards, to the one across the table. */
  camera(dt: number): boolean {
    const { island } = this;
    const camera = island.camera as PerspectiveCamera;
    const room = this.room();
    const wide = isWide(room);
    const { still } = island.world.setup;
    if (!this.startCam) this.startCam = { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov };
    this.flew = still ? 1 : Math.min(1, this.flew + dt / 1.7);
    const k = ease(this.flew);
    const away = room.hand === 'right' ? 1 : -1;
    const sway = still ? 0 : Math.sin(this.time * 0.31) * 0.012;
    const over = this.phase === 'over' ? smooth(this.time - this.overAt, 0, 1.4) : 0;
    // A person sits higher than a cat.
    const tall = !!this.person;
    const [eye, to, fov] = wide
      ? [v.set(sway, 0.84 - over * 0.24, 0.92), v2.set(away * 0.2, tall ? 0.19 + over * 0.2 : 0.1 + over * 0.26, -0.2 - over * 0.5), clamp(53 - (camera.aspect - 1.7) * 3, 49, 57)]
      : [v.set(sway, 1.0 - over * 0.3, 0.93), v2.set(0, tall ? 0.23 + over * 0.2 : 0.09 + over * 0.32, -0.32 - over * 0.4), clamp(61 + (0.5 - camera.aspect) * 60, 56, 70)];
    this.table.localToWorld(eye);
    this.table.localToWorld(to);
    camera.position.lerpVectors(this.startCam.p, eye, k);
    camera.lookAt(to);
    if (k < 1) camera.quaternion.slerpQuaternions(this.startCam.q, q.copy(camera.quaternion), k);
    const f = this.startCam.fov + (fov - this.startCam.fov) * k;
    if (Math.abs(camera.fov - f) > 0.01) {
      camera.fov = f;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    island.follow.at.copy(this.table.position);
    island.tag.on = false;
    this.settle();
    return true;
  }

  private two<T>(f: (side: Side) => T): Two<T> {
    return { me: f(this.mine), you: f(otherSide(this.mine)) };
  }
  private told(t: Tally | null): CardsHud['tally'] {
    if (!t) return null;
    const w = (s: Side | null) => (s === null ? null : this.who(s));
    return {
      cards: this.two((s) => t.cards[s]),
      dinari: this.two((s) => t.dinari[s]),
      sevens: this.two((s) => t.sevens[s]),
      chkobba: this.two((s) => t.chkobba[s]),
      points: this.two((s) => t.points[s]),
      karta: w(t.karta),
      dinar: w(t.dinar),
      bermila: w(t.bermila),
      living: w(t.living),
    };
  }
  private show() {
    const { match } = this;
    const { deal } = match;
    const counting = this.phase !== 'play';
    const next: CardsHud = {
      count: this.began ? 0 : this.count,
      phase: this.phase,
      rival: this.rival === 'mochi' ? 'mochi' : 'you',
      instead: this.instead,
      goal: match.goal,
      deal: match.n,
      points: this.two((s) => match.points[s] - (match.tally && !counting ? match.tally.points[s] : 0)),
      taken: { me: this.size.me + this.marks.me, you: this.size.you + this.marks.you },
      sweeps: this.two((s) => deal.chkobba[s]),
      turn: !this.calm || match.tally ? null : this.who(deal.turn),
      hand: [...this.hand],
      lifted: this.lifted,
      options: this.options,
      pick: this.pick,
      left: this.size.deck,
      news: this.news,
      said: this.said,
      tally: counting ? this.told(match.tally) : null,
      last: match.winner !== null,
      over: this.phase === 'over' && this.time - this.overAt > 1.8 ? this.over : null,
    };
    const key = JSON.stringify(next);
    if (key === this.key) return;
    this.key = key;
    this.island.world.hud.setState({ game: next });
  }
  /** For trying things out: plays a sensible card for me. */
  drive() {
    if (!this.myTurn) return false;
    const move = think(this.match.deal, 0.8, this.rnd);
    this.touch(this.hand.indexOf(move.card));
    this.pick = Math.max(
      0,
      this.options.findIndex((o) => o.length === move.take.length && o.every((c) => move.take.includes(c))),
    );
    return true;
  }

  dispose() {
    const { island } = this;
    const { world, scene } = island;
    this.person?.act(null);
    if (this.cat) {
      scene.remove(this.cat.seat);
      this.cat.seat.traverse((o) => {
        if (o instanceof Mesh && !('isSkinnedMesh' in o)) o.geometry.dispose();
      });
      this.cat.pet.dispose();
    }
    scene.remove(this.table);
    for (const l of this.leaves) {
      scene.remove(l.mesh);
      l.mesh.geometry.dispose();
    }
    for (const m of [...Object.values(this.stacks), ...this.rings]) m.geometry.dispose();
    this.paper.dispose();
    this.gold.dispose();
    this.atlas.dispose();
    this.cloth.dispose();
    world.input.steers = true;
    island.me.root.visible = true;
    if (island.you && world.link.here) island.you.root.visible = true;
    island.arrive();
  }
}

/** The red felt cap of Tunis, with its black tassel. */
function chechia(paint: MeshStandardMaterial, size: number) {
  const g = new Group();
  const cap = new Mesh(
    dress(
      new LatheGeometry(
        [
          [0.047, 0],
          [0.049, 0.004],
          [0.047, 0.03],
          [0.041, 0.041],
          [0.02, 0.045],
          [0, 0.0455],
        ].map(([r, y]) => new Vector2(r, y)),
        28,
      ),
      { layer: 'felt', tint: '#b3202b', size: 0.4 },
    ),
    paint,
  );
  const stem = new Mesh(dress(new CylinderGeometry(0.0022, 0.0022, 0.05, 6), { layer: 'felt', tint: '#15182a', size: 0.2 }), paint);
  stem.position.set(0.024, 0.045, 0);
  stem.rotation.z = Math.PI / 2 - 0.15;
  const tassel = new Mesh(dress(new CylinderGeometry(0.0045, 0.0085, 0.034, 9), { layer: 'felt', tint: '#15182a', size: 0.2 }), paint);
  tassel.position.set(0.053, 0.024, 0);
  for (const m of [cap, stem, tassel]) {
    m.castShadow = true;
    g.add(m);
  }
  g.position.set(0, 0.106 * size, 0.0);
  g.rotation.set(-0.12, 0, 0.12);
  g.scale.setScalar(size * 1.08);
  return g;
}
