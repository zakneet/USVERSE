import { Check, MapPin, RotateCcw, Send, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TextInput, View } from 'react-native';
import { Avatar, Chip, EmptyState, IconButton, OrbitLoader, Segmented, Sheet, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { useAddComment, useDeleteComment, useResolveComment, type HouseComment } from '@/features/house/comments';
import type { Entity, HouseDoc } from '@/features/house/model/types';
import { useSession } from '@/features/session/store';
import { formatInstant, isolate } from '@/i18n/format';
import { errorKey } from '@/lib/errors';

type TFn = ReturnType<typeof useTranslation>['t'];

/** What a comment can be pinned to: anything in the plan with a stable id, on a level. */
export function commentTarget(doc: HouseDoc, id: string | null): { label: (t: TFn) => string; level: string | null } | null {
  if (!id) return null;
  const e = doc[id] as Entity | undefined;
  if (!e) return null;
  switch (e.type) {
    case 'wall':
      return { label: (t) => t('house.inspector.wall'), level: e.level };
    case 'opening': {
      const wall = doc[e.wall] as Entity | undefined;
      return { label: (t) => t(`house.opening.${e.kind}`), level: wall?.type === 'wall' ? wall.level : null };
    }
    case 'item':
      return { label: (t) => e.name || t(`house.item.${e.cat}`), level: e.level };
    case 'room':
      return { label: (t) => e.name || t('house.inspector.room'), level: e.level };
    case 'area':
      return { label: (t) => t(`house.area.${e.kind}`), level: e.level };
    case 'stair':
      return { label: (t) => t(`house.stair.${e.kind}`), level: e.level };
    case 'roof':
      return { label: (t) => t(`house.roof.${e.kind}`), level: e.level };
    case 'level':
      return { label: () => e.name, level: id };
    default:
      return null;
  }
}

/**
 * The house's comment thread. A comment can be pinned to what is selected in
 * the editor; tapping the pin jumps back to it. Either partner can mark a
 * comment done; only its author can delete it.
 */
export function CommentsSheet({
  open,
  onClose,
  projectId,
  doc,
  comments,
  loading,
  selection,
  onJump,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  doc: HouseDoc;
  comments: HouseComment[];
  loading: boolean;
  selection: string | null;
  onJump: (id: string, level: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const [view, setView] = useState<'open' | 'done'>('open');
  const [text, setText] = useState('');
  const [unpinned, setUnpinned] = useState<string | null>(null);
  const add = useAddComment(projectId);
  const resolve = useResolveComment(projectId);
  const remove = useDeleteComment(projectId);

  const target = commentTarget(doc, selection);
  const pinned = target && unpinned !== selection ? selection : null;
  const openList = comments.filter((c) => !c.resolved_at);
  const doneList = comments.filter((c) => c.resolved_at);
  const list = view === 'open' ? openList : [...doneList].reverse();
  const fail = (e: unknown) => toast({ title: t(errorKey(e)), tone: 'danger' });

  function send() {
    const body = text.trim();
    if (!body) return;
    add.mutate(
      { body, entity: pinned },
      {
        onSuccess: () => {
          setText('');
          setView('open');
        },
        onError: fail,
      },
    );
  }

  const composer = (
    <View style={{ gap: space[2] }}>
      {target ? (
        <View style={{ flexDirection: 'row' }}>
          <Chip icon={MapPin} label={t('house.comments.about', { what: isolate(target.label(t)) })} selected={!!pinned} onPress={() => setUnpinned(pinned ? selection : null)} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space[2] }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t('house.comments.placeholder')}
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel={t('house.comments.label')}
          multiline
          maxLength={1000}
          testID="comment-input"
          style={{
            flex: 1,
            minHeight: 48,
            maxHeight: 120,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            color: colors.text,
            paddingHorizontal: space[4],
            paddingVertical: space[3],
            fontSize: 16,
            textAlign: 'auto',
          }}
        />
        <IconButton icon={Send} label={t('house.comments.send')} tone="primary" mirror={i18n.dir() === 'rtl'} disabled={!text.trim() || add.isPending} onPress={send} testID="comment-send" />
      </View>
    </View>
  );

  return (
    <Sheet open={open} onClose={onClose} title={t('house.comments.title')} footer={composer}>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'open', label: t('house.comments.open', { count: openList.length }) },
          { value: 'done', label: t('house.comments.done', { count: doneList.length }) },
        ]}
      />
      {loading ? (
        <OrbitLoader />
      ) : list.length === 0 ? (
        <EmptyState art="house" title={view === 'open' ? t('house.comments.emptyTitle') : t('house.comments.emptyDone')} body={view === 'open' ? t('house.comments.emptyBody') : undefined} />
      ) : (
        <View style={{ gap: space[3] }}>
          {list.map((c) => {
            const mine = c.author_id === me?.id;
            const who = mine ? me : partner;
            const name = mine ? t('house.you') : partner?.nickname || partner?.display_name || t('house.partner');
            const pin = c.entity_id ? commentTarget(doc, c.entity_id) : null;
            return (
              <View
                key={c.id}
                testID="comment"
                style={{ flexDirection: 'row', gap: space[3], padding: space[3], borderRadius: radius.lg, backgroundColor: colors.surfaceSunken, opacity: c.resolved_at ? 0.75 : 1 }}
              >
                <Avatar spec={who?.avatar} accent={who?.accent} size={32} ring={false} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text variant="caption" tone="muted">
                    {`${isolate(name)} · ${formatInstant(new Date(c.created_at), i18n.language)}`}
                  </Text>
                  <Text>{isolate(c.body)}</Text>
                  {c.entity_id ? (
                    <View style={{ flexDirection: 'row', marginTop: 2 }}>
                      {pin ? (
                        <Chip
                          icon={MapPin}
                          label={isolate(pin.label(t))}
                          onPress={() => {
                            onJump(c.entity_id!, pin.level);
                            onClose();
                          }}
                        />
                      ) : (
                        <Text variant="caption" tone="subtle">
                          {t('house.comments.gone')}
                        </Text>
                      )}
                    </View>
                  ) : null}
                </View>
                <View style={{ gap: space[1] }}>
                  <IconButton
                    icon={c.resolved_at ? RotateCcw : Check}
                    size={36}
                    tone="plain"
                    label={c.resolved_at ? t('house.comments.reopen') : t('house.comments.markDone')}
                    onPress={() => resolve.mutate({ id: c.id, done: !c.resolved_at }, { onError: fail })}
                    testID="comment-resolve"
                  />
                  {mine ? <IconButton icon={Trash2} size={36} tone="plain" color={colors.danger} label={t('common.delete')} onPress={() => remove.mutate(c.id, { onError: fail })} /> : null}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </Sheet>
  );
}
