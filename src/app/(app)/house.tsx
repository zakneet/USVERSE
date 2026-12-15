import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Info, MoreHorizontal, Plus, Star } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Button, EmptyState, ErrorState, Field, IconButton, ListRow, OrbitLoader, Screen, Sheet, Surface, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { keys } from '@/features/couple/api';
import { newId } from '@/features/house/editor/actions';
import { forgetProjectCache } from '@/features/house/editor/useHouseProject';
import { PlanThumb } from '@/features/house/editor/ui/PlanThumb';
import { TEMPLATES, templateNames, templateOps, type TemplateId } from '@/features/house/editor/templates';
import { deriveLevels } from '@/features/house/model/derive';
import type { HouseDoc } from '@/features/house/model/types';
import { SupabaseHouseTransport } from '@/features/house/sync/supabaseTransport';
import { useSession } from '@/features/session/store';
import { formatArea, relativeDays } from '@/i18n/format';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type ProjectRow = { id: string; name: string; style: string | null; favorite: boolean; rev: number; updated_at: string; doc: HouseDoc };

function useHouseProjects() {
  return useQuery({
    queryKey: [...keys.projects, 'full'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('house_projects')
        .select('id, name, style, favorite, rev, updated_at, doc')
        .order('favorite', { ascending: false })
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return data as ProjectRow[];
    },
  });
}

function summary(doc: HouseDoc) {
  const levels = deriveLevels(doc);
  let rooms = 0;
  let area = 0;
  for (const l of levels)
    for (const r of l.rooms) {
      rooms++;
      area += r.area;
    }
  return { floors: levels.length, rooms, area };
}

export default function HouseProjects() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors, dark } = useTheme();
  const { width } = useWindowDimensions();
  const couple = useSession((s) => s.couple);
  const projects = useHouseProjects();
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState<ProjectRow | null>(null);
  const cols = width > 1000 ? 3 : width > 640 ? 2 : 1;
  const cardW = (Math.min(width, 1200) - space[5] * 2 - space[3] * (cols - 1)) / cols;

  const toggleFav = useMutation({
    mutationFn: async (p: ProjectRow) => {
      const { error } = await supabase.from('house_projects').update({ favorite: !p.favorite }).eq('id', p.id);
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.projects }),
  });

  return (
    <Screen
      eyebrow={t('house.eyebrow')}
      title={t('house.title')}
      right={<Button label={t('house.newProject')} icon={Plus} size="sm" onPress={() => setCreating(true)} testID="new-project" />}
    >
      <Text variant="quote" tone="muted">
        {t('house.tagline')}
      </Text>
      {projects.isLoading ? (
        <OrbitLoader label={t('common.loading')} />
      ) : projects.error ? (
        <ErrorState message={t(errorKey(projects.error))} retryLabel={t('common.retry')} onRetry={() => projects.refetch()} />
      ) : !projects.data?.length ? (
        <EmptyState art="house" title={t('house.emptyTitle')} body={t('house.emptyBody')} action={t('house.newProject')} onAction={() => setCreating(true)} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
          {projects.data.map((p, i) => {
            const s = summary(p.doc);
            return (
              <Animated.View key={p.id} entering={FadeInDown.delay(i * 40)} style={{ width: cardW }}>
                <Tap onPress={() => router.push(`/house/${p.id}`)} pressScale={0.98} accessibilityLabel={p.name} testID={`project-${i}`}>
                  <Surface lift="soft" padded={false} style={{ overflow: 'hidden' }}>
                    <View style={{ height: 170, backgroundColor: dark ? colors.studioBg : '#F4EFE6' }}>
                      <PlanThumb doc={p.doc} width={cardW} height={170} ink={dark ? '#E9E3EE' : '#3A3140'} paper={dark ? colors.studioBg : '#F4EFE6'} />
                      <View style={{ position: 'absolute', top: space[2], right: space[2], flexDirection: 'row', gap: space[1] }}>
                        <IconButton
                          icon={Star}
                          tone="glass"
                          size={36}
                          label={p.favorite ? t('house.unfavorite') : t('house.favorite')}
                          active={p.favorite}
                          color={p.favorite ? colors.love : undefined}
                          onPress={() => toggleFav.mutate(p)}
                        />
                        <IconButton icon={MoreHorizontal} tone="glass" size={36} label={t('house.projectMenu')} onPress={() => setMenu(p)} />
                      </View>
                    </View>
                    <View style={{ padding: space[4], gap: 2 }}>
                      <Text variant="subhead" numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text variant="caption" tone="muted">
                        {[t('house.floors', { count: s.floors }), t('house.rooms', { count: s.rooms }), s.area > 0 ? formatArea(s.area, i18n.language) : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                      <Text variant="caption" tone="subtle">
                        {t('house.lastEdited', { when: relativeDays(-Math.round((Date.now() - Date.parse(p.updated_at)) / 86400000), i18n.language) })}
                      </Text>
                    </View>
                  </Surface>
                </Tap>
              </Animated.View>
            );
          })}
        </View>
      )}
      <Surface tone="sunken" style={{ flexDirection: 'row', gap: space[3], alignItems: 'flex-start' }}>
        <Info size={18} color={colors.textMuted} />
        <Text variant="caption" tone="muted" style={{ flex: 1 }}>
          {t('house.disclaimer')}
        </Text>
      </Surface>
      <NewProjectSheet
        open={creating}
        coupleId={couple?.id}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false);
          void qc.invalidateQueries({ queryKey: keys.projects });
          router.push(`/house/${id}`);
        }}
      />
      <ProjectMenu project={menu} onClose={() => setMenu(null)} />
    </Screen>
  );
}

function NewProjectSheet({ open, coupleId, onClose, onCreated }: { open: boolean; coupleId?: string; onClose: () => void; onCreated: (id: string) => void }) {
  const { t } = useTranslation();
  const { colors, accent } = useTheme();
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<TemplateId>('cottage');
  const create = useMutation({
    mutationFn: async () => {
      if (!coupleId) throw new Error('not_paired');
      const id = newId();
      const title = name.trim() || t('house.defaultName');
      const { error } = await supabase.from('house_projects').insert({ id, couple_id: coupleId, name: title, style: template });
      if (error) throw error;
      // The starting point goes through the same op pipeline as every edit, so history and sync stay exact.
      const ops = templateOps(template, templateNames(t));
      const transport = new SupabaseHouseTransport(supabase);
      for (let i = 0; i < ops.length; i += 600) {
        const res = await transport.submit(id, { id: newId(), ops: ops.slice(i, i + 600), label: 'template' });
        if (res.status === 'conflict') throw new Error('conflict');
      }
      return id;
    },
    onSuccess: (id) => {
      setName('');
      onCreated(id);
    },
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('house.newProject')}
      footer={<Button label={t('house.create')} full loading={create.isPending} onPress={() => create.mutate()} testID="create-project" />}
    >
      <Field label={t('house.projectName')} placeholder={t('house.defaultName')} value={name} onChangeText={setName} maxLength={80} testID="project-name" />
      <Text variant="label" tone="muted">
        {t('house.startFrom')}
      </Text>
      <View style={{ gap: space[2] }}>
        {TEMPLATES.map((id) => {
          const on = template === id;
          return (
            <Tap
              key={id}
              onPress={() => setTemplate(id)}
              haptic="select"
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              testID={`template-${id}`}
              style={{
                padding: space[4],
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: on ? accent.base : colors.border,
                backgroundColor: on ? accent.soft : colors.surface,
                gap: 2,
              }}
            >
              <Text variant="bodyStrong">{t(`house.template.${id}`)}</Text>
              <Text variant="caption" tone="muted">
                {t(`house.template.${id}Hint`)}
              </Text>
            </Tap>
          );
        })}
      </View>
    </Sheet>
  );
}

function ProjectMenu({ project, onClose }: { project: ProjectRow | null; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [mode, setMode] = useState<'menu' | 'rename' | 'delete'>('menu');
  const [name, setName] = useState('');
  const close = () => {
    setMode('menu');
    onClose();
  };
  const rename = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('house_projects').update({ name: name.trim() }).eq('id', project!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.projects });
      close();
    },
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('house_projects').delete().eq('id', project!.id);
      if (error) throw error;
      await forgetProjectCache(project!.id);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.projects });
      toast({ title: t('house.deleted') });
      close();
    },
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });

  return (
    <Sheet open={!!project} onClose={close} title={project?.name}>
      {mode === 'menu' ? (
        <View>
          <ListRow
            title={t('common.rename')}
            onPress={() => {
              setName(project?.name ?? '');
              setMode('rename');
            }}
          />
          <ListRow title={t('house.deleteProject')} danger onPress={() => setMode('delete')} />
        </View>
      ) : mode === 'rename' ? (
        <View style={{ gap: space[3] }}>
          <Field label={t('house.projectName')} value={name} onChangeText={setName} maxLength={80} autoFocus />
          <Button label={t('common.save')} disabled={!name.trim()} loading={rename.isPending} onPress={() => rename.mutate()} />
        </View>
      ) : (
        <View style={{ gap: space[3] }}>
          <Text tone="muted">{t('house.deleteProjectBody')}</Text>
          <Button label={t('house.deleteProject')} variant="danger" loading={remove.isPending} onPress={() => remove.mutate()} />
          <Button label={t('common.cancel')} variant="ghost" onPress={() => setMode('menu')} />
        </View>
      )}
    </Sheet>
  );
}
