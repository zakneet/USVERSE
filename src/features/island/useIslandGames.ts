import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useRef, useState } from 'react';
import { playCue } from '@/features/games/sound';
import { catches, COUNTDOWN, FIND_REACH, HIDE_SECONDS, makeShower, play, scoreOf, SEEK_SECONDS, SHOWER_SECONDS, type GameMessage, type Play, type Star } from './games';
import { dist, freePoint, random, type Point } from './model';
import type { IslandWorld } from './world';

const BEST_KEY = 'usverse.island.best';
type Best = { duo: number; solo: number };
const seconds = () => performance.now() / 1000;
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Runs the island's games on this phone and tells the other one about each step. */
export function useIslandGames({
  world,
  blocks,
  userId,
  partnerId,
  send,
  onCatch,
}: {
  world: IslandWorld;
  blocks: readonly (Point & { r: number })[];
  userId: string;
  partnerId: string | null;
  send: (m: GameMessage) => void;
  onCatch: (s: Star) => void;
}) {
  const [game, setGame] = useState<Play>({ kind: 'none' });
  const live = useRef<Play>(game);
  const [now, setNow] = useState(seconds);
  const [best, setBest] = useState<Best>({ duo: 0, solo: 0 });
  const [record, setRecord] = useState(false);
  useEffect(() => {
    void AsyncStorage.getItem(BEST_KEY).then((v) => {
      try {
        const b = JSON.parse(v ?? '{}') as Partial<Best>;
        setBest({ duo: Number(b.duo) || 0, solo: Number(b.solo) || 0 });
      } catch {
        // an unreadable score starts again from zero
      }
    });
  }, []);

  const seed = game.kind === 'stars' ? game.seed : null;
  const duo = game.kind === 'stars' && game.duo;
  // The seed carries everything: both phones make the same shower (`blocks` only grows with our level).
  const stars = useMemo(() => (seed === null ? [] : makeShower(seed, duo, blocks)), [seed, duo, blocks]);
  const starsRef = useRef(stars);
  starsRef.current = stars;

  const apply = (m: GameMessage) => {
    const before = live.current;
    const after = play(before, m, seconds());
    if (after === before) return false;
    live.current = after;
    setGame(after);
    setNow(seconds());
    if (m.g === 'catch') {
      const s = starsRef.current.find((x) => x.i === m.i);
      if (s) onCatch(s);
    }
    if (m.g === 'stars' || m.g === 'hunt') setRecord(false);
    if (m.g === 'found') playCue('win');
    return true;
  };
  const both = (m: GameMessage) => {
    if (apply(m)) send(m);
  };

  const starTime = () => (live.current.kind === 'stars' ? seconds() - live.current.since - COUNTDOWN : 0);

  /** Called every frame: am I catching something? */
  const frame = () => {
    const g = live.current;
    if (g.kind !== 'stars') return;
    const t = starTime();
    if (t < 0 || t > SHOWER_SECONDS) return;
    for (const i of catches(starsRef.current, g.caught, t, world.me, world.partnerHere ? world.partner : null)) both({ g: 'catch', id: g.id, i });
  };

  // The clock on screen, and what happens when time runs out.
  const running = (game.kind === 'stars' && now - game.since < COUNTDOWN + SHOWER_SECONDS + 1) || (game.kind === 'hunt' && (game.phase === 'hide' || game.phase === 'seek'));
  const id = game.kind === 'none' ? null : game.id;
  const step = useRef(() => undefined as void);
  step.current = () => {
    const t = seconds();
    setNow(t);
    const g = live.current;
    if (g.kind !== 'hunt') return;
    if (g.phase === 'hide' && g.hider === userId && t - g.since > HIDE_SECONDS) hide('');
    // Whoever is looking decides that time is up.
    else if (g.phase === 'seek' && g.hider !== userId && t - g.since > SEEK_SECONDS) both({ g: 'missed', id: g.id });
  };
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => step.current(), 200);
    return () => clearInterval(timer);
  }, [running, id]);

  const over = game.kind === 'stars' && now - game.since >= COUNTDOWN + SHOWER_SECONDS;
  const score = game.kind === 'stars' ? scoreOf(stars, game.caught) : 0;
  useEffect(() => {
    if (!over || !id) return;
    playCue('win');
    const key = duo ? 'duo' : 'solo';
    setBest((b) => {
      if (score <= b[key]) return b;
      setRecord(true);
      const next = { ...b, [key]: score };
      void AsyncStorage.setItem(BEST_KEY, JSON.stringify(next));
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, id]);

  function hide(note: string) {
    const g = live.current;
    if (g.kind !== 'hunt' || g.phase !== 'hide') return;
    const { x, z } = world.me;
    // Back to the path before their eyes open: standing next to the gift would give it away.
    world.start();
    both({ g: 'hidden', id: g.id, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, note: note.trim() });
  }

  return {
    game,
    stars,
    score,
    best: duo ? best.duo : best.solo,
    record,
    over,
    /** Seconds since the shower began; negative during the countdown. */
    time: game.kind === 'stars' ? now - game.since - COUNTDOWN : 0,
    left:
      game.kind === 'stars'
        ? Math.max(0, Math.ceil(SHOWER_SECONDS + COUNTDOWN - (now - game.since)))
        : game.kind === 'hunt'
          ? Math.max(0, Math.ceil((game.phase === 'hide' ? HIDE_SECONDS : SEEK_SECONDS) - (now - game.since)))
          : 0,
    starTime,
    frame,
    receive: (m: GameMessage) => void apply(m),
    startStars: () => both({ g: 'stars', id: newId(), seed: Math.floor(Math.random() * 1e9), duo: world.partnerHere }),
    /** Alone, the island hides the gift. */
    startHunt: (iHide: boolean) => {
      const huntId = newId();
      if (!world.partnerHere || !partnerId) {
        apply({ g: 'hunt', id: huntId, hider: null });
        const rnd = random(Math.floor(Math.random() * 1e9));
        let p = freePoint(rnd, blocks);
        for (let i = 0; i < 20 && dist(p, world.me) < 7; i++) p = freePoint(rnd, blocks);
        apply({ g: 'hidden', id: huntId, ...p, note: '' });
      } else both({ g: 'hunt', id: huntId, hider: iHide ? userId : partnerId });
    },
    hide,
    /** Opens the ground here; true when the gift was there. */
    dig: () => {
      const g = live.current;
      if (g.kind !== 'hunt' || g.phase !== 'seek' || !g.spot || dist(world.me, g.spot) > FIND_REACH) return false;
      both({ g: 'found', id: g.id, took: Math.round(seconds() - g.since) });
      return true;
    },
    stop: () => {
      const g = live.current;
      if (g.kind !== 'none') both({ g: 'stop', id: g.id });
    },
    /** Closes the result on this phone only. */
    close: () => {
      const g = live.current;
      if (g.kind !== 'none') apply({ g: 'stop', id: g.id });
    },
  };
}
