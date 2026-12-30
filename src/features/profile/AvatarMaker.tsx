import * as ImagePicker from 'expo-image-picker';
import { Camera, ImagePlus, Minus, Plus } from 'lucide-react-native';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';
import { Avatar, Button, Chip, haptic, IconButton, OrbitLoader, Segmented, Tap, Text } from '@/design/components';
import { ACCESSORIES, type AvatarSpec, BEARDS, EYES, HAIR_COLORS, HAIR_STYLES, hairOf, IRISES, OUTFITS, SKINS, skinOf, type Trait } from '@/design/components/avatar-spec';
import { useTheme } from '@/design/theme';
import { accentNames, accents, radius, space, type AccentName } from '@/design/tokens';
import { AvatarIn3D } from '@/features/stage/lazy';
import type { Presentation } from '@/lib/types';
import { avatarFrom, type Trouble } from './photo/measure';
import { canRead, putAway, readPhoto, warmUp } from './photo/reader';
import { canFilm, Selfie } from './photo/Selfie';

type Tab = 'face' | 'hair' | 'eyes' | 'style';
type Failure = Trouble | 'failed' | 'denied' | 'absent';

function Group({ label, children, gap = space[2] }: { label: string; children: ReactNode; gap?: number }) {
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, alignItems: 'center' }}>{children}</View>
    </View>
  );
}

function Dots({ label, colors, value, onChange, own, ownLabel }: { label: string; colors: readonly string[]; value: number; onChange: (i: number) => void; own?: string | null; ownLabel?: string }) {
  const theme = useTheme();
  // Seven in one row of a small phone.
  const size = own ? 40 : 44;
  const dot = (c: string, on: boolean, name: string, press: () => void) => (
    <Tap
      key={name}
      haptic="select"
      hitSlop={2}
      accessibilityLabel={name}
      accessibilityState={{ selected: on }}
      onPress={press}
      style={{ width: size, height: size, borderRadius: size / 2, padding: 3, borderWidth: 2.5, borderColor: on ? theme.colors.text : 'transparent' }}
    >
      <View style={{ flex: 1, borderRadius: 20, backgroundColor: c, borderWidth: 1, borderColor: theme.colors.border }} />
    </Tap>
  );
  return (
    <Group label={label} gap={own ? space[1] : space[2]}>
      {own ? dot(own, value < 0, ownLabel ?? label, () => onChange(-1)) : null}
      {colors.map((c, i) => dot(c, value === i, `${label} ${i + 1}`, () => onChange(i)))}
    </Group>
  );
}

function Choices<T extends string>({ label, items, value, onChange, prefix }: { label: string; items: readonly T[]; value: T; onChange: (v: T) => void; prefix: string }) {
  const { t } = useTranslation();
  return (
    <Group label={label}>
      {items.map((it) => (
        <Chip key={it} label={t(`${prefix}.${String(it)}` as string)} selected={value === it} onPress={() => onChange(it)} />
      ))}
    </Group>
  );
}

/** One measure of the face, from small to large. */
function Measure({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const { t } = useTranslation();
  const { colors, accent } = useTheme();
  const move = (by: number) => onChange(Math.max(-1, Math.min(1, Math.round((value + by) * 20) / 20)));
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: -100, max: 100, now: Math.round(value * 100) }}
    >
      <Text variant="label" style={{ flex: 1 }}>
        {label}
      </Text>
      <IconButton icon={Minus} size={40} label={t('avatarMaker.less', { what: label })} onPress={() => move(-0.25)} />
      <View style={{ width: 84, height: 6, borderRadius: 3, backgroundColor: colors.surfaceSunken }}>
        <View style={{ position: 'absolute', top: -5, start: ((value + 1) / 2) * 68, width: 16, height: 16, borderRadius: 8, backgroundColor: accent.base }} />
      </View>
      <IconButton icon={Plus} size={40} label={t('avatarMaker.more', { what: label })} onPress={() => move(0.25)} />
    </View>
  );
}

export type AvatarDraft = { avatar: AvatarSpec; accent: AccentName; presentation: Presentation };

/**
 * Makes an avatar: from a photo, read on this device and forgotten at once, or
 * by hand. What the photo said can be corrected in the same place.
 */
export function AvatarMaker({ draft, onChange, first = 'face' }: { draft: AvatarDraft; onChange: (d: Partial<AvatarDraft>) => void; first?: Tab }) {
  const { t } = useTranslation();
  const { colors, accent: theme } = useTheme();
  const { height } = useWindowDimensions();
  const { avatar: a, accent, presentation } = draft;
  const [tab, setTab] = useState<Tab>(first);
  const [stand, setStand] = useState<'loading' | 'there' | 'off'>('loading');
  const [reading, setReading] = useState(false);
  const [filming, setFilming] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [cheer, setCheer] = useState(0);
  /** What the photo said, to come back to after trying something else. */
  const [seen, setSeen] = useState<AvatarSpec | null>(a.made === 'photo' ? a : null);
  const here = useRef(true);
  const readable = canRead();
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      putAway();
    };
  }, []);

  const set = (patch: Partial<AvatarSpec>) => onChange({ avatar: { ...a, ...patch } });
  const shape = (k: Trait) => <Measure key={k} label={t(`avatarMaker.traits.${k}`)} value={a.face[k]} onChange={(v) => set({ face: { ...a.face, [k]: v } })} />;

  async function take(camera: boolean) {
    setFailure(null);
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return setFailure('denied');
    // The reader gets ready while the photo is being taken.
    warmUp().catch(() => undefined);
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false, cameraType: ImagePicker.CameraType.front };
    const res = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const uri = res.canceled ? null : res.assets[0]?.uri;
    if (!uri || !here.current) return;
    await make(uri);
    if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
  }

  async function make(photo: string | HTMLCanvasElement) {
    setReading(true);
    try {
      const r = await readPhoto(photo);
      if (!here.current) return;
      if (typeof r === 'string') return setFailure(r);
      const next = avatarFrom(r, a, presentation);
      setSeen(next);
      onChange({ avatar: next });
      setTab('face');
      setCheer((n) => n + 1);
      haptic('success');
    } catch {
      if (here.current) setFailure('failed');
    } finally {
      if (here.current) setReading(false);
    }
  }

  /** Our own camera helps to place the face; without it, the phone's. */
  function selfie() {
    if (!canFilm()) return void take(true);
    setFailure(null);
    warmUp().catch(() => undefined);
    setFilming(true);
  }

  const presentations: { v: Presentation; label: string }[] = [
    { v: 'girl', label: t('profile.presentation.girl') },
    { v: 'boy', label: t('profile.presentation.boy') },
    { v: 'neutral', label: t('profile.presentation.neutral') },
  ];

  return (
    <View style={{ gap: space[4] }}>
      {filming ? (
        <Selfie
          onClose={() => setFilming(false)}
          onShot={(photo) => {
            setFilming(false);
            void make(photo);
          }}
          onBlocked={(why) => {
            setFilming(false);
            setFailure(why);
          }}
        />
      ) : null}
      <View style={{ height: Math.max(250, Math.min(340, height * 0.42)), borderRadius: radius.xl, overflow: 'hidden', backgroundColor: (accents[accent] ?? accents.lavender).mid }}>
        {stand === 'off' ? null : (
          <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, opacity: stand === 'there' ? 1 : 0 }}>
            <AvatarIn3D who={{ avatar: { ...a, made: null }, accent, presentation, seed: 0 }} cheer={cheer} label={t('profile.avatarPreview')} onState={setStand} />
          </View>
        )}
        {stand === 'there' ? null : (
          <Animated.View exiting={FadeOut.duration(300)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Avatar spec={a} accent={accent} size={190} ring={false} label={t('profile.avatarPreview')} />
          </Animated.View>
        )}
        {reading ? (
          <View
            accessibilityLiveRegion="polite"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              start: 0,
              end: 0,
              alignItems: 'center',
              justifyContent: 'center',
              gap: space[3],
              padding: space[5],
              backgroundColor: 'rgba(28,18,48,0.62)',
            }}
          >
            <OrbitLoader />
            <Text variant="subhead" color="#FFFFFF" align="center">
              {t('avatarMaker.reading')}
            </Text>
            <Text variant="caption" color="#FFFFFF" align="center">
              {t('avatarMaker.first')}
            </Text>
          </View>
        ) : null}
      </View>

      {readable ? (
        <View style={{ gap: space[2] }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            <View style={{ flexGrow: 1 }}>
              <Button full icon={Camera} label={t('avatarMaker.selfie')} onPress={selfie} disabled={reading} testID="avatar-selfie" />
            </View>
            <View style={{ flexGrow: 1 }}>
              <Button full variant="soft" icon={ImagePlus} label={t('avatarMaker.photo')} onPress={() => void take(false)} disabled={reading} testID="avatar-photo" />
            </View>
          </View>
          {failure ? (
            <Text tone="danger" accessibilityRole="alert" testID="avatar-failure">
              {t(`avatarMaker.trouble.${failure}`)}
            </Text>
          ) : seen && a.made === 'photo' ? (
            <Text>{t('avatarMaker.done')}</Text>
          ) : (
            <Text>{t('avatarMaker.tip')}</Text>
          )}
          <Text variant="caption" tone="muted">
            {t('avatarMaker.privacy')}
          </Text>
        </View>
      ) : null}

      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'face', label: t('avatarMaker.tabs.face') },
          { value: 'hair', label: t('avatarMaker.tabs.hair') },
          { value: 'eyes', label: t('avatarMaker.tabs.eyes') },
          { value: 'style', label: t('avatarMaker.tabs.style') },
        ]}
      />

      <View style={{ gap: space[4], padding: space[4], borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: theme.soft }}>
        {tab === 'face' ? (
          <>
            <Dots
              label={t('profile.skin')}
              colors={SKINS}
              value={a.tone === null ? a.skin : -1}
              own={seen?.tone != null ? skinOf(seen) : null}
              ownLabel={t('avatarMaker.fromPhoto', { what: t('profile.skin') })}
              onChange={(i) => set(i < 0 ? { skin: seen!.skin, tone: seen!.tone } : { skin: i, tone: null })}
            />
            {presentation === 'girl' && a.beard === 'none' ? null : <Choices label={t('avatarMaker.beard')} prefix="avatar.beard" items={BEARDS} value={a.beard} onChange={(v) => set({ beard: v })} />}
            {(['wide', 'long', 'jaw', 'nose', 'noseLong', 'mouth', 'lips'] as const).map(shape)}
            <Chip label={t('profile.blush')} selected={a.blush} onPress={() => set({ blush: !a.blush })} />
          </>
        ) : tab === 'hair' ? (
          <>
            <Choices label={t('profile.hair')} prefix="avatar.hair" items={HAIR_STYLES} value={a.hair} onChange={(v) => set({ hair: v })} />
            <Dots
              label={t('profile.hairColor')}
              colors={HAIR_COLORS}
              value={a.dye ? -1 : a.hairColor}
              own={seen?.dye ? hairOf(seen) : null}
              ownLabel={t('avatarMaker.fromPhoto', { what: t('profile.hairColor') })}
              onChange={(i) => set(i < 0 ? { hairColor: seen!.hairColor, dye: seen!.dye } : { hairColor: i, dye: null })}
            />
          </>
        ) : tab === 'eyes' ? (
          <>
            <Dots label={t('avatarMaker.iris')} colors={IRISES} value={a.iris ?? -2} onChange={(i) => set({ iris: i })} />
            <Choices label={t('profile.eyes')} prefix="avatar.eyes" items={EYES} value={a.eyes} onChange={(v) => set({ eyes: v })} />
            {(['eyes', 'gap', 'brow'] as const).map(shape)}
          </>
        ) : (
          <>
            <Group label={t('profile.presentationLabel')}>
              {presentations.map((p) => (
                <Chip key={String(p.v)} label={p.label} selected={presentation === p.v} onPress={() => onChange({ presentation: p.v })} />
              ))}
              <Text variant="caption" tone="subtle">
                {t('profile.presentationHint')}
              </Text>
            </Group>
            <Choices
              label={t('avatarMaker.outfit')}
              prefix="avatar.outfit"
              items={OUTFITS}
              value={a.outfit ?? (presentation === 'girl' ? 'dress' : presentation === 'boy' ? 'hoodie' : 'sweater')}
              onChange={(v) => set({ outfit: v })}
            />
            <Group label={t('profile.color')}>
              {accentNames.map((n) => (
                <Chip key={n} label={t(`accents.${n}`)} selected={accent === n} tint={accents[n].base} onPress={() => onChange({ accent: n })} />
              ))}
            </Group>
            <Choices label={t('profile.accessory')} prefix="avatar.accessory" items={ACCESSORIES} value={a.accessory} onChange={(v) => set({ accessory: v })} />
          </>
        )}
      </View>
    </View>
  );
}
