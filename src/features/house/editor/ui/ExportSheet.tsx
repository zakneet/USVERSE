import { Aperture, Armchair, Camera, FileJson, Layers, PencilRuler } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import { ListRow, Sheet, Surface, Text, toast } from '@/design/components';
import { errorKey } from '@/lib/errors';
import { shareText, shareUri } from '@/lib/shareFile';
import type { HouseDoc } from '../../model/types';
import type { CameraRig } from '../../scene/CameraRig';
import { takeSnapshot } from '../../scene/snapshot';
import { backupJson, furnitureCsv, materialsCsv, planSvg } from '../exports';

/** A file name made from the project's name. */
export const fileSlug = (s = '') =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'dream-house';

export function ExportSheet({
  open,
  onClose,
  name,
  doc,
  levelId,
  rig,
  canRender,
  onPhoto,
  units,
  area,
}: {
  open: boolean;
  onClose: () => void;
  name: string;
  doc: HouseDoc;
  levelId: string | null;
  rig: CameraRig;
  canRender: boolean;
  /** Starts a path-traced photo of the 3D view (web only). */
  onPhoto: () => void;
  units: (m: number) => string;
  area: (m2: number) => string;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const base = fileSlug(name);
  const run = (id: string, fn: () => Promise<void>) => async () => {
    setBusy(id);
    try {
      await fn();
      toast({ title: t('house.export.ready') });
    } catch (e) {
      toast({ title: t(errorKey(e)), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const right = (id: string) =>
    busy === id ? (
      <Text variant="caption" tone="muted">
        {t('common.working')}
      </Text>
    ) : undefined;

  return (
    <Sheet open={open} onClose={onClose} title={t('house.export.title')}>
      {canRender ? (
        <ListRow
          icon={Camera}
          title={t('house.export.render')}
          subtitle={t('house.export.renderHint')}
          right={right('render')}
          onPress={run('render', async () => {
            const uri = await takeSnapshot(rig);
            if (!uri) throw new Error('render_failed');
            await shareUri(uri, `${base}.png`, 'image/png', t('house.export.render'));
          })}
        />
      ) : null}
      {canRender && Platform.OS === 'web' ? <ListRow icon={Aperture} title={t('house.photo.title')} subtitle={t('house.photo.hint')} onPress={onPhoto} testID="photo-start" /> : null}
      <ListRow
        icon={PencilRuler}
        title={t('house.export.plan')}
        subtitle={t('house.export.planHint')}
        right={right('plan')}
        onPress={run('plan', async () => {
          if (!levelId) throw new Error('not_found');
          await shareText(`${base}-plan.svg`, 'image/svg+xml', planSvg(doc, levelId, t, { units, area, title: name }), t('house.export.plan'));
        })}
      />
      <ListRow
        icon={Armchair}
        title={t('house.export.furniture')}
        subtitle={t('house.export.furnitureHint')}
        right={right('furniture')}
        onPress={run('furniture', () => shareText(`${base}-furniture.csv`, 'text/csv', furnitureCsv(doc, t), t('house.export.furniture')))}
      />
      <ListRow
        icon={Layers}
        title={t('house.export.materials')}
        subtitle={t('house.export.materialsHint')}
        right={right('materials')}
        onPress={run('materials', () => shareText(`${base}-materials.csv`, 'text/csv', materialsCsv(doc, t), t('house.export.materials')))}
      />
      <ListRow
        icon={FileJson}
        title={t('house.export.backup')}
        subtitle={t('house.export.backupHint')}
        right={right('backup')}
        onPress={run('backup', () => shareText(`${base}.json`, 'application/json', backupJson(name, doc), t('house.export.backup')))}
      />
      <Surface tone="sunken">
        <Text variant="caption" tone="muted">
          {t('house.disclaimer')}
        </Text>
      </Surface>
      {Platform.OS === 'web' ? null : (
        <Text variant="caption" tone="subtle">
          {t('house.export.shareNote')}
        </Text>
      )}
    </Sheet>
  );
}
