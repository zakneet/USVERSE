import { ChevronDown, Volume2, VolumeX } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Switch, View } from 'react-native';
import { Button, Chip, Segmented, Sheet, Sticker, Surface, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { useGameSounds } from '@/features/games/sound';
import { canFill, isTouch } from '@/lib/fullscreen';
import { usePad } from '@/lib/pad';
import { PICTURES, usePicture } from '@/lib/picture';
import type { Air, Game } from '../hud';
import { CAFE, CAMPFIRE, DOCK, EASEL, HOUSE, LOVE_TREE, PET_HOME, PIZZERIA, PLAZA, STAGE, TOWER, ahead, facing, type Point } from '../island/map';
import type { World } from '../world';
import { useHud } from './glass';
import type { Opts } from '../kitchen/Options';
import type { Level } from '@/features/games/model';
import { PLAYABLE, type Playable } from './games';
import { StakePicker } from './stake';

/** All games in one list, or the one whose door I stand at. */
export function GamesSheet({ world, open, only, onClose, partner }: { world: World; open: boolean; only: Game | null; onClose: () => void; partner: string }) {
  const { t } = useTranslation();
  const here = useHud(world, (h) => h.here);
  const shown = only ? PLAYABLE.filter((g) => g.game === only) : PLAYABLE;
  return (
    <Sheet open={open} onClose={onClose} title={t('world.games')}>
      {shown.map((g) => (
        <GameCard
          key={g.game}
          play={g}
          here={here}
          partner={partner}
          wide={shown.length === 1}
          onDuo={(o) => (onClose(), world.match.invite(g.game, o))}
          onSolo={(o) => (onClose(), world.match.solo(g.game, o))}
        />
      ))}
    </Sheet>
  );
}

/** A game: what it is, its choices once it is opened, and with whom. */
export function GameCard({ play, here, partner, wide, onDuo, onSolo }: { play: Playable; here: boolean; partner: string; wide?: boolean; onDuo: (o: Opts) => void; onSolo: (o: Opts) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { game, emoji, solo, Options, stake } = play;
  const [opts, setOpts] = useState<Opts>(() => play.opts?.() ?? {});
  const [more, setMore] = useState(!!wide);
  const [level, setLevel] = useState<Level>('easy');
  const opens = !!Options || (!!stake && here);
  return (
    <Surface style={{ gap: space[3] }}>
      <Tap accessibilityLabel={t(`world.game.${game}.name`)} accessibilityState={opens ? { expanded: more } : undefined} onPress={() => setMore(!more)} testID={`game-${game}`}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <Sticker emoji={emoji} size={44} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="subhead">{t(`world.game.${game}.name`)}</Text>
            <Text variant="body" tone="muted">
              {t(`world.game.${game}.about`)}
            </Text>
          </View>
          {opens ? <ChevronDown size={20} color={colors.textMuted} style={{ transform: [{ rotate: more ? '180deg' : '0deg' }] }} /> : null}
        </View>
      </Tap>
      {Options && more ? <Options value={opts} onChange={setOpts} /> : null}
      {stake && here && more ? <StakePicker value={level} onChange={setLevel} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {here ? <Button size="sm" label={t('world.playWith', { name: partner })} onPress={() => onDuo(stake ? { ...opts, stake: level } : opts)} testID={`duo-${game}`} /> : null}
        {solo ? <Button size="sm" variant={here ? 'secondary' : 'primary'} label={t('world.playSolo')} onPress={() => onSolo(opts)} testID={`solo-${game}`} /> : null}
        {!here && !solo ? (
          <Text variant="caption" tone="muted">
            {t('world.needsTwo', { name: partner })}
          </Text>
        ) : null}
      </View>
    </Surface>
  );
}

const SKIES = ['golden', 'day', 'dusk', 'night', 'real'] as const;
const SEASONS = ['auto', 'spring', 'summer', 'autumn', 'winter'] as const;
const WEATHERS = ['clear', 'rain', 'snow'] as const;
const FACE = { golden: '🌅', day: '☀️', dusk: '🌆', night: '🌙', real: '🕰️', auto: '📅', spring: '🌸', summer: '🌻', autumn: '🍂', winter: '⛄', clear: '🌤️', rain: '🌧️', snow: '❄️' } as const;

/** Sky, season, weather and sound. */
export function AirSheet({ world, open, onClose, onAir }: { world: World; open: boolean; onClose: () => void; onAir: (a: Air) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const air = useHud(world, (h) => h.air);
  const here = useHud(world, (h) => h.here);
  const sounds = useGameSounds();
  const row = <K extends keyof Air>(k: K, all: readonly Air[K][]) => (
    <View style={{ gap: space[2] }}>
      <Text variant="label" tone="muted">
        {t(`world.air.${k as string}`)}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {all.map((v) => (
          <Chip key={v} label={`${FACE[v]} ${t(`world.air.${v as string}`)}`} selected={air[k] === v} onPress={() => onAir(world.setAir({ [k]: v } as Partial<Air>))} />
        ))}
      </View>
    </View>
  );
  return (
    <Sheet open={open} onClose={onClose} title={t('world.air.title')}>
      {row('sky', SKIES)}
      {row('season', SEASONS)}
      {row('weather', WEATHERS)}
      {here ? (
        <Text variant="caption" tone="muted">
          {t('world.air.shared')}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        {sounds.on ? <Volume2 size={20} color={colors.text} /> : <VolumeX size={20} color={colors.text} />}
        <Text variant="body" style={{ flex: 1 }}>
          {t('world.sounds')}
        </Text>
        <Switch value={sounds.on} onValueChange={sounds.set} accessibilityLabel={t('world.sounds')} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Text variant="body" style={{ flex: 1 }}>
          {t('world.music')}
        </Text>
        <Switch value={sounds.music && sounds.on} disabled={!sounds.on} onValueChange={sounds.setMusic} accessibilityLabel={t('world.music')} />
      </View>
    </Sheet>
  );
}

const KEYS = ['go', 'jump', 'use', 'work'] as const;
/** How sharp the picture is, which thumb steers, and whether the picture fills the phone. */
export function PadSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const pad = usePad();
  const { picture, set: setPicture } = usePicture();
  const touch = isTouch();
  return (
    <Sheet open={open} onClose={onClose} title={t('world.pad.title')}>
      <View style={{ gap: space[2] }}>
        <Text variant="label" tone="muted">
          {t('world.picture.title')}
        </Text>
        <Segmented value={picture} options={PICTURES.map((p) => ({ value: p, label: t(`world.picture.${p}`) }))} onChange={setPicture} />
        <Text variant="caption" tone="muted">
          {t(`world.picture.about.${picture}`)}
        </Text>
      </View>
      {touch ? (
        <View style={{ gap: space[2] }}>
          <Text variant="label" tone="muted">
            {t('world.pad.stick')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            {(['left', 'right'] as const).map((h) => (
              <Chip key={h} label={t(`world.pad.${h}`)} selected={pad.hand === h} onPress={() => pad.set({ hand: h })} />
            ))}
          </View>
          <Text variant="caption" tone="muted">
            {t('world.pad.how')}
          </Text>
        </View>
      ) : (
        <View style={{ gap: space[1] }}>
          {KEYS.map((k) => (
            <Text key={k} variant="body">
              {t(`world.pad.keys.${k}`)}
            </Text>
          ))}
        </View>
      )}
      {touch && canFill() ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <Text variant="body" style={{ flex: 1 }}>
            {t('world.pad.fill')}
          </Text>
          <Switch value={pad.fill} onValueChange={(v) => pad.set({ fill: v })} accessibilityLabel={t('world.pad.fill')} />
        </View>
      ) : touch ? (
        <Text variant="caption" tone="muted">
          {t('world.pad.home')}
        </Text>
      ) : null}
    </Sheet>
  );
}

const face = (p: Point & { yaw: number }, d: number) => {
  const at = ahead(p, d);
  return { ...at, yaw: facing(at, p) };
};
const TRAVEL: { id: string; emoji: string; at: Point & { yaw: number } }[] = [
  { id: 'plaza', emoji: '⛲', at: { x: PLAZA.x, z: PLAZA.z + 2.4, yaw: Math.PI } },
  { id: 'house', emoji: '🏡', at: face(HOUSE, 6.6) },
  { id: 'kitchen', emoji: '🍕', at: face(PIZZERIA, 7.4) },
  { id: 'tree', emoji: '🌸', at: { x: LOVE_TREE.x + 0.6, z: LOVE_TREE.z + 5, yaw: Math.PI } },
  { id: 'escape', emoji: '🗝️', at: face(TOWER, 5.6) },
  { id: 'race', emoji: '✈️', at: { x: DOCK.x - 3.4, z: DOCK.z, yaw: DOCK.yaw } },
  { id: 'duel', emoji: '🎪', at: face(STAGE, 6) },
  { id: 'draw', emoji: '🎨', at: face(EASEL, 2.4) },
  { id: 'chkobba', emoji: '☕', at: { ...ahead(CAFE, 1.3, -3.4), yaw: CAFE.yaw } },
  { id: 'pet', emoji: '🐾', at: face(PET_HOME, 2.6) },
  { id: 'fire', emoji: '🔥', at: { x: CAMPFIRE.x + 0.3, z: CAMPFIRE.z - 3.6, yaw: 0 } },
];
/** Straight to a place: quicker than walking, and possible for everyone. */
export function TravelSheet({ world, open, onClose }: { world: World; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={t('world.travel')}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
        {TRAVEL.map((p) => (
          <Tap
            key={p.id}
            accessibilityLabel={t(`world.place.${p.id}`)}
            testID={`go-${p.id}`}
            onPress={() => {
              onClose();
              world.island?.go(p.at);
            }}
            style={{ flexBasis: 130, flexGrow: 1 }}
          >
            <Surface style={{ alignItems: 'center', gap: space[1], paddingVertical: space[3] }}>
              <Sticker emoji={p.emoji} size={34} />
              <Text variant="label" align="center">
                {t(`world.place.${p.id}`)}
              </Text>
            </Surface>
          </Tap>
        ))}
      </View>
    </Sheet>
  );
}
