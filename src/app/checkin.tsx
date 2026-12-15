import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Lock, Users } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Chip, haptic, Screen, Surface, SwitchRow, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { keys } from '@/features/couple/api';
import { MOOD_GLYPH } from '@/features/home/sections';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Mood, Need } from '@/lib/types';

const MOODS: Mood[] = ['sunny', 'sparkly', 'calm', 'cloudy', 'rainy', 'stormy'];
const NEEDS: Need[] = ['hug', 'laugh', 'encourage', 'play', 'talk', 'quiet', 'space'];

/** Voluntary check-in. Nothing is inferred, nothing is scored, sharing is opt-in. */
export default function CheckIn() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, accent } = useTheme();
  const qc = useQueryClient();
  const couple = useSession((s) => s.couple);
  const partner = useSession((s) => s.partner);
  const [mood, setMood] = useState<Mood | null>(null);
  const [energy, setEnergy] = useState(3);
  const [need, setNeed] = useState<Need | null>(null);
  const [shared, setShared] = useState(true);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!mood) return;
    setBusy(true);
    const { error } = await supabase.from('mood_checkins').insert({ couple_id: couple?.id ?? null, mood, energy, need, shared });
    setBusy(false);
    if (error) {
      toast({ title: t(errorKey(error)), tone: 'danger' });
      return;
    }
    haptic('success');
    void qc.invalidateQueries({ queryKey: keys.checkins });
    router.back();
  }

  return (
    <Screen back title={t('checkin.title')}>
      <Text tone="muted">{t('checkin.body')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
        {MOODS.map((m) => (
          <Tap
            key={m}
            haptic="select"
            onPress={() => setMood(m)}
            accessibilityState={{ selected: mood === m }}
            accessibilityLabel={t(`checkin.mood.${m}`)}
            style={{
              width: '30%',
              flexGrow: 1,
              alignItems: 'center',
              paddingVertical: space[4],
              borderRadius: radius.lg,
              backgroundColor: mood === m ? accent.soft : colors.surface,
              borderWidth: 2,
              borderColor: mood === m ? accent.base : colors.border,
            }}
          >
            <Text style={{ fontSize: 34, lineHeight: 40 }}>{MOOD_GLYPH[m]}</Text>
            <Text variant="label">{t(`checkin.mood.${m}`)}</Text>
          </Tap>
        ))}
      </View>
      <Surface style={{ gap: space[3] }}>
        <Text variant="label" tone="muted">
          {t('checkin.energy')}
        </Text>
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          {[1, 2, 3, 4, 5].map((e) => (
            <Tap
              key={e}
              haptic="select"
              onPress={() => setEnergy(e)}
              accessibilityLabel={t('checkin.energyLevel', { n: e })}
              accessibilityState={{ selected: energy === e }}
              style={{ flex: 1, height: 44, borderRadius: radius.sm, backgroundColor: e <= energy ? accent.base : colors.surfaceSunken }}
            />
          ))}
        </View>
        <Text variant="label" tone="muted">
          {t('checkin.needLabel')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {NEEDS.map((n) => (
            <Chip key={n} label={t(`checkin.need.${n}`)} selected={need === n} onPress={() => setNeed(need === n ? null : n)} />
          ))}
        </View>
      </Surface>
      <Surface>
        <SwitchRow
          icon={shared ? Users : Lock}
          title={t('checkin.share', { name: partner?.display_name ?? '' })}
          subtitle={shared ? t('checkin.shareOn') : t('checkin.shareOff')}
          value={shared}
          onChange={setShared}
        />
      </Surface>
      <Button label={t('common.save')} size="lg" onPress={save} loading={busy} disabled={!mood} />
    </Screen>
  );
}
