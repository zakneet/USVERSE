import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { Avatar, Button, EmptyState, ErrorState, OrbitLoader, Pill, Screen, Segmented, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { formatNumber, isolate } from '@/i18n/format';
import { useFuture } from '@/features/future/api';
import { board, CATEGORY_EMOJI, progress, type FutureItem, type FutureStatus, type FutureStep } from '@/features/future/model';
import { CATEGORY_TINT, ProgressBar } from '@/features/future/ui';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';

/** Our Future: the shared board of dreams and goals. */
export default function OurFuture() {
  const { t } = useTranslation();
  const router = useRouter();
  const q = useFuture();
  const [status, setStatus] = useState<FutureStatus>('dream');
  const cols = board(q.data?.items ?? []);
  const items = cols[status];
  const add = () => router.push('/future/edit');

  return (
    <Screen back eyebrow={t('future.eyebrow')} title={t('future.title')}>
      <Button label={t('future.add')} icon={Plus} onPress={add} testID="future-add" />
      <Segmented value={status} onChange={setStatus} options={(['dream', 'planning', 'done'] as const).map((s) => ({ value: s, label: `${t(`future.status.${s}`)} · ${cols[s].length}` }))} />
      {q.isError ? <ErrorState message={t(errorKey(q.error))} retryLabel={t('common.retry')} onRetry={() => void q.refetch()} /> : null}
      {q.isPending ? (
        <OrbitLoader />
      ) : items.length === 0 ? (
        <EmptyState
          title={t(`future.empty.${status}.title`)}
          body={t(`future.empty.${status}.body`)}
          action={status === 'dream' ? t('future.add') : undefined}
          onAction={status === 'dream' ? add : undefined}
        />
      ) : (
        <View style={{ gap: space[3] }}>
          {items.map((it, i) => (
            <FutureCard key={it.id} item={it} steps={q.data?.steps.get(it.id) ?? []} index={i} onPress={() => router.push({ pathname: '/future/[id]', params: { id: it.id } })} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function FutureCard({ item, steps, index, onPress }: { item: FutureItem; steps: FutureStep[]; index: number; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const by = item.created_by === me?.id ? me : item.created_by === partner?.id ? partner : null;
  const tint = CATEGORY_TINT[item.category];
  const p = progress(steps);
  const stepsLabel = p.total ? t('future.stepsDone', { done: formatNumber(p.done, i18n.language), count: p.total }) : null;
  return (
    <Animated.View entering={reduced ? undefined : FadeInDown.delay(Math.min(index, 8) * 50)}>
      <Tap
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[item.title, t(`future.cat.${item.category}`), item.target_year ? String(item.target_year) : null, stepsLabel].filter(Boolean).join('. ')}
        testID={`future-${item.id}`}
      >
        <View style={{ padding: space[4], gap: space[3], borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: tint.soft }}>
              <Text style={{ fontSize: 22 }} accessibilityElementsHidden importantForAccessibility="no">
                {CATEGORY_EMOJI[item.category]}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong" numberOfLines={2}>
                {isolate(item.title)}
              </Text>
              <Text variant="caption" tone="muted">
                {t(`future.cat.${item.category}`)}
              </Text>
            </View>
            {item.target_year ? <Pill label={new Intl.NumberFormat(i18n.language, { useGrouping: false }).format(item.target_year)} bg={tint.soft} color={tint.ink} /> : null}
            {by ? <Avatar spec={by.avatar} accent={by.accent} size={26} /> : null}
          </View>
          {item.note ? (
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {isolate(item.note)}
            </Text>
          ) : null}
          {p.total ? (
            <View style={{ gap: 6 }}>
              <ProgressBar ratio={p.ratio} color={tint.base} />
              <Text variant="caption" tone="subtle">
                {stepsLabel}
              </Text>
            </View>
          ) : null}
        </View>
      </Tap>
    </Animated.View>
  );
}
