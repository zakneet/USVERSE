import type { StoreApi } from 'zustand/vanilla';
import type { UnlockKey } from '@/features/universe/progress';
import { Sound } from './audio/sound';
import { Engine, type Level } from './engine/engine';
import { allFiles } from './engine/files';
import { tidy } from './engine/store';
import { furMaterial, SHELLS } from './engine/fur';
import { type ModelSet, models } from './engine/models';
import type { Tier } from './engine/quality';
import { surfaceMaterial } from './engine/surfaces';
import { type Air, createHud, type Game, type Hud, type Session } from './hud';
import { Input } from './input';
import { Island } from './levels/island';
import { Match } from './match';
import type { Packet } from './net/flow';
import { Link } from './net/link';
import type { Margins, View } from './front/view';
import { type Look, lookOf, type Who } from './people/look';
import { Person } from './people/person';
import { Pet, type PetLook } from './people/pet';
import type { Material } from 'three';
import type { Picture } from '@/lib/picture';

/** A shared place of ours, standing on the island. */
export type Place = { id: string; title: string; emoji: string; tint: string; cover: string | null; day?: string | null; where?: string | null; photos?: number };
export type Setup = {
  canvas: HTMLCanvasElement;
  /** Where fingers land. */
  touch: HTMLElement;
  couple: string;
  me: { id: string; name: string; who: Who };
  you: { id: string; name: string; who: Who } | null;
  has: ReadonlySet<UnlockKey>;
  places: Place[];
  /** How many days we have been together; null when we have not said since when. */
  days: number | null;
  /** Fewer movements of the camera, for those who asked their device for it. */
  still: boolean;
  air: Air;
  tier?: Tier;
  picture?: Picture;
};

/** A place with a game in it, opened on top of the island. */
export interface Room extends Level {
  /** Has a sky of its own that follows the one outside. */
  setAir?(air: Air): void;
  hear?(p: Packet): void;
  /** My partner came or left. */
  here?(v: boolean): void;
}

/** The whole 3D world on this device: picture, sound, controls, and the line to the other one. */
export class World {
  readonly engine: Engine;
  readonly sound = new Sound();
  readonly input: Input;
  readonly link: Link;
  readonly match: Match;
  readonly hud: StoreApi<Hud> = createHud();
  readonly looks: { me: Look; you: Look | null };
  people!: ModelSet;
  animals!: ModelSet;
  skin!: Material;
  fur!: Material;
  island: Island | null = null;
  private room: Room | null = null;
  private veil = 1;
  private veilTo = 1;
  private gone = false;
  /** What the screen on top wants to see; null to walk about. */
  private view: View | null = null;
  private fly = false;
  /** What the buttons and the menu of that screen cover. */
  margins: Margins = { bottom: 150, left: 0, right: 0 };
  private opening = 0;

  constructor(readonly setup: Setup) {
    this.engine = new Engine(setup.canvas, setup.tier, setup.picture);
    this.input = new Input(setup.touch);
    this.looks = { me: lookOf(setup.me.who), you: setup.you ? lookOf(setup.you.who) : null };
    this.link = new Link(setup.couple, setup.me.id, setup.you?.id ?? null);
    this.match = new Match({
      hud: this.hud,
      send: (p) => this.link.send(p),
      here: () => this.link.here,
      leads: this.link.leads,
      now: () => this.link.now(),
      open: (s) => void this.open(s),
      close: () => void this.home(),
    });
    this.hud.setState({ air: setup.air, by: this.input.by });
    this.input.onTouch = () => {
      this.aloud(() => this.sound.wake());
      const { by } = this.input;
      if (this.hud.getState().by !== by) this.hud.setState({ by });
    };
    this.link.on((p) => {
      if (p.k === 'air') this.sky(p as unknown as Air);
      else if (p.k === 'swap') {
        if (typeof p.n === 'number') this.hud.setState({ swaps: Math.max(this.hud.getState().swaps, Math.min(99, p.n)) });
      } else if (['ask', 'yes', 'no', 'ready', 'go', 'more', 'end'].includes(p.k)) this.match.hear(p);
      else if (this.room?.hear) this.room.hear(p);
      else this.island?.hear(p);
    });
    this.link.onHere = (here) => {
      this.hud.setState(here ? { here } : { here, elsewhere: null });
      const { wish } = this.hud.getState();
      if (here && wish) {
        this.hud.setState({ wish: null });
        this.match.invite(wish.game, wish.opts);
      }
      if (here) {
        // The one who keeps the time also shares the weather.
        if (this.link.leads) this.link.send({ k: 'air', ...this.hud.getState().air });
        if (!this.room) this.sound.play('invite', { gain: 0.5 });
      } else this.match.alone();
      this.island?.partner(here);
      this.room?.here?.(here);
    };
    this.engine.onFrame = (dt) => this.before(dt);
    this.engine.onDrawn = () => this.input.done();
  }

  /** Loads what is always needed, then the island. */
  async start() {
    const parts = { people: 0, island: 0 };
    const show = () => this.hud.setState({ loading: Math.min(0.99, parts.people * 0.15 + parts.island * 0.85) });
    void this.sound.load();
    try {
      const { detail, tier } = this.engine.quality;
      const people = Promise.all([models('people', detail), models('pets', detail)]).then((m) => {
        parts.people = 1;
        show();
        return m;
      });
      const island = await Island.load(this, (v) => {
        parts.island = v;
        show();
      });
      [this.people, this.animals] = await people;
      this.skin = surfaceMaterial(this.engine.surfaces, { person: true });
      this.fur = furMaterial(this.engine.surfaces, SHELLS[tier]);
      if (this.gone) return island.dispose();
      island.settle();
      this.island = island;
      this.engine.open(island);
      if (this.view) island.stage(this.view);
      await this.engine.warm(island);
      if (this.gone) return;
      // The wishes may have changed while everything was on its way.
      if (this.view) island.stage(this.view, this.fly ? 'fly' : 'cut');
      else {
        island.stage(null);
        void this.link.start();
      }
      this.hud.setState({ loading: null });
      // Behind a screen the picture comes in softly by itself.
      if (this.view) this.veil = 0;
      this.veilTo = 0;
      this.engine.start();
      setTimeout(() => void tidy(allFiles()).catch(() => undefined), 8000);
    } catch (e) {
      if (!this.gone) {
        console.error(e);
        this.hud.setState({ failed: true });
      }
    }
  }

  /**
   * What the screen on top shows: a view of the island behind it, or, with null,
   * the island one walks on. Only then does the other one learn that I am here.
   */
  show(view: View | null, how: 'cut' | 'glide' | 'fly' = 'cut') {
    const was = this.view;
    this.view = view;
    this.fly = how === 'fly';
    const { island } = this;
    if (view) this.link.stop();
    if (!island || this.hud.getState().loading !== null) return;
    if (view) {
      if (!was) this.clear();
      const glides = how === 'glide' && !!was && was.at !== 'place' && view.at !== 'place';
      island.stage(view, how === 'fly' ? 'fly' : glides ? 'glide' : 'cut');
      // From one place to another through a moment of dark.
      if (!glides) this.veil = 1;
      this.veilTo = 0;
      return;
    }
    if (!was) return;
    this.veil = 1;
    this.veilTo = 0;
    island.stage(null);
    this.hud.setState({ front: null });
    void this.link.start();
  }
  /** No screen shows the world: nothing is drawn, and the line is down. */
  sleep() {
    this.engine.paused = true;
    this.sound.rest(true);
    this.link.stop();
  }
  wake() {
    this.engine.paused = false;
    this.sound.rest(document.hidden);
    // Hours may have passed since: the sky outside has moved on.
    this.island?.turnSky();
    if (!this.view && this.island && this.hud.getState().loading === null) void this.link.start();
  }
  /** Ends whatever was going on, at once: the screen that showed it is gone. */
  private clear() {
    const { island } = this;
    this.opening++;
    this.match.startAt = null;
    this.shut();
    void island?.play(null);
    island?.tryPet(null);
    if (this.hud.getState().gaze !== null) island?.gazeAt(null);
    this.hud.setState({ session: null, invite: null, wish: null, waiting: false, game: null, place: 'island', here: false, elsewhere: null, moved: false });
  }
  /** Asks for a game as soon as we are both here. */
  wish(game: Game, opts: Record<string, unknown>) {
    if (this.link.here) this.match.invite(game, opts);
    else this.hud.setState({ wish: { game, opts } });
  }

  /** A device that cannot play sounds still plays the game. */
  private aloud(f: () => void) {
    if (this.mute) return;
    try {
      f();
    } catch (e) {
      this.mute = true;
      console.warn(e);
    }
  }
  private mute = false;

  person(look: Look, seed: number) {
    return new Person(this.people, look, this.skin, seed);
  }
  pet(look: PetLook, seed = 0) {
    return new Pet(this.animals, look, this.skin, this.fur, SHELLS[this.engine.quality.tier], seed);
  }
  get level(): Level | null {
    return this.room ?? this.island;
  }
  /** Fades to dark and back around a change of place. */
  private async through(change: () => Promise<void> | void) {
    const turn = ++this.opening;
    this.veilTo = 1;
    await new Promise((r) => setTimeout(r, 420));
    if (this.gone || turn !== this.opening) return;
    try {
      await change();
    } finally {
      if (turn === this.opening) this.veilTo = 0;
    }
  }

  /** Opens a game; those of the island are played where they stand. */
  private async open(s: Session) {
    const { island } = this;
    if (!island) return;
    this.sound.play('ok', { gain: 0.6 });
    await this.through(async () => {
      this.shut();
      await island.play(s);
    });
  }
  private async home() {
    await this.through(() => {
      this.shut();
      this.island?.play(null);
      if (this.island) this.engine.open(this.island);
      this.hud.setState({ place: 'island' });
    });
  }
  /** Through the door of our own house. */
  async visit(load: () => Promise<Room>) {
    if (this.room || this.hud.getState().session) return;
    this.sound.play('lever', { gain: 0.4 });
    await this.through(async () => {
      const room = await load();
      // A game may have begun meanwhile.
      if (this.gone || this.room || this.hud.getState().session) return room.dispose();
      this.enter(room, 'home');
    });
  }
  /** Back out, in front of the house. */
  async outside() {
    await this.through(() => {
      if (this.hud.getState().place !== 'home') return;
      this.shut();
      this.hud.setState({ place: 'island' });
      this.island?.atDoor();
    });
  }
  /** Shows a room in place of the island. */
  enter(room: Room, place: Hud['place']) {
    this.shut();
    this.room = room;
    this.engine.open(room);
    this.hud.setState({ place });
  }
  private shut() {
    const r = this.room;
    this.room = null;
    if (!r) return;
    if (this.island) this.engine.open(this.island);
    r.dispose();
  }

  private before(dt: number) {
    this.input.read();
    const l = this.level;
    if (l) {
      const m = l.camera.matrixWorld.elements;
      this.aloud(() => this.sound.update(l.camera.position, { x: m[0], y: m[1], z: m[2] }));
    }
    if (this.veil !== this.veilTo) {
      const step = dt / 0.4;
      this.veil = this.veilTo > this.veil ? Math.min(this.veilTo, this.veil + step) : Math.max(this.veilTo, this.veil - step);
      this.engine.post.fade = this.veil * this.veil * (3 - 2 * this.veil);
    }
    const { direct } = this.link;
    if (direct !== this.hud.getState().direct) this.hud.setState({ direct });
  }

  /** Another prize, on both phones. */
  swap() {
    const swaps = this.hud.getState().swaps + 1;
    this.hud.setState({ swaps });
    if (this.hud.getState().session?.duo) this.link.send({ k: 'swap', n: swaps });
    this.sound.play('swish', { gain: 0.4 });
  }

  /** Changes sky, season or weather, for both when we are together. */
  /** What day and time it is here. */
  date = () => new Date();
  setAir(air: Partial<Air>) {
    const next = { ...this.hud.getState().air, ...air };
    this.sky(next);
    this.link.send({ k: 'air', ...next });
    return next;
  }
  private sky(air: Air) {
    this.island?.setAir(air, false);
    this.room?.setAir?.(this.hud.getState().air);
  }

  dispose() {
    this.gone = true;
    this.link.close();
    this.shut();
    this.input.dispose();
    this.sound.dispose();
    this.engine.dispose();
  }
}
