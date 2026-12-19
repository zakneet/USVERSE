import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Bell, Camera, ChevronRight, Images, Lock, MapPin, Mic, Music2, NotebookPen, Pencil, Play, Plus, Smile, Trash2, Users } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Button, EmptyState, ErrorState, Field, haptic, IconButton, ListRow, OrbitLoader, Screen, Segmented, Sheet, Surface, Tap, Text, toast, Sticker } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { keys, useFolder, useItems } from '@/features/couple/api';
import { askNotifications } from '@/features/places/reminders';
import { FolderForm, type FolderDraft } from '@/features/places/FolderForm';
import { addDeviceItem, deleteMedia, extFor, listDeviceItems, removeDeviceFolder, removeDeviceItem, storagePathFor, uploadMedia, type DeviceItem } from '@/features/places/media';
import { MemoryTile, tileId, type Tile } from '@/features/places/MemoryTile';
import { MemoryViewer } from '@/features/places/MemoryViewer';
import { useSession } from '@/features/session/store';
import { useSongs } from '@/features/songs/api';
import { sortSongs } from '@/features/songs/model';
import { uploadVoice, removeVoice, type Recording } from '@/features/voice/upload';
import { VoiceRecorder } from '@/features/voice/ui';
import { formatCalendarDate } from '@/i18n/format';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const STICKERS = ['💌', '🌷', '🧸', '🎀', '🍓', '🌈', '⭐', '🐱', '🐶', '🦋', '🍰', '☕', '🌙', '🫶', '🥂', '🎈'];
const isNative = Platform.OS !== 'web';

function confirmAsync(title: string, message: string, ok: string, cancel: string) {
  if (!isNative) return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise<boolean>((resolve) =>
    Alert.alert(title, message, [
      { text: cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export default function FolderScreen() {
  const { id, rewind } = useLocalSearchParams<{ id: string; rewind?: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors, accent } = useTheme();
  const { width } = useWindowDimensions();
  const me = useSession((s) => s.profile)!;
  const partner = useSession((s) => s.partner);
  const couple = useSession((s) => s.couple)!;
  const folder = useFolder(id);
  const items = useItems(id);
  const [deviceItems, setDeviceItems] = useState<DeviceItem[]>([]);
  const [uploading, setUploading] = useState<Extract<Tile, { source: 'uploading' }>[]>([]);
  const [destination, setDestination] = useState<'shared' | 'device'>('shared');
  const [viewer, setViewer] = useState<number | null>(null);
  const [slideshow, setSlideshow] = useState(rewind === '1');
  const [editOpen, setEditOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const songs = useSongs();
  const placeSongs = useMemo(() => sortSongs((songs.data ?? []).filter((s) => s.folder_id === id)), [songs.data, id]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const cols = width > 900 ? 5 : width > 600 ? 4 : 3;

  const refreshDevice = useCallback(() => {
    void listDeviceItems(id).then(setDeviceItems);
  }, [id]);
  useEffect(refreshDevice, [refreshDevice]);

  const tiles: Tile[] = useMemo(() => {
    const shared: Tile[] = (items.data ?? []).map((item) => ({ source: 'shared', item }));
    const device: Tile[] = deviceItems.map((item) => ({ source: 'device', item }));
    const all = [...shared, ...device].sort((a, b) => {
      const ta = a.source === 'shared' ? a.item.created_at : a.source === 'device' ? a.item.createdAt : '';
      const tb = b.source === 'shared' ? b.item.created_at : b.source === 'device' ? b.item.createdAt : '';
      return ta.localeCompare(tb);
    });
    return [...all, ...uploading];
  }, [items.data, deviceItems, uploading]);
  const viewable = tiles.filter((x): x is Exclude<Tile, { source: 'uploading' }> => x.source !== 'uploading');

  // Opened from a "rewind" reminder: start the slideshow once memories load.
  useEffect(() => {
    if (rewind === '1' && viewable.length && viewer === null) {
      setViewer(0);
      setSlideshow(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rewind, viewable.length]);

  const f = folder.data;
  const mine = f?.created_by === me.id;
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: keys.items(id) });
    void qc.invalidateQueries({ queryKey: keys.itemCounts });
  };

  async function pick(camera: boolean) {
    if (!f) return;
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast({ title: t('places.mediaDenied'), tone: 'warning' });
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images', 'videos'], quality: 0.82, videoMaxDuration: 120, allowsMultipleSelection: !camera, selectionLimit: 20, exif: false };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled) return;
    for (const asset of res.assets) {
      const kind = asset.type === 'video' ? 'video' : 'photo';
      const mime = asset.mimeType ?? (kind === 'video' ? 'video/mp4' : 'image/jpeg');
      if (destination === 'device' && isNative) {
        await addDeviceItem(id, { uri: asset.uri, mime, kind, width: asset.width, height: asset.height }, null);
        refreshDevice();
        continue;
      }
      const tempId = randomUUID();
      setUploading((u) => [...u, { source: 'uploading', id: tempId, uri: asset.uri, kind }]);
      try {
        const path = storagePathFor(couple.id, id, f.is_private, me.id, extFor(mime));
        await uploadMedia(path, asset.uri, mime);
        const { error } = await supabase
          .from('memory_items')
          .insert({
            couple_id: couple.id,
            folder_id: id,
            kind,
            storage_path: path,
            mime,
            width: asset.width ?? null,
            height: asset.height ?? null,
            duration_ms: asset.duration ? Math.round(asset.duration) : null,
            taken_at: null,
          });
        if (error) {
          await deleteMedia(path);
          throw error;
        }
      } catch (e) {
        toast({ title: t('places.uploadFailed'), body: t(errorKey(e)), tone: 'danger' });
      } finally {
        setUploading((u) => u.filter((x) => x.id !== tempId));
        invalidate();
      }
    }
    haptic('success');
  }

  async function addText(kind: 'note' | 'sticker', value: string) {
    setBusy(true);
    const { error } = await supabase.from('memory_items').insert({ couple_id: couple.id, folder_id: id, kind, body: kind === 'note' ? value : null, sticker: kind === 'sticker' ? value : null });
    setBusy(false);
    if (error) toast({ title: t(errorKey(error)), tone: 'danger' });
    else {
      haptic('success');
      invalidate();
      setNote('');
      setNoteOpen(false);
      setStickerOpen(false);
    }
  }

  async function addVoice(rec: Recording) {
    if (!f) return;
    setBusy(true);
    try {
      // Same place as photos: the folder's own path, or my private path in a private folder.
      const { path, mime } = await uploadVoice(f.is_private ? `${couple.id}/private/${me.id}` : `${couple.id}/${id}`, rec);
      const { error } = await supabase.from('memory_items').insert({ couple_id: couple.id, folder_id: id, kind: 'audio', storage_path: path, mime, duration_ms: Math.round(rec.ms) });
      if (error) {
        await removeVoice(path);
        throw error;
      }
      haptic('success');
      setVoiceOpen(false);
    } catch (e) {
      toast({ title: t('places.uploadFailed'), body: t(errorKey(e)), tone: 'danger' });
    } finally {
      setBusy(false);
      invalidate();
    }
  }

  async function removeTile(tile: Tile) {
    const ok = await confirmAsync(t('places.deleteMemory'), t('places.deleteMemoryBody'), t('common.delete'), t('common.cancel'));
    if (!ok) return;
    setViewer(null);
    if (tile.source === 'device') {
      await removeDeviceItem(id, tile.item.id);
      refreshDevice();
    } else if (tile.source === 'shared') {
      const { error } = await supabase.from('memory_items').delete().eq('id', tile.item.id);
      if (error) toast({ title: t(errorKey(error)), tone: 'danger' });
      else if (tile.item.storage_path) await deleteMedia(tile.item.storage_path);
      invalidate();
    }
  }

  async function saveEdit(d: FolderDraft) {
    setBusy(true);
    const { error } = await supabase
      .from('memory_folders')
      .update({
        title: d.title.trim(),
        place_name: d.place_name?.trim() || null,
        place_detail: d.place_detail,
        latitude: d.latitude,
        longitude: d.longitude,
        visited_on: d.visited_on,
        emoji: d.emoji,
        tint: d.tint,
      })
      .eq('id', id);
    if (!error && mine && f && d.is_private !== f.is_private) await supabase.rpc('set_folder_privacy', { p_folder: id, p_private: d.is_private });
    setBusy(false);
    if (error) toast({ title: t(errorKey(error)), tone: 'danger' });
    else {
      setEditOpen(false);
      void qc.invalidateQueries({ queryKey: keys.folder(id) });
      void qc.invalidateQueries({ queryKey: keys.folders });
    }
  }

  async function deleteFolder() {
    const ok = await confirmAsync(t('places.deleteFolder'), t('places.deleteFolderBody'), t('common.delete'), t('common.cancel'));
    if (!ok) return;
    const paths = (items.data ?? []).filter((i) => i.author_id === me.id && i.storage_path).map((i) => i.storage_path!);
    if (paths.length) await supabase.storage.from('memories').remove(paths);
    const { error } = await supabase.from('memory_folders').delete().eq('id', id);
    if (error) {
      toast({ title: t(errorKey(error)), tone: 'danger' });
      return;
    }
    await removeDeviceFolder(id);
    void qc.invalidateQueries({ queryKey: keys.folders });
    router.back();
  }

  if (folder.isLoading) {
    return (
      <Screen back>
        <OrbitLoader label={t('common.loading')} />
      </Screen>
    );
  }
  if (folder.error || !f) {
    return (
      <Screen back>
        <ErrorState message={t(errorKey(folder.error))} retryLabel={t('common.retry')} onRetry={() => folder.refetch()} />
      </Screen>
    );
  }

  const authorOf = (tile: Tile) => {
    if (tile.source !== 'shared') return me;
    return tile.item.author_id === me.id ? me : partner;
  };

  return (
    <Screen
      back
      right={<IconButton icon={Pencil} label={t('places.editFolder')} onPress={() => setEditOpen(true)} />}
      background={<View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 280, backgroundColor: f.tint ?? accent.soft, opacity: 0.8 }} />}
    >
      <Animated.View entering={FadeInDown.duration(450)} style={{ gap: space[2] }}>
        <Sticker emoji={f.emoji ?? '📍'} size={70} />
        <Text variant="title" color="#2B1A22" accessibilityRole="header">
          {f.title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
          {f.place_name ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <MapPin size={14} color="#5E4669" />
              <Text variant="label" color="#5E4669">
                {[f.place_name, f.place_detail].filter(Boolean).join(' · ')}
              </Text>
            </View>
          ) : null}
          <Text variant="label" color="#5E4669">
            {formatCalendarDate(f.visited_on, i18n.language, 'long')}
          </Text>
          {f.is_private ? <Lock size={14} color="#5E4669" /> : null}
        </View>
      </Animated.View>

      {viewable.length > 1 ? (
        <Button
          label={t('places.rewind')}
          icon={Play}
          variant="love"
          onPress={() => {
            setSlideshow(true);
            setViewer(0);
          }}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : null}

      <Surface style={{ gap: space[3] }}>
        {isNative ? (
          <Segmented
            value={destination}
            onChange={setDestination}
            options={[
              { value: 'shared', label: f.is_private ? t('places.saveToFolder') : t('places.shareWith', { name: partner?.display_name ?? '' }), icon: Users },
              { value: 'device', label: t('places.phoneOnly'), icon: Lock },
            ]}
          />
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          <AddButton icon={Images} label={t('places.addMedia')} onPress={() => pick(false)} testID="add-media" />
          {isNative ? <AddButton icon={Camera} label={t('places.camera')} onPress={() => pick(true)} /> : null}
          <AddButton icon={NotebookPen} label={t('places.addNote')} onPress={() => setNoteOpen(true)} disabled={destination === 'device'} testID="add-note" />
          <AddButton icon={Mic} label={t('places.addVoice')} onPress={() => setVoiceOpen(true)} disabled={destination === 'device'} testID="add-voice" />
          <AddButton icon={Smile} label={t('places.addSticker')} onPress={() => setStickerOpen(true)} disabled={destination === 'device'} />
        </View>
        {destination === 'device' ? (
          <Text variant="caption" tone="subtle">
            {t('places.phoneOnlyHint')}
          </Text>
        ) : null}
      </Surface>

      {items.isLoading ? (
        <OrbitLoader />
      ) : tiles.length === 0 ? (
        <EmptyState sticker="🎀" title={t('places.folderEmptyTitle')} body={t('places.folderEmptyBody')} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
          {tiles.map((tile) => (
            <View key={tileId(tile)} style={{ width: `${100 / cols - 3}%`, flexGrow: 0 }}>
              <MemoryTile
                tile={tile}
                author={authorOf(tile)}
                onPress={() => {
                  setSlideshow(false);
                  setViewer(viewable.findIndex((v) => tileId(v) === tileId(tile)));
                }}
              />
            </View>
          ))}
        </View>
      )}

      {!f.is_private ? (
        <Surface style={{ gap: space[2] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            <Sticker emoji="🎶" size={30} />
            <Text variant="subhead" style={{ flex: 1 }}>
              {t('places.songsTitle')}
            </Text>
            <IconButton icon={Plus} label={t('songs.add')} size={36} onPress={() => router.push({ pathname: '/songs', params: { folder: id, add: '1' } })} testID="folder-add-song" />
          </View>
          {placeSongs.length ? (
            placeSongs.map((song) => (
              <Tap
                key={song.id}
                onPress={() => router.push('/songs')}
                accessibilityLabel={[song.title, song.artist].filter(Boolean).join(', ')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: space[2] }}
              >
                <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: accent.soft }}>
                  <Music2 size={18} color={accent.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {song.title}
                  </Text>
                  {song.artist ? (
                    <Text variant="caption" tone="muted" numberOfLines={1}>
                      {song.artist}
                    </Text>
                  ) : null}
                </View>
                <ChevronRight size={18} color={colors.textSubtle} style={i18n.dir() === 'rtl' ? { transform: [{ scaleX: -1 }] } : undefined} />
              </Tap>
            ))
          ) : (
            <Text variant="caption" tone="subtle">
              {t('places.songsEmpty')}
            </Text>
          )}
        </Surface>
      ) : null}

      <MemoryViewer
        tiles={viewable}
        index={viewer}
        onIndex={setViewer}
        onClose={() => {
          setViewer(null);
          setSlideshow(false);
        }}
        authorOf={authorOf}
        slideshow={slideshow}
        canDelete={(tile) => tile.source === 'device' || (tile.source === 'shared' && tile.item.author_id === me.id)}
        onDelete={removeTile}
        onCover={async (tile) => {
          if (tile.source !== 'shared') return;
          await supabase.from('memory_folders').update({ cover_item_id: tile.item.id }).eq('id', id);
          toast({ title: t('places.coverSet') });
          void qc.invalidateQueries({ queryKey: keys.folders });
        }}
      />

      <Sheet open={noteOpen} onClose={() => setNoteOpen(false)} title={t('places.addNote')}>
        <Field label={t('places.noteLabel')} value={note} onChangeText={setNote} multiline maxLength={4000} placeholder={t('places.notePlaceholder')} testID="note-body" />
        <Button label={t('common.save')} onPress={() => addText('note', note.trim())} loading={busy} disabled={!note.trim()} testID="note-save" />
      </Sheet>

      <Sheet open={voiceOpen} onClose={() => !busy && setVoiceOpen(false)} title={t('places.addVoice')}>
        <VoiceRecorder onDone={addVoice} doneLabel={t('common.save')} />
        {busy ? <OrbitLoader size={28} /> : null}
      </Sheet>

      <Sheet open={stickerOpen} onClose={() => setStickerOpen(false)} title={t('places.addSticker')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {STICKERS.map((s) => (
            <Tap
              key={s}
              haptic="medium"
              onPress={() => addText('sticker', s)}
              accessibilityLabel={s}
              style={{ width: 64, height: 64, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt }}
            >
              <Sticker emoji={s} size={46} />
            </Tap>
          ))}
        </View>
      </Sheet>

      <Sheet open={editOpen} onClose={() => setEditOpen(false)} title={t('places.editFolder')}>
        <FolderForm
          submitLabel={t('common.save')}
          busy={busy}
          allowPrivacy={mine}
          onSubmit={saveEdit}
          initial={{
            title: f.title,
            place_name: f.place_name,
            place_detail: f.place_detail,
            latitude: f.latitude,
            longitude: f.longitude,
            visited_on: f.visited_on,
            emoji: f.emoji ?? '📍',
            tint: f.tint ?? accent.soft,
            is_private: f.is_private,
          }}
        />
        <Surface lift="flat" tone="alt">
          <ListRow
            icon={Bell}
            title={t('places.remindMe')}
            subtitle={t('places.remindMeHint')}
            onPress={async () => {
              await askNotifications();
              setEditOpen(false);
              router.push('/settings/reminders');
            }}
          />
        </Surface>
        {mine ? <Button label={t('places.deleteFolder')} icon={Trash2} variant="danger" onPress={deleteFolder} /> : null}
      </Sheet>
    </Screen>
  );
}

function AddButton({ icon: Icon, label, onPress, disabled, testID }: { icon: typeof Images; label: string; onPress: () => void; disabled?: boolean; testID?: string }) {
  const { colors } = useTheme();
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      testID={testID}
      style={{
        flexGrow: 1,
        minWidth: 120,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[2],
        paddingHorizontal: space[3],
        height: 48,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      <Icon size={18} color={colors.text} />
      <Text variant="label">{label}</Text>
    </Tap>
  );
}
