import { Flame, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Chip, EmptyState, ErrorState, Field, OrbitLoader, Screen, SectionTitle, Sheet, Surface, SwitchRow, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { fieldMax, FIELDS, OWN_BANKS, useDeleteCard, useGameCards, useSaveCard, type GameCard, type OwnBank } from '@/features/games/cards';
import { nameOf } from '@/features/games/ui/kit';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';
import { isolate } from '@/i18n/format';

type Draft = { id: string | null; bank: OwnBank; body: Record<string, string> };

export default function OurCards() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const patchProfile = useSession((s) => s.patchProfile);
  const name = nameOf(partner);
  const cards = useGameCards();
  const save = useSaveCard();
  const remove = useDeleteCard();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirm, setConfirm] = useState(false);

  const grouped = OWN_BANKS.map((bank) => ({ bank, items: (cards.data ?? []).filter((c) => c.bank === bank) })).filter((g) => g.items.length);
  const preview = (c: GameCard) => (c.bank === 'wyr' || c.bank === 'tot' ? `${c.body.a} · ${c.body.b}` : c.bank === 'trivia' ? c.body.q : c.body.text);
  const valid = draft ? FIELDS[draft.bank].every((f) => (draft.body[f] ?? '').trim().length > 0) : false;

  const submit = async () => {
    if (!draft) return;
    const body = Object.fromEntries(FIELDS[draft.bank].map((f) => [f, (draft.body[f] ?? '').trim()]));
    await save.mutateAsync({ id: draft.id, bank: draft.bank, body });
    if (!draft.id) toast({ title: t('games.cards.saved'), tone: 'love' });
    setDraft(null);
  };

  return (
    <Screen scroll back eyebrow={t('games.cards.eyebrow')} title={t('games.cards.title')} sticker="🎀">
      <Text tone="muted">{t('games.cards.subtitle')}</Text>

      <Surface style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <Flame size={18} color={accents.berry.base} />
          <Text variant="bodyStrong">{t('games.spicy.title')}</Text>
        </View>
        <Text variant="caption" tone="muted">
          {t('games.spicy.body')}
        </Text>
        {me ? (
          <SwitchRow title={t('games.spicy.mine')} value={me.games_spicy} onChange={(v) => void patchProfile({ games_spicy: v }).catch((e) => toast({ title: t(errorKey(e)), tone: 'danger' }))} />
        ) : null}
        <Text variant="caption" tone={partner?.games_spicy ? 'success' : 'subtle'}>
          {partner?.games_spicy ? t('games.spicy.partnerYes', { name }) : t('games.spicy.partnerNo', { name })}
        </Text>
      </Surface>

      <Button label={t('games.cards.add')} icon={Plus} full onPress={() => setDraft({ id: null, bank: 'truth', body: {} })} testID="card-add" />

      {cards.isLoading ? (
        <OrbitLoader />
      ) : cards.error ? (
        <ErrorState message={t(errorKey(cards.error))} retryLabel={t('common.retry')} onRetry={() => cards.refetch()} />
      ) : grouped.length === 0 ? (
        <EmptyState sticker="🎀" title={t('games.cards.emptyTitle')} body={t('games.cards.emptyBody')} />
      ) : (
        grouped.map(({ bank, items }) => (
          <View key={bank} style={{ gap: space[2] }}>
            <SectionTitle title={`${t(`games.cards.bank.${bank}`)} · ${t('games.cards.count', { count: items.length })}`} />
            {items.map((c) => {
              const mine = c.author === me?.id;
              return (
                <Tap
                  key={c.id}
                  onPress={() => setDraft({ id: c.id, bank: c.bank, body: { ...c.body } })}
                  accessibilityLabel={preview(c)}
                  testID={`card-${c.id}`}
                  style={{ padding: space[4], borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 4 }}
                >
                  <Text variant="bodyStrong" numberOfLines={3}>
                    {isolate(preview(c))}
                  </Text>
                  <Text variant="caption" tone="subtle">
                    {mine ? t('games.cards.byYou') : t('games.cards.byPartner', { name })}
                  </Text>
                </Tap>
              );
            })}
          </View>
        ))
      )}

      <Sheet
        open={!!draft}
        onClose={() => {
          setDraft(null);
          setConfirm(false);
        }}
        title={draft?.id ? t('games.cards.edit') : t('games.cards.add')}
        footer={
          draft && (!draft.id || cards.data?.find((c) => c.id === draft.id)?.author === me?.id) ? (
            <Button label={t('games.cards.save')} full size="lg" disabled={!valid} loading={save.isPending} onPress={submit} testID="card-save" />
          ) : undefined
        }
      >
        {draft ? (
          <View style={{ gap: space[4] }}>
            {!draft.id ? (
              <View style={{ gap: space[2] }}>
                <Text variant="label" tone="muted">
                  {t('games.cards.forGame')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
                  {OWN_BANKS.map((b) => (
                    <Chip key={b} label={t(`games.cards.bank.${b}`)} selected={draft.bank === b} onPress={() => setDraft({ ...draft, bank: b, body: {} })} />
                  ))}
                </View>
              </View>
            ) : (
              <Text variant="label" tone="muted">
                {t(`games.cards.bank.${draft.bank}`)}
              </Text>
            )}
            {FIELDS[draft.bank].map((f) => (
              <Field
                key={f}
                label={t(`games.cards.field.${f}`)}
                value={draft.body[f] ?? ''}
                onChangeText={(v) => setDraft({ ...draft, body: { ...draft.body, [f]: v } })}
                maxLength={fieldMax(f)}
                multiline={f === 'text' || f === 'q'}
                editable={!draft.id || cards.data?.find((c) => c.id === draft.id)?.author === me?.id}
                testID={`card-field-${f}`}
              />
            ))}
            {draft.id ? (
              confirm ? (
                <Surface tone="sunken" lift="flat" style={{ gap: space[2] }}>
                  <Text variant="bodyStrong">{t('games.cards.deleteTitle')}</Text>
                  <Text variant="caption" tone="muted">
                    {t('games.cards.deleteBody')}
                  </Text>
                  <Button
                    label={t('games.cards.deleteConfirm')}
                    variant="danger"
                    loading={remove.isPending}
                    onPress={async () => {
                      await remove.mutateAsync(draft.id!);
                      setConfirm(false);
                      setDraft(null);
                    }}
                    testID="card-delete-confirm"
                  />
                </Surface>
              ) : (
                <Button label={t('games.cards.delete')} icon={Trash2} variant="ghost" onPress={() => setConfirm(true)} testID="card-delete" />
              )
            ) : null}
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
