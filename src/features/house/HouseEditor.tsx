import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Armchair,
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronLeft,
  Clapperboard,
  CloudOff,
  DoorOpen,
  Eye,
  History,
  Layers,
  MessageCircle,
  MousePointer2,
  Orbit,
  PenLine,
  PersonStanding,
  Redo2,
  ScanEye,
  Share2,
  SlidersHorizontal,
  SquareDashed,
  Trees,
  Undo2,
  X,
  type LucideIcon,
  MoreHorizontal,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Chip, ErrorState, IconButton, ListRow, OrbitLoader, Segmented, Sheet, SwitchRow, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, elevation, radius, space } from '@/design/tokens';
import { keys } from '@/features/couple/api';
import { addLevelOps, deleteOps } from '@/features/house/editor/actions';
import { useHouseComments } from '@/features/house/comments';
import { useEditorController } from '@/features/house/editor/controller';
import { usePresence } from '@/features/house/editor/presence';
import { useEditor, type Tool } from '@/features/house/editor/store';
import { ROOM_KINDS } from '@/features/house/editor/templates';
import { CatalogSheet } from '@/features/house/editor/ui/CatalogSheet';
import { CommentsSheet, commentTarget } from '@/features/house/editor/ui/CommentsSheet';
import { ExportSheet, fileSlug } from '@/features/house/editor/ui/ExportSheet';
import { PhotoOverlay } from '@/features/house/editor/ui/PhotoOverlay';
import { DraftCard, helperFurnish, ProposalCard, useProposals } from '@/features/house/editor/ui/Helper';
import { Inspector, LevelPanel } from '@/features/house/editor/ui/Inspector';
import { VersionsSheet } from '@/features/house/editor/ui/VersionsSheet';
import { ViewSheet } from '@/features/house/editor/ui/ViewSheet';
import { useHouseProject } from '@/features/house/editor/useHouseProject';
import { roomAt, type RoomInfo } from '@/features/house/model/derive';
import { bounds, labelPoint } from '@/features/house/model/geometry';
import { applyOps } from '@/features/house/model/ops';
import type { AreaKind, HouseOp, OpeningKind, StairKind, Vec2 } from '@/features/house/model/types';
import { PlanView } from '@/features/house/plan/PlanView';
import { CameraRig, type CameraMode } from '@/features/house/scene/CameraRig';
import { usePhoto } from '@/features/house/scene/photo';
import { Viewport3D, WalkPad } from '@/features/house/scene/Viewport3D';
import { releaseWorld } from '@/features/world/release';
import { useSession } from '@/features/session/store';
import { formatArea, formatLength } from '@/i18n/format';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const OPENING_KINDS: OpeningKind[] = ['door', 'double-door', 'sliding-door', 'french-door', 'arch', 'window', 'full-window', 'bay-window'];
const AREA_KINDS: AreaKind[] = ['terrace', 'pool', 'deck', 'lawn', 'path', 'driveway', 'garden-bed', 'balcony'];
const STAIR_KINDS: StairKind[] = ['straight', 'floating', 'l-shape', 'spiral'];
const CAMERAS: { mode: CameraMode; icon: LucideIcon }[] = [
  { mode: 'orbit', icon: Orbit },
  { mode: 'top', icon: ScanEye },
  { mode: 'iso', icon: Layers },
  { mode: 'walk', icon: PersonStanding },
  { mode: 'cinematic', icon: Clapperboard },
];

type Rail = 'select' | 'wall' | 'room' | 'opening' | 'area' | 'stair' | 'library';

export function HouseEditor() {
  useEffect(releaseWorld, []);
  const { id } = useLocalSearchParams<{ id: string }>();
  const projectId = String(id);
  const { t, i18n } = useTranslation();
  const { colors, dark, accent, rtl } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  // Phones fold view/versions/export into one menu so the top bar never overflows.
  const compact = width < 600;
  const me = useSession((s) => s.profile);
  const partnerProfile = useSession((s) => s.partner);
  const couple = useSession((s) => s.couple);
  const partnerName = partnerProfile?.nickname || partnerProfile?.display_name || t('house.partner');
  const partnerColor = partnerProfile ? (accents[partnerProfile.accent]?.base ?? colors.love) : colors.love;
  const units = useCallback((m: number) => formatLength(m, i18n.language), [i18n.language]);
  const area = useCallback((m2: number) => formatArea(m2, i18n.language), [i18n.language]);

  const project = useQuery({
    queryKey: [...keys.projects, 'one', projectId],
    queryFn: async () => {
      const { data, error } = await supabase.from('house_projects').select('id, name').eq('id', projectId).single();
      if (error) throw error;
      return data as { id: string; name: string };
    },
  });

  const ed = useEditor();
  useEffect(() => {
    useEditor.getState().reset();
  }, [projectId]);

  const house = useHouseProject(
    projectId,
    (_c, label) => toast({ title: t('house.conflictTitle'), body: t('house.conflictBody', { what: label ? t(`house.op.${label}`, { defaultValue: label }) : '' }), tone: 'warning' }),
    (author, label) => {
      if (author && author !== me?.id && label === 'restore') toast({ title: t('house.partnerRestored', { name: partnerName }) });
    },
  );
  const presence = usePresence(couple?.id, projectId, me?.id);
  const partner = presence.partner;
  const [helperPreview, setHelperPreview] = useState<HouseOp[] | null>(null);
  const cursor = useRef<Vec2 | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (!hint) return;
    const tm = setTimeout(() => setHint(null), 2600);
    return () => clearTimeout(tm);
  }, [hint]);

  const ctl = useEditorController({
    doc: house.doc,
    apply: house.apply,
    roomName: (k) => t(`house.room.${k}`),
    units,
    onPointer: (p) => {
      cursor.current = p;
      shareNow();
    },
    onHint: (k) => setHint(t(k)),
    partnerPreview: partner?.preview ?? null,
  });
  const info = ctl.info;
  const levelId = info?.id ?? null;
  useEffect(() => {
    if (!ed.level && levelId) useEditor.getState().setLevel(levelId);
  }, [ed.level, levelId]);

  // Share where I am and what I'm touching (ephemeral, never stored).
  const shareNow = () => {
    const s = useEditor.getState();
    presence.share({ level: s.level, selection: s.selection, cursor: cursor.current, preview: s.preview.length && s.preview.length <= 60 ? s.preview : null, view: s.view });
  };
  useEffect(shareNow, [ed.level, ed.selection, ed.preview, ed.view]); // eslint-disable-line react-hooks/exhaustive-deps

  const rig = useMemo(() => new CameraRig(), []);
  const [camMode, setCamMode] = useState<CameraMode>('orbit');
  useEffect(() => {
    const off = rig.onChange(() => setCamMode(rig.mode));
    return () => void off();
  }, [rig]);
  const framed = useRef(false);
  useEffect(() => {
    if (framed.current || house.status === 'loading') return;
    const pts: Vec2[] = [];
    for (const e of Object.values(house.doc)) {
      if (e.type === 'wall') pts.push(e.a, e.b);
      if (e.type === 'area') pts.push(...e.poly);
    }
    framed.current = true;
    if (pts.length) {
      const b = bounds(pts);
      rig.frame(b.minX, b.maxX, b.minZ, b.maxZ, 1);
    }
  }, [house.status, house.doc, rig]);
  useEffect(() => {
    if (info) rig.floorY = info.level.elevation;
  }, [rig, info]);

  // Sheets & panels
  const photoBusy = usePhoto((p) => p.status === 'rendering');
  const [sheet, setSheet] = useState<null | 'library' | 'view' | 'versions' | 'export' | 'addLevel' | 'more' | 'comments'>(null);
  const comments = useHouseComments(projectId);
  const openComments = (comments.data ?? []).filter((c) => !c.resolved_at);
  const [rail, setRail] = useState<Rail>('select');
  const [panelOpen, setPanelOpen] = useState(false);
  const [draft, setDraft] = useState<{ title: string; ops: HouseOp[] } | null>(null);
  const proposals = useProposals(projectId);
  const pendingProposals = proposals.data ?? [];

  const pickRail = (r: Rail) => {
    setRail(r);
    if (r === 'library') return setSheet('library');
    const st = useEditor.getState();
    const next: Tool =
      r === 'select'
        ? { k: 'select' }
        : r === 'wall'
          ? { k: 'wall' }
          : r === 'room'
            ? { k: 'room', kind: st.tool.k === 'room' ? st.tool.kind : 'living' }
            : r === 'opening'
              ? { k: 'opening', kind: st.tool.k === 'opening' ? st.tool.kind : 'door' }
              : r === 'area'
                ? { k: 'area', kind: st.tool.k === 'area' ? st.tool.kind : 'terrace' }
                : { k: 'stair', kind: st.tool.k === 'stair' ? st.tool.kind : 'straight' };
    st.setTool(next);
    if (r === 'wall') setHint(t('house.hint.wall'));
    if (r === 'room') setHint(t('house.hint.room'));
    if (r === 'opening') setHint(t('house.hint.openingTap'));
    if (r === 'area') setHint(t('house.hint.areaDrag'));
    if (r === 'stair') setHint(t('house.hint.stair'));
  };
  useEffect(() => {
    if (ed.tool.k === 'select' && rail !== 'select' && rail !== 'library') setRail('select');
  }, [ed.tool.k, rail]);

  const placeItem = (cat: string) => {
    setSheet(null);
    if (!info) return;
    const sel = ed.selection ? info.rooms.find((r) => (r.tagId ?? `room:${r.key}`) === ed.selection) : null;
    let at: Vec2 = sel ? labelPoint(sel.poly) : [rig.target.x, rig.target.z];
    if (!sel && !roomAt(info, at) && info.rooms.length) at = labelPoint(info.rooms[info.rooms.length - 1].poly);
    ctl.place(cat, at);
  };

  const furnish = (room: RoomInfo) => {
    if (!info) return;
    const ops = helperFurnish(house.doc, info, [room]);
    if (!ops.length) return setHint(t('house.helper.nothing'));
    setDraft({ title: t('house.helper.furnishTitle', { room: room.tag?.name ?? t('house.inspector.room') }), ops });
    useEditor.getState().select(null);
  };
  const furnishAll = () => {
    if (!info) return;
    const empty = info.rooms.filter((r) => r.tag && !info.items.some(([, it]) => roomAt(info, [it.pos[0], it.pos[2]])?.key === r.key));
    const ops = helperFurnish(house.doc, info, empty);
    if (!ops.length) return setHint(t('house.helper.nothing'));
    setDraft({ title: t('house.helper.furnishAllTitle', { level: info.level.name }), ops });
  };
  const sendDraft = useMutation({
    mutationFn: async (d: { title: string; ops: HouseOp[] }) => {
      if (!couple) throw new Error('not_paired');
      const { error } = await supabase.from('house_proposals').insert({ project_id: projectId, couple_id: couple.id, title: d.title.slice(0, 120), ops: d.ops });
      if (error) throw error;
    },
    onSuccess: () => {
      setDraft(null);
      toast({ title: t('house.helper.sent', { name: partnerName }), tone: 'love' });
    },
    onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
  });

  const [copyWalls, setCopyWalls] = useState(true);
  const addLevel = () => {
    const { id: lid, ops } = addLevelOps(ctl.levels, t('house.levelN', { n: ctl.levels.length }), copyWalls);
    house.apply(ops, 'level');
    useEditor.getState().setLevel(lid);
    setSheet(null);
  };
  const deleteLevel = () => {
    if (!info || ctl.levels.length < 2) return;
    house.apply(deleteOps(house.doc, [info.id]), 'delete');
    useEditor.getState().setLevel(ctl.levels.find((l) => l.id !== info.id)?.id ?? null);
  };

  // Keyboard shortcuts on the web: undo/redo, delete, escape, rotate, walk with WASD.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const typing = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    };
    const walkKeys: Record<string, [number, number]> = { w: [1, 0], arrowup: [1, 0], s: [-1, 0], arrowdown: [-1, 0], a: [0, -1], arrowleft: [0, -1], d: [0, 1], arrowright: [0, 1] };
    const held = new Set<string>();
    const updateWalk = () => {
      let f = 0;
      let s = 0;
      for (const k of held) {
        f += walkKeys[k][0];
        s += walkKeys[k][1];
      }
      rig.move = { f: Math.max(-1, Math.min(1, f)), s: Math.max(-1, Math.min(1, s)) };
      rig.invalidate();
    };
    const down = (ev: KeyboardEvent) => {
      if (typing(ev)) return;
      const k = ev.key.toLowerCase();
      const st = useEditor.getState();
      if (rig.mode === 'walk' && walkKeys[k]) {
        held.add(k);
        updateWalk();
        ev.preventDefault();
        return;
      }
      if ((ev.metaKey || ev.ctrlKey) && k === 'z') {
        ev.preventDefault();
        if (ev.shiftKey) house.redo();
        else house.undo();
      } else if ((ev.metaKey || ev.ctrlKey) && k === 'y') {
        ev.preventDefault();
        house.redo();
      } else if ((k === 'delete' || k === 'backspace') && st.selection && !st.selection.startsWith('room:')) {
        const e = house.doc[st.selection];
        if (e && e.type !== 'level' && e.type !== 'meta') {
          house.apply(deleteOps(house.doc, [st.selection]), 'delete');
          st.select(null);
        }
      } else if (k === 'escape') {
        if (st.chain.length) ctl.cancel();
        else if (st.tool.k !== 'select') st.setTool({ k: 'select' });
        else st.select(null);
      } else if (k === 'enter' && st.chain.length > 1) {
        ctl.finishChain(false);
      } else if (k === 'r' && st.selection) {
        const e = house.doc[st.selection];
        if (e?.type === 'item' && !e.locked) house.apply([{ k: 'update', id: st.selection, patch: { rot: Math.round((e.rot + Math.PI / 2) * 1000) / 1000 }, base: 0 }], 'rotate');
      }
    };
    const up = (ev: KeyboardEvent) => {
      const k = ev.key.toLowerCase();
      if (held.delete(k)) updateWalk();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [house, rig, ctl]);

  if (house.status === 'loading' && !Object.keys(house.doc).length) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.studioBg, alignItems: 'center', justifyContent: 'center' }}>
        <OrbitLoader label={t('house.opening3d')} />
      </View>
    );
  }
  if (project.error) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.studioBg, justifyContent: 'center', padding: space[6] }}>
        <ErrorState message={t(errorKey(project.error))} retryLabel={t('common.back')} onRetry={() => router.back()} />
      </View>
    );
  }

  const compare = ed.compare;
  // Before/after preview, a proposal being previewed, or my helper draft are shown on top of the live house.
  const shownDoc = compare ? compare.doc : helperPreview ? applyOps(ctl.view, helperPreview) : draft ? applyOps(ctl.view, draft.ops) : ctl.view;
  const sceneOpts = {
    quality: ed.options.quality,
    activeLevel: levelId,
    showAllLevels: ed.options.showAllLevels,
    cutaway: ed.options.cutaway,
    exploded: ed.options.exploded,
    phase: ed.options.phase,
    showRoof: ed.options.showRoof,
    showFurniture: ed.options.showFurniture,
    lighting: ed.options.lighting,
    selection: photoBusy ? null : ed.selection,
    partnerSelection: !photoBusy && partner && partner.level === levelId ? partner.selection : null,
    accent: accent.base,
    partnerAccent: partnerColor,
  };
  const selected = ed.selection && (house.doc[ed.selection] || ed.selection.startsWith('room:')) ? ed.selection : null;
  const showPanel = !!selected || panelOpen;

  const panel = info ? (
    <ScrollView contentContainerStyle={{ padding: space[4], gap: space[4] }} keyboardShouldPersistTaps="handled">
      {selected ? (
        <Inspector
          doc={house.doc}
          info={info}
          selection={selected}
          apply={house.apply}
          select={(s) => useEditor.getState().select(s)}
          units={units}
          area={area}
          partnerHere={!!partner && partner.selection === selected}
          partnerName={partnerName}
          onFurnish={furnish}
        />
      ) : null}
      {selected && commentTarget(house.doc, selected) ? (
        <Button
          label={(() => {
            const n = openComments.filter((c) => c.entity_id === selected).length;
            return n ? t('house.comments.countHere', { count: n }) : t('house.comments.commentHere');
          })()}
          icon={MessageCircle}
          variant="soft"
          size="sm"
          onPress={() => setSheet('comments')}
          testID="comment-here"
        />
      ) : null}
      {selected ? null : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="subhead" style={{ flex: 1 }}>
              {t('house.levelPanel')}
            </Text>
            {!wide ? <IconButton icon={X} label={t('common.close')} size={36} tone="plain" onPress={() => setPanelOpen(false)} /> : null}
          </View>
          <LevelPanel
            info={info}
            apply={house.apply}
            area={area}
            units={units}
            onAddLevel={() => setSheet('addLevel')}
            onDeleteLevel={deleteLevel}
            canDelete={ctl.levels.length > 1 && info.level.index > 0}
          />
          <Button label={t('house.helper.furnishAll')} icon={Armchair} variant="love" size="sm" onPress={furnishAll} />
        </>
      )}
    </ScrollView>
  ) : null;

  const viewToggle = (
    <View style={{ width: wide ? 140 : 96 }}>
      <Segmented
        compact
        value={ed.view}
        onChange={(v) => ed.setView(v)}
        options={[
          { value: '3d', label: '3D' },
          { value: '2d', label: '2D' },
        ]}
      />
    </View>
  );

  const statusPill = (() => {
    const s = house.status;
    const label = s === 'offline' ? t('house.sync.offline') : s === 'error' ? t('house.sync.error') : house.unsaved > 0 || s === 'saving' ? t('house.sync.saving') : t('house.sync.saved');
    const dot = s === 'offline' || s === 'error' ? colors.warning : house.unsaved > 0 ? colors.textSubtle : colors.success;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLiveRegion="polite" testID="sync-status">
        {s === 'offline' ? <CloudOff size={13} color={dot} /> : <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} />}
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {label}
        </Text>
      </View>
    );
  })();

  const subtools =
    ed.tool.k === 'room'
      ? ROOM_KINDS.map((k) => ({ key: k, label: t(`house.room.${k}`), on: ed.tool.k === 'room' && ed.tool.kind === k, pick: () => ed.setTool({ k: 'room', kind: k }) }))
      : ed.tool.k === 'opening'
        ? OPENING_KINDS.map((k) => ({ key: k, label: t(`house.opening.${k}`), on: ed.tool.k === 'opening' && ed.tool.kind === k, pick: () => ed.setTool({ k: 'opening', kind: k }) }))
        : ed.tool.k === 'area'
          ? AREA_KINDS.map((k) => ({ key: k, label: t(`house.area.${k}`), on: ed.tool.k === 'area' && ed.tool.kind === k, pick: () => ed.setTool({ k: 'area', kind: k }) }))
          : ed.tool.k === 'stair'
            ? STAIR_KINDS.map((k) => ({ key: k, label: t(`house.stair.${k}`), on: ed.tool.k === 'stair' && ed.tool.kind === k, pick: () => ed.setTool({ k: 'stair', kind: k }) }))
            : null;

  const rails: { key: Rail; icon: LucideIcon; label: string }[] = [
    { key: 'select', icon: MousePointer2, label: t('house.tool.select') },
    { key: 'wall', icon: PenLine, label: t('house.tool.wall') },
    { key: 'room', icon: SquareDashed, label: t('house.tool.room') },
    { key: 'opening', icon: DoorOpen, label: t('house.tool.opening') },
    { key: 'area', icon: Trees, label: t('house.tool.outdoor') },
    { key: 'stair', icon: ChartNoAxesColumnIncreasing, label: t('house.tool.stairs') },
    { key: 'library', icon: Armchair, label: t('house.tool.library') },
  ];
  const railView = (
    <View
      style={[
        { backgroundColor: colors.studioPanel, borderColor: colors.studioLine, gap: 2, padding: 6 },
        wide ? { width: 76, borderEndWidth: 1, alignItems: 'stretch' } : { flexDirection: 'row', borderTopWidth: 1, paddingBottom: Math.max(insets.bottom, 6) },
      ]}
      accessibilityRole="toolbar"
    >
      {rails.map((r) => {
        const on = rail === r.key && r.key !== 'library';
        return (
          <Tap
            key={r.key}
            onPress={() => pickRail(r.key)}
            haptic="select"
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={r.label}
            testID={`tool-${r.key}`}
            style={{ flex: wide ? undefined : 1, alignItems: 'center', gap: 2, paddingVertical: 8, borderRadius: radius.sm, backgroundColor: on ? accent.soft : 'transparent' }}
          >
            <r.icon size={21} color={on ? accent.ink : colors.textMuted} />
            <Text variant="caption" numberOfLines={1} style={{ fontSize: 10.5, color: on ? accent.ink : colors.textMuted }}>
              {r.label}
            </Text>
          </Tap>
        );
      })}
    </View>
  );

  const viewport =
    ed.view === '3d' ? (
      <Viewport3D doc={shownDoc} opts={sceneOpts} rig={rig} handlers={{ ...ctl.viewport, dragPlaneY: info?.level.elevation ?? 0 }} />
    ) : (
      <PlanView
        doc={shownDoc}
        levelId={levelId}
        selection={ed.selection}
        partner={partner && partner.level === levelId ? { selection: partner.selection, cursor: partner.cursor, color: partnerColor, initial: partnerName.slice(0, 1).toUpperCase() } : null}
        showDims={ed.options.showDims}
        draft={ctl.draft}
        chain={ed.chain}
        snapMark={null}
        handlers={ctl.plan}
        units={units}
        area={area}
      />
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.studioBg }}>
      {/* Top bar */}
      <View
        style={{
          paddingTop: insets.top + 6,
          paddingBottom: 6,
          paddingHorizontal: space[2],
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[1],
          backgroundColor: colors.studioPanel,
          borderBottomWidth: 1,
          borderColor: colors.studioLine,
        }}
      >
        <IconButton icon={ChevronLeft} mirror={rtl} label={t('common.back')} tone="plain" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/house'))} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {project.data?.name ?? ''}
          </Text>
          {statusPill}
        </View>
        {partner ? (
          <Animated.View entering={FadeIn} exiting={FadeOut} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel={t('house.partnerOnline', { name: partnerName })}>
            <Avatar spec={partnerProfile?.avatar} accent={partnerProfile?.accent} size={30} />
            {wide ? (
              <Text variant="caption" tone="muted">
                {t('house.partnerOnline', { name: partnerName })}
              </Text>
            ) : null}
          </Animated.View>
        ) : null}
        <View>
          <IconButton icon={MessageCircle} label={t('house.comments.openCount', { count: openComments.length })} tone="plain" onPress={() => setSheet('comments')} testID="comments" />
          {openComments.length ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 4,
                end: 2,
                minWidth: 18,
                height: 18,
                borderRadius: 9,
                paddingHorizontal: 4,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.love,
              }}
            >
              <Text variant="caption" style={{ color: colors.textInverse, fontSize: 11, lineHeight: 14 }}>
                {openComments.length > 99 ? '99+' : String(openComments.length)}
              </Text>
            </View>
          ) : null}
        </View>
        <IconButton icon={Undo2} label={t('house.undo')} tone="plain" disabled={!house.canUndo} onPress={() => void house.undo()} testID="undo" />
        <IconButton icon={Redo2} label={t('house.redo')} tone="plain" disabled={!house.canRedo} onPress={() => void house.redo()} testID="redo" />
        {compact ? null : viewToggle}
        {compact ? (
          <IconButton icon={MoreHorizontal} label={t('house.more')} tone="plain" onPress={() => setSheet('more')} testID="editor-more" />
        ) : (
          <>
            <IconButton icon={SlidersHorizontal} label={t('house.view.title')} tone="plain" onPress={() => setSheet('view')} testID="view-options" />
            <IconButton icon={History} label={t('house.versions.title')} tone="plain" onPress={() => setSheet('versions')} />
            <IconButton icon={Share2} label={t('house.export.title')} tone="plain" onPress={() => setSheet('export')} />
          </>
        )}
      </View>

      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        {wide ? railView : null}
        <View style={{ flex: 1 }}>
          {viewport}

          {/* Level switcher */}
          <View style={{ position: 'absolute', top: space[3], left: space[3], right: space[3], flexDirection: 'row', gap: space[2], alignItems: 'flex-start' }} pointerEvents="box-none">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }} style={{ flexGrow: 0, flexShrink: 1 }}>
              {ctl.levels.map((l) => (
                <Chip key={l.id} label={l.level.name} selected={l.id === levelId} onPress={() => ed.setLevel(l.id)} />
              ))}
              <Chip label={t('house.levelSettings')} icon={Layers} selected={panelOpen && !selected} onPress={() => setPanelOpen((v) => !v)} />
            </ScrollView>
            {compact ? <View style={{ marginStart: 'auto' }}>{viewToggle}</View> : null}
          </View>

          {/* Camera modes (3D) */}
          {ed.view === '3d' && !compare ? (
            <View
              style={[
                {
                  position: 'absolute',
                  bottom: space[3],
                  start: space[3],
                  flexDirection: 'row',
                  gap: 4,
                  padding: 4,
                  borderRadius: radius.pill,
                  backgroundColor: dark ? 'rgba(34,21,42,0.85)' : 'rgba(255,255,255,0.92)',
                },
                elevation.soft,
              ]}
            >
              {CAMERAS.map((c) => (
                <IconButton
                  key={c.mode}
                  icon={c.icon}
                  label={t(`house.camera.${c.mode}`)}
                  size={38}
                  tone="plain"
                  active={camMode === c.mode}
                  onPress={() => {
                    rig.setMode(c.mode);
                    setCamMode(c.mode);
                  }}
                />
              ))}
            </View>
          ) : null}
          {ed.view === '3d' && camMode === 'walk' ? (
            <View style={{ position: 'absolute', end: space[4], bottom: space[4] }}>
              <WalkPad rig={rig} />
            </View>
          ) : null}

          {/* Drawing helpers */}
          {ed.chain.length ? (
            <Animated.View entering={FadeInDown} style={{ position: 'absolute', bottom: space[16], alignSelf: 'center', flexDirection: 'row', gap: space[2] }}>
              <Button label={t('house.finishWalls')} icon={Check} size="sm" onPress={() => ctl.finishChain(false)} disabled={ed.chain.length < 2} testID="finish-walls" />
              <Button label={t('common.cancel')} icon={X} size="sm" variant="secondary" onPress={() => ctl.cancel()} />
            </Animated.View>
          ) : null}
          {hint ? (
            <Animated.View
              entering={FadeIn}
              exiting={FadeOut}
              pointerEvents="none"
              style={[
                {
                  position: 'absolute',
                  top: 60,
                  alignSelf: 'center',
                  paddingHorizontal: space[4],
                  paddingVertical: space[2],
                  borderRadius: radius.pill,
                  backgroundColor: 'rgba(30,22,36,0.86)',
                  maxWidth: '90%',
                },
              ]}
            >
              <Text variant="caption" color="#FFFFFF" align="center">
                {hint}
              </Text>
            </Animated.View>
          ) : null}

          {/* Before / after */}
          {compare ? (
            <Animated.View
              entering={FadeInDown}
              style={[
                {
                  position: 'absolute',
                  top: 60,
                  alignSelf: 'center',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space[2],
                  padding: space[2],
                  paddingStart: space[4],
                  borderRadius: radius.pill,
                  backgroundColor: colors.studioPanel,
                },
                elevation.lifted,
              ]}
            >
              <Eye size={16} color={colors.textMuted} />
              <Text variant="label" numberOfLines={1} style={{ maxWidth: 220 }}>
                {t('house.versions.viewing', { name: compare.name })}
              </Text>
              <Button label={t('house.versions.exitCompare')} size="sm" variant="soft" onPress={() => ed.setCompare(null)} />
            </Animated.View>
          ) : null}

          {/* Dream helper: my draft and pending proposals */}
          <View style={{ position: 'absolute', top: 56, end: space[3], width: Math.min(320, width - space[6]), gap: space[2] }} pointerEvents="box-none">
            {draft ? (
              <DraftCard
                title={draft.title}
                count={draft.ops.filter((o) => o.k === 'create').length}
                sending={sendDraft.isPending}
                onSend={() => sendDraft.mutate(draft)}
                onDiscard={() => setDraft(null)}
              />
            ) : null}
            {pendingProposals.slice(0, 2).map((p) => (
              <ProposalCard
                key={p.id}
                proposal={p}
                mine={p.author_id === me?.id}
                partnerName={partnerName}
                previewing={helperPreview === p.ops}
                onPreview={setHelperPreview}
                onApproved={(ops, title) => {
                  for (let i = 0; i < ops.length; i += 400) house.apply(ops.slice(i, i + 400), 'helper');
                  toast({ title: t('house.helper.applied', { title }), tone: 'love' });
                }}
              />
            ))}
          </View>

          {/* Phone: inspector docked above the tool rail */}
          {!wide && showPanel && panel ? (
            <Animated.View
              entering={FadeInDown}
              style={[
                { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '48%', backgroundColor: colors.studioPanel, borderTopStartRadius: radius.lg, borderTopEndRadius: radius.lg },
                elevation.floating,
              ]}
            >
              {panel}
            </Animated.View>
          ) : null}
          <PhotoOverlay active={ed.view === '3d'} fileName={fileSlug(project.data?.name)} />
        </View>
        {wide ? <View style={{ width: 340, backgroundColor: colors.studioPanel, borderStartWidth: 1, borderColor: colors.studioLine }}>{panel}</View> : null}
      </View>

      {subtools ? (
        <View style={{ backgroundColor: colors.studioPanel, borderTopWidth: 1, borderColor: colors.studioLine, paddingVertical: space[2], paddingStart: wide ? 76 + space[3] : space[3] }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2], paddingEnd: space[3] }}>
            {subtools.map((s) => (
              <Chip key={s.key} label={s.label} selected={s.on} onPress={s.pick} />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {!wide ? railView : <View style={{ height: insets.bottom }} />}

      <CatalogSheet
        open={sheet === 'library'}
        onClose={() => {
          setSheet(null);
          setRail('select');
        }}
        onPick={placeItem}
      />
      <ViewSheet open={sheet === 'view'} onClose={() => setSheet(null)} doc={house.doc} rig={rig} apply={house.apply} />
      <VersionsSheet
        open={sheet === 'versions'}
        onClose={() => setSheet(null)}
        projectId={projectId}
        doc={house.doc}
        unsaved={house.unsaved}
        apply={house.apply}
        onCompare={(name, d) => ed.setCompare({ name, doc: d })}
        names={(uid) => (uid === me?.id ? t('house.you') : uid ? partnerName : '')}
      />
      <ExportSheet
        open={sheet === 'export'}
        onClose={() => setSheet(null)}
        name={project.data?.name ?? 'Dream house'}
        doc={house.doc}
        levelId={levelId}
        rig={rig}
        canRender={ed.view === '3d'}
        onPhoto={() => {
          setSheet(null);
          usePhoto.getState().start();
        }}
        units={units}
        area={area}
      />
      <CommentsSheet
        open={sheet === 'comments'}
        onClose={() => setSheet(null)}
        projectId={projectId}
        doc={house.doc}
        comments={comments.data ?? []}
        loading={comments.isPending}
        selection={selected}
        onJump={(entity, level) => {
          if (level && level !== levelId) ed.setLevel(level);
          useEditor.getState().select(entity);
        }}
      />
      <Sheet open={sheet === 'more'} onClose={() => setSheet(null)} title={t('house.more')}>
        <ListRow icon={SlidersHorizontal} title={t('house.view.title')} onPress={() => setSheet('view')} />
        <ListRow icon={History} title={t('house.versions.title')} onPress={() => setSheet('versions')} />
        <ListRow icon={Share2} title={t('house.export.title')} onPress={() => setSheet('export')} />
      </Sheet>
      <Sheet open={sheet === 'addLevel'} onClose={() => setSheet(null)} title={t('house.addLevel')} footer={<Button label={t('house.addLevel')} full onPress={addLevel} />}>
        <Text tone="muted">{t('house.addLevelBody')}</Text>
        <SwitchRow title={t('house.copyWalls')} subtitle={t('house.copyWallsHint')} value={copyWalls} onChange={setCopyWalls} />
      </Sheet>
    </View>
  );
}
