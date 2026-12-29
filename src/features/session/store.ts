import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';
import { supabase, supabaseConfigured } from '@/lib/supabase';
import type { Couple, Profile, World } from '@/lib/types';
import { turnOff } from '@/features/notifications/push';
import { forgetPictures } from '@/features/world/front/still';

export type SessionStatus = 'booting' | 'unconfigured' | 'signedOut' | 'needsProfile' | 'needsPair' | 'ready' | 'error';

type SessionState = {
  status: SessionStatus;
  session: Session | null;
  profile: Profile | null;
  couple: Couple | null;
  partner: Profile | null;
  world: World | null;
  error: string | null;
  init: () => Promise<void>;
  reload: () => Promise<void>;
  patchProfile: (patch: Partial<Profile>) => Promise<void>;
  setWorld: (w: World) => void;
  setPartner: (p: Profile) => void;
  setCouple: (c: Couple) => void;
  signOut: () => Promise<void>;
};

let initialized = false;

/** The account's emails (codes to confirm or reset) are written in the language the person uses in the app. */
function syncEmailLanguage(session: Session, locale: string) {
  if (session.user.user_metadata?.locale === locale) return;
  void supabase.auth.updateUser({ data: { locale } }).catch(() => undefined);
}

export const useSession = create<SessionState>((set, get) => ({
  status: 'booting',
  session: null,
  profile: null,
  couple: null,
  partner: null,
  world: null,
  error: null,

  init: async () => {
    if (initialized) return;
    initialized = true;
    if (!supabaseConfigured) {
      set({ status: 'unconfigured' });
      return;
    }
    const { data } = await supabase.auth.getSession();
    set({ session: data.session });
    supabase.auth.onAuthStateChange((event, session) => {
      const prev = get().session;
      set({ session });
      if (event === 'SIGNED_OUT' || !session) {
        set({ status: 'signedOut', profile: null, couple: null, partner: null, world: null });
      } else if (!prev || prev.user.id !== session.user.id || event === 'SIGNED_IN') {
        void get().reload();
      }
      if (session) void supabase.realtime.setAuth(session.access_token);
    });
    if (data.session) await get().reload();
    else set({ status: 'signedOut' });
  },

  reload: async () => {
    const session = get().session;
    if (!session) {
      set({ status: 'signedOut' });
      return;
    }
    try {
      const uid = session.user.id;
      const { data: profile, error: pErr } = await supabase.from('profiles').select('*').eq('id', uid).single();
      if (pErr) throw pErr;
      const { data: coupleId } = await supabase.rpc('my_couple_id');
      let couple: Couple | null = null;
      let partner: Profile | null = null;
      let world: World | null = null;
      if (coupleId) {
        const [c, p, w] = await Promise.all([
          supabase.from('couples').select('*').eq('id', coupleId).single(),
          supabase.from('profiles').select('*').neq('id', uid).maybeSingle(),
          supabase.from('couple_world').select('*').eq('couple_id', coupleId).maybeSingle(),
        ]);
        couple = c.data as Couple;
        partner = (p.data as Profile) ?? null;
        world = (w.data as World) ?? null;
      }
      const typed = profile as Profile;
      syncEmailLanguage(session, typed.locale);
      set({ profile: typed, couple, partner, world, error: null, status: !typed.onboarded ? 'needsProfile' : couple ? 'ready' : 'needsPair' });
    } catch (err) {
      // Supabase errors are plain objects: show their message and code rather than "[object Object]".
      const e = err as { message?: string; code?: string };
      set({ status: 'error', error: e?.message ? (e.code ? `${e.message} (${e.code})` : e.message) : String(err) });
    }
  },

  patchProfile: async (patch) => {
    const profile = get().profile;
    if (!profile) return;
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', profile.id).select().single();
    if (error) throw error;
    set({ profile: data as Profile });
    const session = get().session;
    if (patch.locale && session) syncEmailLanguage(session, patch.locale);
  },

  setWorld: (world) => set({ world }),
  setPartner: (partner) => set({ partner }),
  setCouple: (couple) => set({ couple }),

  signOut: async () => {
    // This device stops receiving this account's notifications.
    await Promise.race([turnOff().catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);
    await supabase.auth.signOut();
    void forgetPictures();
    set({ status: 'signedOut', session: null, profile: null, couple: null, partner: null, world: null });
  },
}));

export const useMe = () => useSession((s) => s.profile);
export const usePartner = () => useSession((s) => s.partner);
export const useCouple = () => useSession((s) => s.couple);
