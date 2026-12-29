import { Check, X } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Vector3 } from 'three';
import { Button, Chip, Sticker, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { fonts, space } from '@/design/tokens';
import { useAdoptPet, useCareForPet, useDressPet, usePet } from '@/features/pet/api';
import { type Care, COLLAR, type Collar, COLLARS, fancies, grown, NAME_MAX, stageOf } from '@/features/pet/model';
import { errorKey } from '@/lib/errors';
import { type CoatName, COATS, type Species, swatch } from '../people/coat';
import type { Order } from '../pet/brain';
import type { World } from '../world';
import { CREAM, GOLD, Plate, Round } from './glass';
import { useFrames } from './live';

const ASKS: { order: Order; emoji: string }[] = [
  { order: 'call', emoji: '📣' },
  { order: 'stroke', emoji: '🤚' },
  { order: 'play', emoji: '🎾' },
  { order: 'feed', emoji: '🍗' },
  { order: 'wash', emoji: '🫧' },
  { order: 'trick', emoji: '✨' },
];
const WISH: Record<Care, string> = { feed: '🍗', play: '🎾', stroke: '🤚', wash: '🫧' };
const isCare = (o: Order): o is Care => o === 'feed' || o === 'play' || o === 'stroke' || o === 'wash';

/** What we can do with it; every bit of care makes it grow. */
export function PetWheel({ world, onClose }: { world: World; onClose: () => void }) {
  const { t } = useTranslation();
  const pet = usePet().data;
  const care = useCareForPet();
  if (!pet) return null;
  const wish = fancies(pet);
  return (
    <Plate style={{ gap: space[2], maxWidth: 212, padding: space[3], borderRadius: 26 }}>
      <Text variant="caption" weight="medium" color={GOLD} align="center" numberOfLines={1}>
        {pet.name} · {t(`world.pet.stage.${stageOf(grown(pet))}`)}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[2] }}>
        {ASKS.map((a) => (
          <Round
            key={a.order}
            emoji={a.emoji}
            label={t(`world.pet.do.${a.order}`, { name: pet.name })}
            tone={wish === a.order ? 'gold' : undefined}
            onPress={() => {
              onClose();
              world.island?.pet?.order(a.order);
              if (isCare(a.order)) care.mutate(a.order);
            }}
            testID={`pet-${a.order}`}
          />
        ))}
      </View>
    </Plate>
  );
}

const p = new Vector3();
type Dom = { style: { transform: string; opacity: string } } | null;
/** What it is thinking of, over its head. */
export function PetThought({ world }: { world: World }) {
  const pet = usePet().data;
  const box = useRef<ComponentRef<typeof View>>(null);
  const wish = pet ? fancies(pet) : null;
  useFrames(() => {
    const el = box.current as unknown as Dom;
    if (!el) return;
    const c = world.island?.pet;
    const { me } = world.island!.walker;
    const far = c ? Math.hypot(c.at.x - me.x, c.at.z - me.z) : 99;
    if (!wish || !c || far > 6 || world.level !== world.island || c.brain.busy) {
      el.style.opacity = '0';
      return;
    }
    const { clientWidth: w, clientHeight: h } = world.setup.canvas;
    p.set(c.at.x, c.at.y + 0.72, c.at.z).project(world.island!.camera);
    if (p.z > 1) {
      el.style.opacity = '0';
      return;
    }
    el.style.opacity = '1';
    el.style.transform = `translate(${((p.x + 1) / 2) * w - 19}px, ${((1 - p.y) / 2) * h - 30}px)`;
  });
  return (
    <View
      ref={box}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{ position: 'absolute', left: 0, top: 0, opacity: 0, width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,248,238,0.94)', alignItems: 'center', justifyContent: 'center' }} // rtl: physical (moved in screen pixels)
    >
      {wish ? <Sticker emoji={WISH[wish]} size={24} /> : null}
    </View>
  );
}

function Dot({ color, on, label, onPress, testID }: { color: string; on: boolean; label: string; onPress: () => void; testID?: string }) {
  return (
    <Tap onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} testID={testID} pressScale={0.9} hitSlop={4}>
      <View style={{ width: 35, height: 35, borderRadius: 18, padding: 2.5, borderWidth: 2.5, borderColor: on ? GOLD : 'rgba(255,243,224,0.25)' }}>
        <View style={{ flex: 1, borderRadius: 16, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>{on ? <Check size={16} color="#FFFFFF" strokeWidth={3} /> : null}</View>
      </View>
    </Tap>
  );
}
const css = (c: readonly number[]) => `rgb(${c.map((x) => Math.round(255 * Math.min(1, x) ** (1 / 2.2))).join(',')})`;

/** Choosing one together, or giving ours another name and collar. The animal itself stands in the picture. */
export function PetStudio({ world, onClose }: { world: World; onClose: () => void }) {
  const { t } = useTranslation();
  const { rtl, lang } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const ours = usePet().data;
  const adopt = useAdoptPet();
  const dress = useDressPet();
  const [kind, setKind] = useState<Species>(ours?.kind ?? 'cat');
  const [coat, setCoat] = useState<CoatName>(ours?.coat ?? 'ginger');
  const [collar, setCollar] = useState<Collar>(ours?.collar ?? 'red');
  const [name, setName] = useState(ours?.name ?? '');
  const tall = height > width;
  const { island } = world;
  useEffect(() => {
    island?.tryPet({ kind, coat, collar: COLLAR[collar].rgb });
  }, [island, kind, coat, collar]);
  useEffect(() => () => island?.tryPet(null), [island]);
  const busy = adopt.isPending || dress.isPending;
  const save = async () => {
    try {
      if (ours) await dress.mutateAsync({ name: name.trim(), collar });
      else await adopt.mutateAsync({ name: name.trim(), kind, coat, collar });
      onClose();
      if (!ours) toast({ title: t('world.pet.welcome', { name: name.trim() }), tone: 'love' });
    } catch (e) {
      toast({ title: t(errorKey(e)), tone: 'danger' });
    }
  };
  const title = (s: string) => (
    <Text variant="label" color="rgba(255,243,224,0.75)">
      {s}
    </Text>
  );
  const keep = (
    <Animated.View entering={ZoomIn.duration(160)}>
      <Button label={ours ? t('common.save') : t('world.pet.adopt')} onPress={() => void save()} loading={busy} disabled={!name.trim()} testID="pet-save" />
    </Animated.View>
  );
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <Animated.View
        entering={FadeInDown.duration(260)}
        style={
          tall
            ? { position: 'absolute', bottom: insets.bottom + space[3], start: space[3], end: space[3], maxHeight: height * 0.56 }
            : { position: 'absolute', top: insets.top + space[2], bottom: insets.bottom + space[2], right: insets.right + space[3], width: Math.min(400, width * 0.46), justifyContent: 'center' } // rtl: physical (the animal is on the left)
        }
      >
        <Plate style={{ borderRadius: 28, paddingHorizontal: 0, paddingVertical: 0, backgroundColor: 'rgba(34,18,30,0.93)', flexShrink: 1 }} testID="pet-studio">
          <ScrollView contentContainerStyle={{ padding: space[4], gap: space[3] }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <Text variant="subhead" color={CREAM} style={{ flex: 1 }}>
                {ours ? ours.name : t('world.pet.adoptTitle')}
              </Text>
              <Round icon={X} label={t('common.close')} size={40} onPress={onClose} testID="pet-close" />
            </View>
            {ours ? null : (
              <View style={{ flexDirection: 'row', gap: space[2] }}>
                {(['cat', 'dog'] as const).map((k) => (
                  <Chip
                    key={k}
                    emoji={k === 'cat' ? '🐱' : '🐶'}
                    label={t(`world.pet.${k}`)}
                    selected={kind === k}
                    onPress={() => {
                      setKind(k);
                      setCoat(k === 'cat' ? 'ginger' : 'golden');
                    }}
                  />
                ))}
              </View>
            )}
            <View style={{ gap: space[2] }}>
              {title(t('world.pet.name'))}
              <TextInput
                accessibilityLabel={t('world.pet.name')}
                value={name}
                onChangeText={setName}
                maxLength={NAME_MAX}
                placeholder={t('world.pet.nameHint')}
                placeholderTextColor="rgba(255,243,224,0.45)"
                testID="pet-name"
                style={{
                  minHeight: 46,
                  borderRadius: 14,
                  paddingHorizontal: space[4],
                  borderWidth: 1,
                  borderColor: 'rgba(255,214,160,0.45)',
                  backgroundColor: 'rgba(255,243,224,0.08)',
                  color: CREAM,
                  fontSize: 16,
                  fontFamily: lang === 'ar' ? fonts.arabic : fonts.body,
                  textAlign: rtl ? 'right' : 'left', // rtl: physical (follows the language)
                }}
              />
            </View>
            {ours ? null : (
              <View style={{ gap: space[2] }}>
                {title(t('world.pet.coat'))}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                  {COATS[kind].map((c) => (
                    <Dot key={c} color={css(swatch(c))} on={coat === c} label={t(`world.pet.coats.${c}`)} onPress={() => setCoat(c)} testID={`coat-${c}`} />
                  ))}
                </View>
              </View>
            )}
            <View style={{ gap: space[2] }}>
              {title(t('world.pet.collar'))}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                {COLLARS.map((c) => (
                  <Dot key={c} color={COLLAR[c].hex} on={collar === c} label={t(`world.pet.collars.${c}`)} onPress={() => setCollar(c)} testID={`collar-${c}`} />
                ))}
              </View>
            </View>
            {tall ? keep : null}
            {ours ? null : (
              <Text variant="caption" color="rgba(255,243,224,0.7)" align="center">
                {t('world.pet.both')}
              </Text>
            )}
          </ScrollView>
          {/* On a lying phone the button stays in sight while the rest scrolls. */}
          {tall ? null : <View style={{ paddingHorizontal: space[4], paddingVertical: space[3] }}>{keep}</View>}
        </Plate>
      </Animated.View>
    </View>
  );
}
