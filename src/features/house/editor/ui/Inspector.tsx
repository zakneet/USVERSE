import { Copy, FlipHorizontal2, Lock, LockOpen, Minus, Plus, RotateCcw, RotateCw, Scissors, Sparkles, Trash2, X } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, TextInput, View } from 'react-native';
import { Button, Chip, IconButton, Pill, SwitchRow, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { fonts, radius, space } from '@/design/tokens';
import { catalogItem } from '../../catalog/furniture';
import { materialOf, type Use } from '../../catalog/materials';
import type { LevelInfo, RoomInfo } from '../../model/derive';
import { labelPoint, polygonArea, wallLength } from '../../model/geometry';
import type { AreaKind, Finish, HouseDoc, HouseOp, OpeningKind, RoofKind, RoomKind, StairKind } from '../../model/types';
import { itemSize } from '../../scene/HouseScene';
import { deleteOps, duplicateOps, newId, OPENING_DEFAULTS, openingOps, patchOps, roofOps, snapToWall, splitWallOps } from '../actions';
import { ROOM_FLOOR } from '../controller';
import { ROOM_KINDS } from '../templates';
import { MaterialStrip } from './MaterialStrip';

const OPENING_KINDS: OpeningKind[] = ['door', 'double-door', 'sliding-door', 'french-door', 'arch', 'window', 'full-window', 'bay-window'];
const ROOF_KINDS: RoofKind[] = ['gable', 'hip', 'shed', 'flat'];
const STAIR_KINDS: StairKind[] = ['straight', 'l-shape', 'spiral'];
const FABRIC_SLOTS = new Set(['fabric', 'seat', 'bedding', 'throw', 'pillow', 'cushion', 'headboard', 'shade', 'mattress']);

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

type Props = {
  doc: HouseDoc;
  info: LevelInfo;
  selection: string;
  apply: (ops: HouseOp[], label?: string) => void;
  select: (id: string | null) => void;
  units: (m: number) => string;
  area: (m2: number) => string;
  partnerHere: boolean;
  partnerName: string;
  onFurnish: (room: RoomInfo) => void;
};

/** Properties of whatever is selected. Every change is one undoable, synced edit. */
export function Inspector(p: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const e = p.selection.startsWith('room:') ? null : p.doc[p.selection];
  const room = p.info.rooms.find((r) => (r.tagId ?? `room:${r.key}`) === p.selection) ?? null;
  const patch = (id: string, v: Record<string, unknown>, label = 'edit') => p.apply(patchOps(id, v), label);
  const remove = () => {
    p.apply(deleteOps(p.doc, [p.selection]), 'delete');
    p.select(null);
  };

  let title = '';
  let body: ReactNode = null;
  let actions: ReactNode = null;

  if (e?.type === 'wall') {
    const w = e;
    title = t('house.inspector.wall');
    actions = <IconButton icon={Trash2} label={t('common.delete')} size={36} onPress={remove} color={colors.danger} />;
    body = (
      <>
        <Text variant="caption" tone="muted">
          {t('house.inspector.length', { value: p.units(wallLength(w)) })}
        </Text>
        <Stepper label={t('house.inspector.thickness')} value={w.thickness} min={0.08} max={0.6} step={0.025} format={p.units} onChange={(v) => patch(p.selection, { thickness: v })} />
        <Stepper label={t('house.inspector.height')} value={w.height} min={1} max={6} step={0.1} format={p.units} onChange={(v) => patch(p.selection, { height: v })} />
        <MaterialStrip label={t('house.inspector.sideA')} use="wall" value={w.left} tints onChange={(f) => patch(p.selection, { left: f }, 'finish')} />
        <MaterialStrip label={t('house.inspector.sideB')} use="wall" value={w.right} tints onChange={(f) => patch(p.selection, { right: f }, 'finish')} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          <Button
            label={t('house.inspector.addDoor')}
            size="sm"
            variant="soft"
            onPress={() => {
              const res = openingOps(p.doc, p.selection, 'door', wallLength(w) / 2);
              if (res) {
                p.apply(res.ops, 'opening');
                p.select(res.id);
              }
            }}
          />
          <Button
            label={t('house.inspector.addWindow')}
            size="sm"
            variant="soft"
            onPress={() => {
              const res = openingOps(p.doc, p.selection, 'window', wallLength(w) / 2);
              if (res) {
                p.apply(res.ops, 'opening');
                p.select(res.id);
              }
            }}
          />
          <Button
            label={t('house.inspector.split')}
            icon={Scissors}
            size="sm"
            variant="ghost"
            onPress={() => p.apply(splitWallOps(p.doc, p.selection, [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]), 'split')}
          />
        </View>
      </>
    );
  } else if (e?.type === 'opening') {
    const o = e;
    const isWindow = o.kind.includes('window');
    title = t(`house.opening.${o.kind}`);
    actions = <IconButton icon={Trash2} label={t('common.delete')} size={36} onPress={remove} color={colors.danger} />;
    body = (
      <>
        <ChipRow>
          {OPENING_KINDS.map((k) => (
            <Chip
              key={k}
              label={t(`house.opening.${k}`)}
              selected={k === o.kind}
              onPress={() => {
                const d = OPENING_DEFAULTS[k];
                patch(p.selection, { kind: k, width: d.width, height: d.height, sill: d.sill });
              }}
            />
          ))}
        </ChipRow>
        <Stepper label={t('house.inspector.width')} value={o.width} min={0.4} max={4} step={0.05} format={p.units} onChange={(v) => patch(p.selection, { width: v })} />
        <Stepper label={t('house.inspector.height')} value={o.height} min={0.4} max={3} step={0.05} format={p.units} onChange={(v) => patch(p.selection, { height: v })} />
        {isWindow ? <Stepper label={t('house.inspector.sill')} value={o.sill} min={0} max={1.6} step={0.05} format={p.units} onChange={(v) => patch(p.selection, { sill: v })} /> : null}
        {!isWindow ? <Button label={t('house.inspector.flip')} icon={FlipHorizontal2} size="sm" variant="soft" onPress={() => patch(p.selection, { flip: !o.flip })} /> : null}
        <MaterialStrip label={t('house.inspector.frame')} use="frame" value={o.frame} onChange={(f) => patch(p.selection, { frame: f }, 'finish')} />
      </>
    );
  } else if (e?.type === 'item') {
    const it = e;
    const c = catalogItem(it.cat);
    const size = itemSize(it);
    const base = c?.size ?? size;
    title = it.name || t(`house.item.${it.cat}`);
    actions = (
      <>
        <IconButton
          icon={it.locked ? Lock : LockOpen}
          label={it.locked ? t('house.inspector.unlock') : t('house.inspector.lock')}
          size={36}
          active={!!it.locked}
          onPress={() => patch(p.selection, { locked: !it.locked })}
        />
        <IconButton
          icon={Copy}
          label={t('house.inspector.duplicate')}
          size={36}
          onPress={() => {
            const res = duplicateOps(p.doc, p.selection);
            if (res) {
              p.apply(res.ops, 'duplicate');
              p.select(res.id);
            }
          }}
        />
        <IconButton icon={Trash2} label={t('common.delete')} size={36} onPress={remove} color={colors.danger} />
      </>
    );
    const rot = (deg: number) => patch(p.selection, { rot: r3(it.rot + (deg * Math.PI) / 180) }, 'rotate');
    const setSize = (i: 0 | 1 | 2, v: number) => {
      const next = [...size] as [number, number, number];
      next[i] = v;
      patch(p.selection, { size: next.map(r3) }, 'resize');
    };
    body = (
      <>
        {it.locked ? (
          <Text variant="caption" tone="muted">
            {t('house.inspector.lockedHint')}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
          <Text variant="label" tone="muted" style={{ flex: 1 }}>
            {t('house.inspector.rotate')}
          </Text>
          <IconButton icon={RotateCcw} label="↺ 90°" size={36} onPress={() => rot(90)} disabled={!!it.locked} />
          <Tap onPress={() => rot(15)} disabled={!!it.locked} style={pillBtn(colors.surfaceSunken)} accessibilityLabel="↺ 15°">
            <Text variant="caption">↺ 15°</Text>
          </Tap>
          <Tap onPress={() => rot(-15)} disabled={!!it.locked} style={pillBtn(colors.surfaceSunken)} accessibilityLabel="↻ 15°">
            <Text variant="caption">↻ 15°</Text>
          </Tap>
          <IconButton icon={RotateCw} label="↻ 90°" size={36} onPress={() => rot(-90)} disabled={!!it.locked} />
        </View>
        <Stepper
          label={t('house.inspector.width')}
          value={size[0]}
          min={Math.max(0.05, base[0] * 0.3)}
          max={base[0] * 3}
          step={0.05}
          format={p.units}
          onChange={(v) => setSize(0, v)}
          disabled={!!it.locked}
        />
        <Stepper
          label={t('house.inspector.depth')}
          value={size[2]}
          min={Math.max(0.02, base[2] * 0.3)}
          max={base[2] * 3}
          step={0.05}
          format={p.units}
          onChange={(v) => setSize(2, v)}
          disabled={!!it.locked}
        />
        <Stepper
          label={t('house.inspector.height')}
          value={size[1]}
          min={Math.max(0.01, base[1] * 0.3)}
          max={base[1] * 3}
          step={0.05}
          format={p.units}
          onChange={(v) => setSize(1, v)}
          disabled={!!it.locked}
        />
        <Stepper
          label={t('house.inspector.elevation')}
          value={it.pos[1]}
          min={0}
          max={p.info.level.height}
          step={0.05}
          format={p.units}
          onChange={(v) => patch(p.selection, { pos: [it.pos[0], r3(v), it.pos[2]] })}
          disabled={!!it.locked}
        />
        {it.size ? <Button label={t('house.inspector.resetSize')} size="sm" variant="ghost" onPress={() => patch(p.selection, { size: null })} /> : null}
        {c?.mount !== 'ceiling' && !c?.flat ? (
          <Button
            label={t('house.inspector.toWall')}
            size="sm"
            variant="soft"
            disabled={!!it.locked}
            onPress={() => {
              const s = snapToWall(p.info, [it.pos[0], it.pos[2]], size[2], 50);
              if (s) patch(p.selection, { pos: [s.pos[0], it.pos[1], s.pos[1]], rot: s.rot }, 'align');
            }}
          />
        ) : null}
        {c
          ? Object.entries(c.slots)
              .filter(([, mat]) => {
                const d = materialOf(mat);
                return d.uses.some((u) => u === 'furniture' || u === 'fabric' || u === 'counter' || u === 'frame');
              })
              .map(([slot, mat]) => {
                const d = materialOf(mat);
                const use: Use = FABRIC_SLOTS.has(slot) || d.group === 'fabric' || d.group === 'leather' ? 'fabric' : slot === 'counter' ? 'counter' : 'furniture';
                const value: Finish = it.mats?.[slot] ?? { mat };
                return (
                  <MaterialStrip
                    key={slot}
                    label={t(`house.slot.${slot}`, { defaultValue: slot })}
                    use={use}
                    value={value}
                    tints={use === 'fabric'}
                    onChange={(f) => patch(p.selection, { mats: { ...(it.mats ?? {}), [slot]: f } }, 'finish')}
                  />
                );
              })
          : null}
      </>
    );
  } else if (room) {
    title = room.tag?.name || t('house.inspector.room');
    body = <RoomPanel {...p} room={room} />;
    if (room.tagId) actions = <IconButton icon={Trash2} label={t('house.inspector.untag')} size={36} onPress={remove} color={colors.danger} />;
  } else if (e?.type === 'area') {
    const a = e;
    title = t(`house.area.${a.kind}`);
    actions = <IconButton icon={Trash2} label={t('common.delete')} size={36} onPress={remove} color={colors.danger} />;
    body = (
      <>
        <Text variant="caption" tone="muted">
          {p.area(polygonArea(a.poly))}
        </Text>
        <MaterialStrip label={t('house.inspector.surface')} use={a.kind === 'pool' ? 'outdoor' : 'floor'} value={a.finish} onChange={(f) => patch(p.selection, { finish: f }, 'finish')} />
        {a.kind === 'pool' || a.kind === 'balcony' ? (
          <Stepper
            label={a.kind === 'pool' ? t('house.inspector.depthWater') : t('house.inspector.slab')}
            value={a.depth ?? (a.kind === 'pool' ? 1.5 : 0.2)}
            min={a.kind === 'pool' ? 0.4 : 0.1}
            max={a.kind === 'pool' ? 3 : 0.5}
            step={0.05}
            format={p.units}
            onChange={(v) => patch(p.selection, { depth: v })}
          />
        ) : null}
        <ChipRow>
          {(['terrace', 'pool', 'deck', 'lawn', 'path', 'driveway', 'garden-bed', 'balcony'] as AreaKind[]).map((k) => (
            <Chip key={k} label={t(`house.area.${k}`)} selected={k === a.kind} onPress={() => patch(p.selection, { kind: k })} />
          ))}
        </ChipRow>
      </>
    );
  } else if (e?.type === 'stair') {
    const s = e;
    title = t(`house.stair.${s.kind}`);
    actions = <IconButton icon={Trash2} label={t('common.delete')} size={36} onPress={remove} color={colors.danger} />;
    body = (
      <>
        <ChipRow>
          {STAIR_KINDS.map((k) => (
            <Chip
              key={k}
              label={t(`house.stair.${k}`)}
              selected={k === s.kind}
              onPress={() => patch(p.selection, { kind: k, ...(k === 'spiral' ? { width: 1.6, length: 1.6 } : { width: 1, length: k === 'l-shape' ? 3.4 : 3.6 }) })}
            />
          ))}
        </ChipRow>
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          <Button label="90°" icon={RotateCcw} size="sm" variant="soft" onPress={() => patch(p.selection, { rot: r3(s.rot + Math.PI / 2) }, 'rotate')} />
          <Button label="90°" icon={RotateCw} size="sm" variant="soft" onPress={() => patch(p.selection, { rot: r3(s.rot - Math.PI / 2) }, 'rotate')} />
        </View>
        <Stepper label={t('house.inspector.width')} value={s.width} min={0.7} max={2.4} step={0.05} format={p.units} onChange={(v) => patch(p.selection, { width: v })} />
        {s.kind !== 'spiral' ? <Stepper label={t('house.inspector.length')} value={s.length} min={2} max={6} step={0.1} format={p.units} onChange={(v) => patch(p.selection, { length: v })} /> : null}
        <MaterialStrip label={t('house.inspector.treads')} use="floor" value={s.finish} onChange={(f) => patch(p.selection, { finish: f }, 'finish')} />
      </>
    );
  } else if (e?.type === 'roof') {
    const rf = e;
    title = t(`house.roof.${rf.kind}`);
    actions = <IconButton icon={Trash2} label={t('common.delete')} size={36} onPress={remove} color={colors.danger} />;
    body = (
      <>
        <ChipRow>
          {ROOF_KINDS.map((k) => (
            <Chip key={k} label={t(`house.roof.${k}`)} selected={k === rf.kind} onPress={() => patch(p.selection, { kind: k, pitch: k === 'flat' ? 2 : k === 'shed' ? 15 : 32 })} />
          ))}
        </ChipRow>
        {rf.kind !== 'flat' ? (
          <Stepper label={t('house.inspector.pitch')} value={rf.pitch} min={5} max={60} step={1} format={(v) => `${Math.round(v)}°`} onChange={(v) => patch(p.selection, { pitch: v })} />
        ) : null}
        <Stepper label={t('house.inspector.overhang')} value={rf.overhang} min={0} max={1.5} step={0.05} format={p.units} onChange={(v) => patch(p.selection, { overhang: v })} />
        <MaterialStrip label={t('house.inspector.covering')} use={rf.kind === 'flat' ? 'floor' : 'roof'} value={rf.finish} onChange={(f) => patch(p.selection, { finish: f }, 'finish')} />
      </>
    );
  } else {
    return null;
  }

  return (
    <View style={{ gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[1] }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="subhead" numberOfLines={1}>
            {title}
          </Text>
          {p.partnerHere ? <Pill label={t('house.partnerHere', { name: p.partnerName })} /> : null}
        </View>
        {actions}
        <IconButton icon={X} label={t('common.close')} size={36} tone="plain" onPress={() => p.select(null)} />
      </View>
      {body}
    </View>
  );
}

function RoomPanel(p: Props & { room: RoomInfo }) {
  const { t } = useTranslation();
  const { room } = p;
  const tag = room.tag;
  const input = useInputStyle();
  const [name, setName] = useState(tag?.name ?? '');
  useEffect(() => setName(tag?.name ?? ''), [tag?.name]);
  const setKind = (kind: RoomKind) => {
    if (room.tagId) p.apply(patchOps(room.tagId, { kind, name: tag?.name && tag.kind && tag.name !== t(`house.room.${tag.kind}`) ? tag.name : t(`house.room.${kind}`) }), 'room');
    else {
      const id = newId();
      p.apply(
        [{ k: 'create', id, base: 0, data: { type: 'room', level: p.info.id, at: labelPoint(room.poly), name: t(`house.room.${kind}`), kind, floor: { mat: ROOM_FLOOR[kind] }, ceiling: true } }],
        'room',
      );
      p.select(id);
    }
  };
  return (
    <>
      <Text variant="caption" tone="muted">
        {p.area(room.area)}
      </Text>
      {room.tagId ? (
        <TextInput
          value={name}
          onChangeText={setName}
          onEndEditing={() => name.trim() && name !== tag?.name && p.apply(patchOps(room.tagId!, { name: name.trim().slice(0, 40) }), 'rename')}
          onSubmitEditing={() => name.trim() && name !== tag?.name && p.apply(patchOps(room.tagId!, { name: name.trim().slice(0, 40) }), 'rename')}
          maxLength={40}
          accessibilityLabel={t('house.inspector.roomName')}
          style={input}
        />
      ) : (
        <Text tone="muted">{t('house.inspector.nameRoom')}</Text>
      )}
      <ChipRow>
        {ROOM_KINDS.map((k) => (
          <Chip key={k} label={t(`house.room.${k}`)} selected={tag?.kind === k} onPress={() => setKind(k)} />
        ))}
      </ChipRow>
      {tag && room.tagId ? (
        <>
          <MaterialStrip label={t('house.inspector.floor')} use="floor" value={tag.floor} onChange={(f) => p.apply(patchOps(room.tagId!, { floor: f }), 'finish')} />
          <SwitchRow title={t('house.inspector.ceiling')} value={tag.ceiling !== false} onChange={(v) => p.apply(patchOps(room.tagId!, { ceiling: v }), 'edit')} />
          <Button label={t('house.helper.furnish')} icon={Sparkles} variant="love" size="sm" onPress={() => p.onFurnish(room)} />
        </>
      ) : null}
    </>
  );
}

/** Level-wide actions when nothing is selected. */
export function LevelPanel({
  info,
  apply,
  area,
  onAddLevel,
  onDeleteLevel,
  canDelete,
}: {
  info: LevelInfo;
  apply: (ops: HouseOp[], label?: string) => void;
  area: (m2: number) => string;
  onAddLevel: () => void;
  onDeleteLevel: () => void;
  canDelete: boolean;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(info.level.name);
  const input = useInputStyle();
  useEffect(() => setName(info.level.name), [info.level.name]);
  const total = info.rooms.reduce((s, r) => s + r.area, 0);
  return (
    <View style={{ gap: space[3] }}>
      <TextInput
        value={name}
        onChangeText={setName}
        onEndEditing={() => name.trim() && name !== info.level.name && apply(patchOps(info.id, { name: name.trim().slice(0, 40) }), 'rename')}
        maxLength={40}
        accessibilityLabel={t('house.inspector.levelName')}
        style={input}
      />
      <Text variant="caption" tone="muted">
        {[t('house.rooms', { count: info.rooms.length }), total > 0 ? area(total) : null, t('house.itemsCount', { count: info.items.length })].filter(Boolean).join(' · ')}
      </Text>
      <Stepper
        label={t('house.inspector.ceilingHeight')}
        value={info.level.height}
        min={2.2}
        max={5}
        step={0.05}
        format={(v) => `${r2(v)} m`}
        onChange={(v) => apply(patchOps(info.id, { height: v }), 'edit')}
      />
      {info.roofs.length === 0 ? (
        <>
          <Text variant="label" tone="muted">
            {t('house.inspector.addRoof')}
          </Text>
          <ChipRow>
            {ROOF_KINDS.map((k) => (
              <Chip key={k} label={t(`house.roof.${k}`)} onPress={() => apply(roofOps(info.id, k), 'roof')} />
            ))}
          </ChipRow>
        </>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        <Button label={t('house.addLevel')} icon={Plus} size="sm" variant="soft" onPress={onAddLevel} />
        {canDelete ? <Button label={t('house.deleteLevel')} icon={Trash2} size="sm" variant="ghost" onPress={onDeleteLevel} /> : null}
      </View>
    </View>
  );
}

function useInputStyle() {
  const { colors } = useTheme();
  return { height: 44, borderRadius: radius.sm, paddingHorizontal: space[3], backgroundColor: colors.surfaceSunken, color: colors.text, fontFamily: fonts.bodyMedium, fontSize: 16 } as const;
}

function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
      {children}
    </ScrollView>
  );
}

const pillBtn = (bg: string) => ({ height: 36, paddingHorizontal: space[3], borderRadius: radius.pill, backgroundColor: bg, alignItems: 'center' as const, justifyContent: 'center' as const });

export function Stepper({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const set = (v: number) => {
    const next = r3(Math.min(max, Math.max(min, Math.round(v / step) * step)));
    if (Math.abs(next - value) > 1e-6) onChange(next);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: format(value) }}>
      <Text variant="label" tone="muted" style={{ flex: 1 }}>
        {label}
      </Text>
      <IconButton icon={Minus} label={`${label} −`} size={34} onPress={() => set(value - step)} disabled={disabled || value <= min + 1e-6} />
      <View style={{ minWidth: 72, alignItems: 'center', paddingVertical: 6, borderRadius: radius.sm, backgroundColor: colors.surfaceSunken }}>
        <Text variant="bodyStrong">{format(value)}</Text>
      </View>
      <IconButton icon={Plus} label={`${label} +`} size={34} onPress={() => set(value + step)} disabled={disabled || value >= max - 1e-6} />
    </View>
  );
}
