import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { Engine } from './engine/engine';
import type { StandProps } from './front/stand';
import { Portrait } from './people/portrait';
import { releaseWorld } from './release';

/** Somebody's avatar as it stands in our world, turned with a finger. */
export function AvatarStand({ who, cheer, label, onState }: StandProps) {
  const box = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState<{ engine: Engine; level: Portrait } | null>(null);
  const still = useReducedMotion();
  const key = JSON.stringify(who);
  const latest = useRef(who);
  latest.current = who;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let engine: Engine | null = null;
    const watch = new ResizeObserver(() => el.clientWidth && engine?.resize(el.clientWidth, el.clientHeight));
    // A phone has no room for the island and this at once.
    releaseWorld();
    void (async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
        canvas.setAttribute('aria-hidden', 'true');
        engine = new Engine(canvas);
        const level = await Portrait.open(engine);
        if (gone) return level.dispose();
        level.show(latest.current);
        engine.open(level);
        engine.resize(el.clientWidth, el.clientHeight);
        await engine.warm(level);
        if (gone) return;
        engine.calm = true;
        engine.frame(1 / 60);
        el.append(canvas);
        engine.start();
        watch.observe(el);
        if (__DEV__) Object.assign(globalThis, { stand: { engine, level } });
        setOn({ engine, level });
        onState('there');
      } catch {
        if (!gone) onState('off');
      }
    })();
    return () => {
      gone = true;
      watch.disconnect();
      engine?.canvas.remove();
      engine?.dispose();
    };
  }, [onState]);

  // Dressing somebody takes a moment: quick changes wait for the next picture.
  const shown = useRef(key);
  useEffect(() => {
    if (!on || shown.current === key) return;
    const id = requestAnimationFrame(() => {
      shown.current = key;
      on.level.show(latest.current);
    });
    return () => cancelAnimationFrame(id);
  }, [on, key]);

  const glad = useRef(cheer);
  useEffect(() => {
    if (!on || cheer === glad.current) return;
    glad.current = cheer;
    if (!still) on.level.play('wave', 2.2);
  }, [on, cheer, still]);

  return (
    <div
      ref={box}
      role="img"
      aria-label={label}
      style={{ position: 'absolute', inset: 0, touchAction: 'pan-y', cursor: 'grab' }}
      onPointerDown={(e) => {
        if (!on) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        on.level.held = true;
      }}
      onPointerMove={(e) => {
        if (on?.level.held) on.level.turn = Math.max(-2.6, Math.min(2.6, on.level.turn + e.movementX * 0.012));
      }}
      onPointerUp={() => on && (on.level.held = false)}
      onPointerCancel={() => on && (on.level.held = false)}
    />
  );
}
