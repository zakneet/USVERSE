import * as Location from 'expo-location';
import { LocateFixed, Lock, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, View } from 'react-native';
import { Button, Chip, Field, IconButton, Surface, SwitchRow, Tap, Text } from '@/design/components';
import { DateInput } from '@/design/components/DateInput';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { FOLDER_TINTS } from './FolderCard';

export const FOLDER_EMOJI = ['📍', '🏖️', '🌅', '🏔️', '🌲', '🏙️', '☕', '🍝', '🎡', '🎶', '🛶', '✈️', '🏡', '🌸', '🎂', '💍', '🐚', '🌙'];

export type FolderDraft = {
  title: string;
  place_name: string | null;
  place_detail: string | null;
  latitude: number | null;
  longitude: number | null;
  visited_on: string | null;
  emoji: string;
  tint: string;
  is_private: boolean;
};

/** Create / edit a memory folder. Location is opt-in, one-shot, never tracked. */
export function FolderForm({
  initial,
  submitLabel,
  onSubmit,
  busy,
  allowPrivacy = true,
}: {
  initial: FolderDraft;
  submitLabel: string;
  onSubmit: (d: FolderDraft) => void;
  busy?: boolean;
  allowPrivacy?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [d, setD] = useState<FolderDraft>(initial);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const set = <K extends keyof FolderDraft>(k: K, v: FolderDraft[K]) => setD((p) => ({ ...p, [k]: v }));

  async function useHere() {
    setLocError(null);
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setLocError(t('places.locationDenied'));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const next: Partial<FolderDraft> = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      if (Platform.OS !== 'web') {
        const [geo] = await Location.reverseGeocodeAsync(pos.coords).catch(() => []);
        if (geo) {
          next.place_name = d.place_name || geo.name || geo.district || geo.city || null;
          next.place_detail = [geo.city, geo.region, geo.country].filter(Boolean).join(', ') || null;
        }
      }
      setD((p) => ({ ...p, ...next }));
    } catch {
      setLocError(t('places.locationFailed'));
    } finally {
      setLocating(false);
    }
  }

  return (
    <View style={{ gap: space[4] }}>
      <Surface style={{ gap: space[4] }}>
        <View style={{ flexDirection: 'row', gap: space[3], alignItems: 'center' }}>
          <View style={{ width: 64, height: 64, borderRadius: radius.lg, backgroundColor: d.tint, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 32, lineHeight: 40 }}>{d.emoji}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Field label={t('places.folderTitle')} value={d.title} onChangeText={(v) => set('title', v)} maxLength={80} placeholder={t('places.folderTitlePlaceholder')} testID="folder-title" />
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
          {FOLDER_EMOJI.map((e) => (
            <Tap
              key={e}
              haptic="select"
              onPress={() => set('emoji', e)}
              accessibilityLabel={e}
              accessibilityState={{ selected: d.emoji === e }}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: d.emoji === e ? colors.surfaceSunken : 'transparent' }}
            >
              <Text style={{ fontSize: 22, lineHeight: 28 }}>{e}</Text>
            </Tap>
          ))}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          {FOLDER_TINTS.map((c) => (
            <Tap
              key={c}
              haptic="select"
              onPress={() => set('tint', c)}
              accessibilityLabel={t('places.tint')}
              accessibilityState={{ selected: d.tint === c }}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: 3, borderColor: d.tint === c ? colors.text : 'transparent' }}
            />
          ))}
        </View>
      </Surface>

      <Surface style={{ gap: space[4] }}>
        <Field label={t('places.placeName')} value={d.place_name ?? ''} onChangeText={(v) => set('place_name', v || null)} maxLength={120} placeholder={t('places.placePlaceholder')} />
        {d.latitude != null ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            <Chip label={d.place_detail ?? `${d.latitude.toFixed(3)}, ${d.longitude!.toFixed(3)}`} icon={LocateFixed} selected />
            <IconButton icon={X} size={32} tone="plain" label={t('places.removePin')} onPress={() => setD((p) => ({ ...p, latitude: null, longitude: null, place_detail: null }))} />
          </View>
        ) : (
          <Button label={t('places.useHere')} icon={LocateFixed} variant="secondary" onPress={useHere} loading={locating} />
        )}
        <Text variant="caption" tone="subtle">
          {locError ?? t('places.locationPrivacy')}
        </Text>
        <DateInput label={t('places.visitedOn')} value={d.visited_on} onChange={(v) => set('visited_on', v)} />
      </Surface>

      {allowPrivacy ? (
        <Surface>
          <SwitchRow icon={Lock} title={t('places.private')} subtitle={t('places.privateHint')} value={d.is_private} onChange={(v) => set('is_private', v)} />
        </Surface>
      ) : null}

      <Button label={submitLabel} size="lg" onPress={() => onSubmit(d)} loading={busy} disabled={!d.title.trim() || !d.visited_on} testID="folder-save" />
    </View>
  );
}
