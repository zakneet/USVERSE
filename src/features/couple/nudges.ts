import type { Nudge, NudgeKind } from '@/lib/types';

export type NudgeBundle = { id: string; kind: NudgeKind; at: string; kinds: NudgeKind[]; more: number };

/** Everything the partner sent while the app was closed fits in one envelope: the latest gesture in front, the others counted. */
export function bundleNudges(unseen: Pick<Nudge, 'id' | 'kind' | 'created_at'>[]): NudgeBundle | null {
  if (!unseen.length) return null;
  const newestFirst = [...unseen].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const latest = newestFirst[0];
  return { id: latest.id, kind: latest.kind, at: latest.created_at, kinds: [...new Set(newestFirst.map((n) => n.kind))], more: newestFirst.length - 1 };
}
