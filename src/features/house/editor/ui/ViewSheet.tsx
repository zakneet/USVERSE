import { Bookmark, Moon, MoonStar, Sun, SunDim, Sunrise, Sunset, Trash2, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chip, IconButton, Segmented, Sheet, SwitchRow, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { metaOf } from '../../model/derive';
import type { Bookmark as BookmarkEntity, HouseDoc, HouseOp, LightingPreset } from '../../model/types';
import type { Quality } from '../../scene/build';
import type { CameraRig } from '../../scene/CameraRig';
import { LIGHTING, LIGHTING_PRESETS } from '../../scene/lighting';
import { PHASES } from '../../scene/phases';
import { newId } from '../actions';
import { useEditor } from '../store';

const LIGHT_ICON: Record<LightingPreset, LucideIcon> = { morning: Sunrise, afternoon: Sun, golden: SunDim, sunset: Sunset, evening: MoonStar, night: Moon };

export function ViewSheet({ open, onClose, doc, rig, apply }: { open: boolean; onClose: () => void; doc: HouseDoc; rig: CameraRig; apply: (ops: HouseOp[], label?: string) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const options = useEditor((s) => s.options);
  const setOption = useEditor((s) => s.setOption);
  const [metaId, meta] = metaOf(doc);
  const bookmarks = Object.entries(doc).filter((e): e is [string, BookmarkEntity] => e[1].type === 'bookmark');

  const setLighting = (l: LightingPreset) => {
    setOption('lighting', null);
    if (metaId) apply([{ k: 'update', id: metaId, patch: { lighting: l }, base: 0 }], 'lighting');
    else apply([{ k: 'create', id: newId(), base: 0, data: { ...meta, lighting: l } }], 'lighting');
  };

  return (
    <Sheet open={open} onClose={onClose} title={t('house.view.title')}>
      <Text variant="label" tone="muted">
        {t('house.view.light')}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
        {LIGHTING_PRESETS.map((l) => {
          const Icon = LIGHT_ICON[l];
          const on = (options.lighting ?? meta.lighting) === l;
          const spec = LIGHTING[l];
          return (
            <Tap
              key={l}
              onPress={() => setLighting(l)}
              haptic="select"
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(`house.light.${l}`)}
              style={{ width: 84, height: 84, borderRadius: radius.md, overflow: 'hidden', borderWidth: on ? 3 : 1, borderColor: on ? colors.text : colors.border }}
            >
              <View style={{ flex: 1, backgroundColor: spec.bgTop }} />
              <View style={{ flex: 1, backgroundColor: spec.bgHorizon }} />
              <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 2 }]}>
                <Icon size={22} color="#FFFFFF" />
                <Text variant="caption" color="#FFFFFF" weight="medium" style={{ textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 4 }}>
                  {t(`house.light.${l}`)}
                </Text>
              </View>
            </Tap>
          );
        })}
      </ScrollView>
      <Text variant="caption" tone="subtle">
        {t('house.view.lightShared')}
      </Text>

      <Text variant="label" tone="muted">
        {t('house.view.phase')}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
        {PHASES.map((ph, i) => (
          <Chip key={ph} label={`${i + 1}. ${t(`house.phase.${ph}`)}`} selected={options.phase === i} onPress={() => setOption('phase', i)} />
        ))}
      </ScrollView>
      <Text variant="caption" tone="subtle">
        {t(`house.phaseHint.${PHASES[options.phase]}`)}
      </Text>

      <View>
        <SwitchRow title={t('house.view.exploded')} subtitle={t('house.view.explodedHint')} value={options.exploded} onChange={(v) => setOption('exploded', v)} />
        <SwitchRow title={t('house.view.cutaway')} subtitle={t('house.view.cutawayHint')} value={options.cutaway} onChange={(v) => setOption('cutaway', v)} />
        <SwitchRow title={t('house.view.allLevels')} value={options.showAllLevels} onChange={(v) => setOption('showAllLevels', v)} />
        <SwitchRow title={t('house.view.roof')} value={options.showRoof} onChange={(v) => setOption('showRoof', v)} />
        <SwitchRow title={t('house.view.furniture')} value={options.showFurniture} onChange={(v) => setOption('showFurniture', v)} />
        <SwitchRow title={t('house.view.dims')} value={options.showDims} onChange={(v) => setOption('showDims', v)} />
        <SwitchRow title={t('house.view.snap')} subtitle={t('house.view.snapHint')} value={options.snap} onChange={(v) => setOption('snap', v)} />
      </View>

      <Text variant="label" tone="muted">
        {t('house.view.quality')}
      </Text>
      <Segmented<Quality>
        value={options.quality}
        onChange={(v) => setOption('quality', v)}
        options={[
          { value: 'low', label: t('house.view.qLow') },
          { value: 'medium', label: t('house.view.qMedium') },
          { value: 'high', label: t('house.view.qHigh') },
        ]}
      />

      <Text variant="label" tone="muted">
        {t('house.view.bookmarks')}
      </Text>
      {bookmarks.length === 0 ? (
        <Text variant="caption" tone="subtle">
          {t('house.view.noBookmarks')}
        </Text>
      ) : (
        bookmarks.map(([id, b]) => (
          <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            <Tap
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[2], paddingVertical: space[2] }}
              onPress={() => {
                rig.lookFrom(b.pos, b.target);
                onClose();
              }}
              accessibilityLabel={b.name}
            >
              <Bookmark size={18} color={colors.textMuted} />
              <Text>{b.name}</Text>
            </Tap>
            <IconButton icon={Trash2} label={t('common.delete')} size={34} tone="plain" onPress={() => apply([{ k: 'delete', id, base: 0 }], 'bookmark')} />
          </View>
        ))
      )}
      <Button
        label={t('house.view.saveBookmark')}
        icon={Bookmark}
        variant="soft"
        onPress={() => {
          const pose = rig.pose();
          const r = (v: number) => Math.round(v * 100) / 100;
          apply(
            [
              {
                k: 'create',
                id: newId(),
                base: 0,
                data: {
                  type: 'bookmark',
                  name: t('house.view.bookmarkName', { n: bookmarks.length + 1 }),
                  pos: pose.pos.map(r) as [number, number, number],
                  target: pose.target.map(r) as [number, number, number],
                },
              },
            ],
            'bookmark',
          );
        }}
      />
    </Sheet>
  );
}
