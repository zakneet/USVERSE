import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@/design/components';
import { keys } from '@/features/couple/api';
import { dateKeys } from '@/features/datelab/api';
import type { Like, PlannedDate } from '@/features/datelab/model';
import { futureKeys } from '@/features/future/api';
import type { FutureItem } from '@/features/future/model';
import { commentKeys, type HouseComment } from '@/features/house/comments';
import { loveKeys } from '@/features/love/api';
import { petKeys } from '@/features/pet/api';
import { songKeys } from '@/features/songs/api';
import { storyKeys } from '@/features/story/api';
import type { GameSession } from '@/features/games/model';
import { gameKeys } from '@/features/games/useGame';
import { letterKeys } from '@/features/letters/api';
import type { Letter } from '@/features/letters/model';
import { parallelKeys, type ParallelData } from '@/features/parallel/api';
import type { Entry } from '@/features/parallel/model';
import { useMemoryReminderScheduler } from '@/features/places/reminders';
import { useSession } from '@/features/session/store';
import { isolate } from '@/i18n/format';
import { supabase } from '@/lib/supabase';
import type { Couple, MemoryFolder, MemoryItem, Nudge, Profile, World } from '@/lib/types';
import { DeliveryOverlay, useDeliveries } from './Delivery';
import { bundleNudges } from './nudges';

/**
 * One realtime channel for the couple space. Every change by the partner is
 * reflected here: nudges become deliveries, memories refresh lists, the
 * universe grows live. RLS guarantees only the two partners receive events.
 */
export function CoupleLive() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const couple = useSession((s) => s.couple);
  const me = useSession((s) => s.profile);
  const setWorld = useSession((s) => s.setWorld);
  const setPartner = useSession((s) => s.setPartner);
  const setCouple = useSession((s) => s.setCouple);
  const reload = useSession((s) => s.reload);
  const push = useDeliveries((s) => s.push);
  useMemoryReminderScheduler();

  useEffect(() => {
    if (!couple || !me) return;
    const filter = `couple_id=eq.${couple.id}`;
    const partnerName = () => useSession.getState().partner?.display_name ?? '';
    const channel = supabase
      .channel(`couple-live:${couple.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'nudges', filter }, (p) => {
        const n = p.new as Nudge;
        if (n.sender_id !== me.id) push({ id: n.id, kind: n.kind, at: n.created_at });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'couple_world', filter }, (p) => setWorld(p.new as World))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'couples', filter: `id=eq.${couple.id}` }, (p) => setCouple(p.new as Couple))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (p) => {
        const prof = p.new as Profile;
        if (prof.id !== me.id) setPartner(prof);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memory_folders', filter }, (p) => {
        void qc.invalidateQueries({ queryKey: keys.folders });
        const f = (p.new ?? {}) as MemoryFolder;
        if (f.id) void qc.invalidateQueries({ queryKey: keys.folder(f.id) });
        if (p.eventType === 'INSERT' && f.created_by !== me.id) toast({ title: t('places.partnerCreated', { name: partnerName(), title: f.title }), tone: 'love' });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memory_items', filter }, (p) => {
        const it = (p.new && 'folder_id' in p.new ? p.new : p.old) as Partial<MemoryItem>;
        if (it.folder_id) void qc.invalidateQueries({ queryKey: keys.items(it.folder_id) });
        void qc.invalidateQueries({ queryKey: keys.itemCounts });
        void qc.invalidateQueries({ queryKey: keys.sharedPhotos });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mood_checkins', filter }, () => void qc.invalidateQueries({ queryKey: keys.checkins }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'couple_events', filter }, () => void qc.invalidateQueries({ queryKey: keys.events }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pets', filter }, () => void qc.invalidateQueries({ queryKey: petKeys.ours }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'house_projects', filter }, () => void qc.invalidateQueries({ queryKey: keys.projects }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_sessions', filter }, (p) => {
        void qc.invalidateQueries({ queryKey: gameKeys.list });
        const g = p.new as Partial<GameSession>;
        if (p.eventType === 'INSERT' && g.created_by && g.created_by !== me.id) {
          toast({ title: t('games.invite', { name: partnerName(), game: t(`games.g.${g.game}.name`) }), body: t('games.inviteBody'), tone: 'love' });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'letters', filter }, (p) => {
        void qc.invalidateQueries({ queryKey: letterKeys.all });
        const l = p.new as Partial<Letter>;
        if (p.eventType !== 'INSERT' || !l.id || l.sender_id === me.id) return;
        // Content never appears in a toast: only who wrote and what kind of letter.
        if (l.kind === 'letter') push({ id: l.id, kind: 'letter' });
        else if (l.kind === 'capsule') toast({ title: t('letters.arrivedCapsule', { name: partnerName() }), tone: 'love' });
        else toast({ title: t('letters.arrivedNote', { name: partnerName() }), tone: 'love' });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'parallel_entries', filter }, (p) => {
        const e = p.new as Partial<Entry>;
        const mineThatDay = qc.getQueryData<ParallelData>(parallelKeys.all)?.entries.some((x) => x.day === e.day && x.user_id === me.id);
        void qc.invalidateQueries({ queryKey: parallelKeys.all });
        if (p.eventType !== 'INSERT' || !e.day || e.user_id === me.id) return;
        // Only that the partner answered, never what.
        toast({ title: mineThatDay ? t('parallel.revealedToast') : t('parallel.partnerDone', { name: partnerName() }), tone: 'love' });
      })
      // A partner's heart only reaches this device when it is a match (RLS).
      .on('postgres_changes', { event: '*', schema: 'public', table: 'date_likes', filter }, (p) => {
        void qc.invalidateQueries({ queryKey: dateKeys.likes });
        const l = p.new as Partial<Like>;
        if (p.eventType === 'INSERT' && l.user_id && l.user_id !== me.id && typeof l.idea === 'number') toast({ title: t('dates.matchTitle'), body: t(`dates.idea.${l.idea}`), tone: 'love' });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'planned_dates', filter }, (p) => {
        void qc.invalidateQueries({ queryKey: dateKeys.dates });
        const d = p.new as Partial<PlannedDate>;
        if (p.eventType === 'INSERT' && d.created_by && d.created_by !== me.id) toast({ title: t('dates.partnerPlanned', { name: partnerName(), title: d.title ?? '' }), tone: 'love' });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'future_items', filter }, (p) => {
        void qc.invalidateQueries({ queryKey: futureKeys.all });
        const f = p.new as Partial<FutureItem>;
        if (p.eventType === 'INSERT' && f.created_by && f.created_by !== me.id) toast({ title: t('future.partnerAdded', { name: partnerName(), title: f.title ?? '' }), tone: 'love' });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'future_steps', filter }, () => void qc.invalidateQueries({ queryKey: futureKeys.all }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trackers', filter }, () => void qc.invalidateQueries({ queryKey: storyKeys.trackers }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'songs', filter }, () => {
        void qc.invalidateQueries({ queryKey: songKeys.all });
        void qc.invalidateQueries({ queryKey: storyKeys.source });
      })
      // Only rows I may see arrive (RLS): my own, and my partner's once we both shared.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'love_checkins', filter }, () => void qc.invalidateQueries({ queryKey: loveKeys.all }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'house_comments', filter }, (p) => {
        void qc.invalidateQueries({ queryKey: commentKeys.all });
        const c = p.new as Partial<HouseComment>;
        if (p.eventType === 'INSERT' && c.author_id && c.author_id !== me.id) toast({ title: t('house.comments.partnerAdded', { name: partnerName() }), body: isolate(c.body ?? ''), tone: 'love' });
      })
      .subscribe();

    // Nudges sent while the app was closed arrive in one envelope, until it is opened.
    void supabase
      .from('nudges')
      .select('*')
      .is('seen_at', null)
      .neq('sender_id', me.id)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        const bundle = bundleNudges((data ?? []) as Nudge[]);
        if (bundle) push(bundle);
      });

    // If the partner closes the space, this device leaves it too.
    const membership = supabase
      .channel(`membership:${couple.id}`)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'couples' }, (p) => {
        if ((p.old as { id?: string }).id === couple.id) void reload();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
      void supabase.removeChannel(membership);
    };
  }, [couple, me, qc, push, setWorld, setPartner, setCouple, reload, t]);

  return <DeliveryOverlay />;
}
