import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SectionTitle, Tap, Text } from '@/design/components';
import { useContentWidth } from '@/design/page';
import { radius, space } from '@/design/tokens';
import { GAME_COVER } from './covers';
import { GAMES, type Game } from './hud';

/** Our 3D games, each with a picture of itself. Nothing of the engine is loaded before one is chosen. */
export function Library() {
  const { t } = useTranslation();
  const w = useContentWidth();
  const wide = w >= 640;
  const card = wide ? Math.floor((w - space[3] * 2) / 3) - 1 : Math.min(262, Math.round(w * 0.74));
  const cards = GAMES.map((g) => <Cover key={g} game={g} width={card} />);
  return (
    <View style={{ gap: space[3] }}>
      <SectionTitle title={t('world.library')} action={t('world.enter')} onAction={() => router.push('/island')} />
      <Text variant="caption" tone="muted">
        {t('world.libraryHint')}
      </Text>
      {wide ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>{cards}</View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={card + space[3]}
          decelerationRate="fast"
          contentContainerStyle={{ gap: space[3], paddingEnd: space[4] }}
          testID="library"
        >
          {cards}
        </ScrollView>
      )}
    </View>
  );
}

function Cover({ game, width }: { game: Game; width: number }) {
  const { t } = useTranslation();
  const name = t(`world.game.${game}.name`);
  const h = Math.round(width * 0.64);
  return (
    <Tap
      onPress={() => router.push({ pathname: '/island', params: { play: game } })}
      accessibilityLabel={name}
      accessibilityHint={t(`world.game.${game}.about`)}
      pressScale={0.97}
      testID={`cover-${game}`}
    >
      <View style={{ width, gap: space[2] }}>
        <View style={{ height: h, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#2A1A2E' }}>
          <Image source={GAME_COVER[game]} style={{ width, height: h }} contentFit="cover" transition={250} />
          <LinearGradient colors={['rgba(24,12,28,0)', 'rgba(24,12,28,0.8)']} style={{ position: 'absolute', start: 0, end: 0, bottom: 0, height: Math.round(h * 0.55) }} />
          <View style={{ position: 'absolute', start: space[3], end: space[3], bottom: space[3] }}>
            <Text variant="subhead" color="#FFFFFF" numberOfLines={1}>
              {name}
            </Text>
          </View>
        </View>
        <Text variant="caption" tone="muted" numberOfLines={3}>
          {t(`world.game.${game}.about`)}
        </Text>
      </View>
    </Tap>
  );
}
