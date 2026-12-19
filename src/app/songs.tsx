import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ExternalLink, Heart, MapPin, Pencil, Plus, Search, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Button, Chip, EmptyState, ErrorState, Field, FloatingSticker, IconButton, OrbitLoader, Screen, Sheet, Sticker, Surface, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { isolate } from '@/i18n/format';
import { useFolders } from '@/features/couple/api';
import { useSession } from '@/features/session/store';
import { useDeleteSong, useSaveSong, useSetOurSong, useSongs } from '@/features/songs/api';
import { searchLinks, SERVICE_NAMES, serviceOf, type Song } from '@/features/songs/model';
import { errorKey } from '@/lib/errors';

type Draft = { id: string | null; title: string; artist: string; url: string; note: string; folderId: string | null };
const blank = (folderId: string | null = null): Draft => ({ id: null, title: '', artist: '', url: '', note: '', folderId });

/** The songs that are yours, each one possibly tied to a place. One of them can be "our song". */
export default function Songs() {
  const params = useLocalSearchParams<{ folder?: string; add?: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, dark } = useTheme();
  const partner = useSession((s) => s.partner);
  const name = partner?.nickname || partner?.display_name || '';
  const songs = useSongs();
  const folders = useFolders();
  const save = useSaveSong();
  const setOurs = useSetOurSong();
  const remove = useDeleteSong();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [find, setFind] = useState<Song | null>(null);
  const [confirm, setConfirm] = useState<Song | null>(null);

  const places = (folders.data ?? []).filter((f) => !f.is_private);
  const placeOf = (id: string | null) => places.find((f) => f.id === id);
  const list = songs.data ?? [];
  const ours = list.find((s) => s.is_ours) ?? null;
  const others = list.filter((s) => !s.is_ours);

  // Opened from a place: start a new song for it.
  useEffect(() => {
    if (params.add === '1') setDraft(blank(typeof params.folder === 'string' ? params.folder : null));
  }, [params.add, params.folder]);

  const urlOk = !draft?.url.trim() || serviceOf(draft.url) !== null;
  const ready = !!draft && draft.title.trim().length > 0 && urlOk;

  function submit() {
    if (!draft || !ready) return;
    save.mutate(
      { id: draft.id, title: draft.title.trim(), artist: draft.artist.trim(), url: draft.url.trim(), note: draft.note.trim(), folderId: draft.folderId },
      {
        onSuccess: () => {
          setDraft(null);
          toast({ title: draft.id ? t('songs.saved') : t('songs.added', { name }), tone: 'love' });
        },
        onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
      },
    );
  }

  function listen(song: Song) {
    if (song.url && serviceOf(song.url)) void Linking.openURL(song.url);
    else setFind(song);
  }

  const edit = (s: Song) => setDraft({ id: s.id, title: s.title, artist: s.artist ?? '', url: s.url ?? '', note: s.note ?? '', folderId: s.folder_id });

  return (
    <Screen back sticker="🎶" eyebrow={t('songs.eyebrow')} title={t('songs.title')}>
      <Text tone="muted">{t('songs.intro', { name })}</Text>
      <Button label={t('songs.add')} icon={Plus} onPress={() => setDraft(blank())} testID="song-add" />

      {songs.isPending ? (
        <OrbitLoader />
      ) : songs.isError ? (
        <ErrorState message={t(errorKey(songs.error))} retryLabel={t('common.retry')} onRetry={() => void songs.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState sticker="🎶" title={t('songs.emptyTitle')} body={t('songs.emptyBody', { name })} />
      ) : null}

      {ours ? (
        <Animated.View entering={FadeInDown.springify().damping(16)}>
          <View style={{ borderRadius: radius.xl, overflow: 'hidden' }} testID="our-song">
            <LinearGradient colors={dark ? ['#3B2A66', '#5A2E48'] : ['#ECE4FF', '#FDE3EC']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: space[5], gap: space[3] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                <FloatingSticker emoji="🎶" size={64} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="overline" tone="love">
                    {t('songs.ours')}
                  </Text>
                  <Text variant="title" numberOfLines={2}>
                    {isolate(ours.title)}
                  </Text>
                  {ours.artist ? <Text tone="muted">{isolate(ours.artist)}</Text> : null}
                </View>
              </View>
              {ours.note ? (
                <Text variant="quote" style={{ fontSize: 17 }}>
                  {isolate(ours.note)}
                </Text>
              ) : null}
              <SongMeta song={ours} place={placeOf(ours.folder_id)?.title} onPlace={(id) => router.push(`/folder/${id}`)} />
              <View style={{ flexDirection: 'row', gap: space[2] }}>
                <Button
                  label={ours.url ? t('songs.listenOn', { service: SERVICE_NAMES[serviceOf(ours.url) ?? 'spotify'] }) : t('songs.find')}
                  icon={ours.url ? ExternalLink : Search}
                  style={{ flex: 1 }}
                  onPress={() => listen(ours)}
                />
                <IconButton icon={Pencil} label={t('songs.edit')} onPress={() => edit(ours)} />
              </View>
            </LinearGradient>
          </View>
        </Animated.View>
      ) : list.length > 0 ? (
        <Surface tone="accent" lift="flat">
          <Text variant="label" align="center">
            {t('songs.chooseOurs')}
          </Text>
        </Surface>
      ) : null}

      {others.map((s, i) => (
        <Animated.View key={s.id} entering={FadeInDown.delay(Math.min(i, 8) * 40)}>
          <Surface style={{ gap: space[3] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
              <View style={{ width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt }}>
                <Sticker emoji="🎵" size={36} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={2}>
                  {isolate(s.title)}
                </Text>
                {s.artist ? (
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {isolate(s.artist)}
                  </Text>
                ) : null}
              </View>
              <IconButton
                icon={Heart}
                label={t('songs.makeOurs')}
                onPress={() => setOurs.mutate({ id: s.id, on: true }, { onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }) })}
                testID="song-ours"
              />
            </View>
            {s.note ? <Text tone="muted">{isolate(s.note)}</Text> : null}
            <SongMeta song={s} place={placeOf(s.folder_id)?.title} onPlace={(id) => router.push(`/folder/${id}`)} />
            <View style={{ flexDirection: 'row', gap: space[2] }}>
              <Button label={s.url ? t('songs.listen') : t('songs.find')} icon={s.url ? ExternalLink : Search} variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => listen(s)} />
              <IconButton icon={Pencil} label={t('songs.edit')} size={40} onPress={() => edit(s)} />
              <IconButton icon={Trash2} label={t('songs.delete')} size={40} onPress={() => setConfirm(s)} />
            </View>
          </Surface>
        </Animated.View>
      ))}

      {ours ? <Button label={t('songs.unchoose')} variant="ghost" size="sm" onPress={() => setOurs.mutate({ id: ours.id, on: false })} /> : null}

      <Sheet open={draft !== null} onClose={() => setDraft(null)} title={draft?.id ? t('songs.edit') : t('songs.add')}>
        {draft ? (
          <View style={{ gap: space[4] }}>
            <Field label={t('songs.titleLabel')} value={draft.title} onChangeText={(v) => setDraft({ ...draft, title: v })} maxLength={120} testID="song-title" />
            <Field label={t('songs.artistLabel')} value={draft.artist} onChangeText={(v) => setDraft({ ...draft, artist: v })} maxLength={120} testID="song-artist" />
            <Field
              label={t('songs.linkLabel')}
              value={draft.url}
              onChangeText={(v) => setDraft({ ...draft, url: v })}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={500}
              hint={t('songs.linkHint')}
              error={urlOk ? null : t('songs.linkInvalid')}
              testID="song-link"
            />
            <Field label={t('songs.noteLabel')} value={draft.note} onChangeText={(v) => setDraft({ ...draft, note: v })} placeholder={t('songs.notePlaceholder')} multiline maxLength={280} />
            {places.length ? (
              <View style={{ gap: space[2] }}>
                <Text variant="label" tone="muted">
                  {t('songs.placeLabel')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
                  <Chip label={t('songs.noPlace')} selected={draft.folderId === null} onPress={() => setDraft({ ...draft, folderId: null })} />
                  {places.slice(0, 30).map((f) => (
                    <Chip key={f.id} label={f.title} emoji={f.emoji ?? '📍'} selected={draft.folderId === f.id} onPress={() => setDraft({ ...draft, folderId: f.id })} />
                  ))}
                </View>
              </View>
            ) : null}
            <Button label={t('common.save')} full disabled={!ready} loading={save.isPending} onPress={submit} testID="song-save" />
          </View>
        ) : null}
      </Sheet>

      <Sheet open={find !== null} onClose={() => setFind(null)} title={t('songs.findTitle')}>
        <Text tone="muted">{find ? t('songs.findBody', { title: isolate(find.title) }) : ''}</Text>
        {find
          ? searchLinks(find.title, find.artist).map((l) => (
              <Button key={l.service} label={SERVICE_NAMES[l.service]} icon={ExternalLink} variant="secondary" onPress={() => void Linking.openURL(l.url)} />
            ))
          : null}
      </Sheet>

      <Sheet open={confirm !== null} onClose={() => setConfirm(null)} title={t('songs.deleteTitle')}>
        <Text tone="muted">{confirm ? t('songs.deleteBody', { title: isolate(confirm.title), name }) : ''}</Text>
        <Button
          label={t('songs.delete')}
          variant="danger"
          full
          loading={remove.isPending}
          onPress={() => confirm && remove.mutate(confirm.id, { onSuccess: () => setConfirm(null), onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }) })}
        />
      </Sheet>
    </Screen>
  );
}

function SongMeta({ song, place, onPlace }: { song: Song; place?: string; onPlace: (id: string) => void }) {
  const service = serviceOf(song.url);
  if (!place && !service) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
      {place && song.folder_id ? <Chip label={place} icon={MapPin} onPress={() => onPlace(song.folder_id!)} /> : null}
      {service ? <Chip label={SERVICE_NAMES[service]} /> : null}
    </View>
  );
}
