import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Sheet, Text } from '@/design/components';
import { MainKey } from '@/design/paper';
import { space } from '@/design/tokens';
import type { Level } from '@/features/games/model';
import { nameOf } from '@/features/games/ui/kit';
import { useSession } from '@/features/session/store';
import type { Game } from '../hud';
import type { Opts } from '../kitchen/Options';
import { type Playable, PLAYABLE } from './games';
import { StakePicker } from './stake';

/** How we want to play it, from the page of the games: together or alone, then down onto the island. */
export function StartSheet({ game, open, onClose }: { game: Game; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const play = PLAYABLE.find((p) => p.game === game)!;
  return (
    <Sheet open={open} onClose={onClose} title={t(`world.game.${game}.name`)}>
      <Choices key={game} play={play} onClose={onClose} />
    </Sheet>
  );
}

function Choices({ play, onClose }: { play: Playable; onClose: () => void }) {
  const { t } = useTranslation();
  const name = nameOf(useSession((s) => s.partner));
  const { game, solo, stake, Options } = play;
  const [opts, setOpts] = useState<Opts>(() => play.opts?.() ?? {});
  const [level, setLevel] = useState<Level>('easy');
  const go = (who: 'solo' | 'duo') => {
    onClose();
    const chosen = stake && who === 'duo' ? { ...opts, stake: level } : opts;
    router.push({ pathname: '/island', params: { play: game, with: who, opts: JSON.stringify(chosen) } });
  };
  return (
    <View style={{ gap: space[4] }}>
      <Text tone="muted">{t(`world.game.${game}.about`)}</Text>
      {Options ? <Options value={opts} onChange={setOpts} /> : null}
      {stake ? <StakePicker value={level} onChange={setLevel} /> : null}
      <View style={{ gap: space[2] }}>
        <MainKey label={t('world.playWith', { name })} onPress={() => go('duo')} testID={`start-duo-${game}`} />
        {solo ? <Button full variant="ghost" label={t('world.playSolo')} onPress={() => go('solo')} testID={`start-solo-${game}`} /> : null}
      </View>
    </View>
  );
}
