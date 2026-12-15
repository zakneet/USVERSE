import { Copy, Heart, KeyRound, Link2, Share2 } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { Platform, Share, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { Avatar, Button, Chip, Field, haptic, OrbitLoader, Screen, Segmented, Surface, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

type Invitation = { id: string; code: string; expires_at: string };
type PersonPreview = Pick<Profile, 'display_name' | 'nickname' | 'avatar' | 'accent'>;
type Claim = PersonPreview & { invitation_id: string };

export default function Pair() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'invite' | 'join'>('invite');
  return (
    <Screen eyebrow={t('onboarding.step', { n: 2, total: 2 })} title={t('pair.title')}>
      <Text tone="muted">{t('pair.body')}</Text>
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'invite', label: t('pair.inviteTab'), icon: Link2 },
          { value: 'join', label: t('pair.joinTab'), icon: KeyRound },
        ]}
      />
      {mode === 'invite' ? <InvitePanel /> : <JoinPanel />}
      <SignOutLink />
    </Screen>
  );
}

function SignOutLink() {
  const { t } = useTranslation();
  const signOut = useSession((s) => s.signOut);
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space[2] }}>
      <Button label={t('settings.privacy')} variant="ghost" size="sm" onPress={() => router.push('/settings/privacy')} />
      <Button label={t('settings.signOut')} variant="ghost" size="sm" onPress={signOut} />
    </View>
  );
}

/** Partner A: creates a code, then confirms the person who claimed it. */
function InvitePanel() {
  const { t } = useTranslation();
  const { colors, accent } = useTheme();
  const me = useSession((s) => s.profile)!;
  const reload = useSession((s) => s.reload);
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [claim, setClaim] = useState<Claim | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = useCallback(async () => {
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('create_invitation');
    setBusy(false);
    if (err) setError(t(errorKey(err)));
    else setInvitation(data as Invitation);
  }, [t]);

  // Existing open invitation?
  useEffect(() => {
    void supabase
      .from('invitations')
      .select('id, code, expires_at')
      .eq('inviter_id', me.id)
      .is('confirmed_at', null)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data?.[0]) setInvitation(data[0] as Invitation);
      });
  }, [me.id]);

  // Wait for a claim: realtime + polling fallback.
  useEffect(() => {
    if (!invitation) return;
    let alive = true;
    const check = async () => {
      const { data } = await supabase.rpc('pending_claim');
      if (alive && data) setClaim(data as Claim);
    };
    void check();
    const channel = supabase
      .channel(`invite:${invitation.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'invitations', filter: `id=eq.${invitation.id}` }, () => void check())
      .subscribe();
    const poll = setInterval(check, 4000);
    return () => {
      alive = false;
      clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [invitation]);

  async function decide(approve: boolean) {
    if (!claim) return;
    setBusy(true);
    const { error: err } = await supabase.rpc('confirm_pairing', { p_invitation: claim.invitation_id, p_approve: approve });
    setBusy(false);
    if (err) {
      setError(t(errorKey(err)));
      return;
    }
    if (approve) {
      haptic('success');
      await reload();
    } else {
      setClaim(null);
      setInvitation(null);
    }
  }

  async function share() {
    if (!invitation) return;
    const message = t('pair.shareMessage', { name: me.display_name, code: invitation.code });
    if (Platform.OS === 'web') {
      await navigator.clipboard?.writeText(invitation.code).catch(() => undefined);
      toast({ title: t('pair.copied') });
    } else {
      await Share.share({ message });
    }
  }

  if (claim) {
    return (
      <Animated.View entering={ZoomIn.springify().damping(14)}>
        <Surface style={{ alignItems: 'center', gap: space[4], paddingVertical: space[8] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Avatar spec={me.avatar} accent={me.accent} size={84} />
            <Heart size={28} color={colors.love} fill={colors.love} />
            <Avatar spec={claim.avatar} accent={claim.accent} size={84} seed={3} />
          </View>
          <Text variant="headline" align="center">
            {t('pair.confirmTitle', { name: claim.display_name })}
          </Text>
          <Text tone="muted" align="center">
            {t('pair.confirmBody')}
          </Text>
          <View style={{ flexDirection: 'row', gap: space[3] }}>
            <Button label={t('pair.decline')} variant="secondary" onPress={() => decide(false)} disabled={busy} />
            <Button label={t('pair.approve')} variant="love" icon={Heart} onPress={() => decide(true)} loading={busy} testID="approve" />
          </View>
          {error ? <Text tone="danger">{error}</Text> : null}
        </Surface>
      </Animated.View>
    );
  }

  if (!invitation) {
    return (
      <Surface style={{ gap: space[4], alignItems: 'center', paddingVertical: space[8] }}>
        <Text align="center" tone="muted">
          {t('pair.inviteExplain')}
        </Text>
        <Button label={t('pair.createCode')} icon={Link2} onPress={create} loading={busy} testID="create-code" />
        {error ? <Text tone="danger">{error}</Text> : null}
      </Surface>
    );
  }

  return (
    <Animated.View entering={FadeIn}>
      <Surface style={{ gap: space[5], alignItems: 'center', paddingVertical: space[8] }}>
        <Text variant="overline" tone="muted">
          {t('pair.codeLabel')}
        </Text>
        <Tap onPress={share} accessibilityLabel={t('pair.shareCode')} pressScale={0.98}>
          <View style={{ flexDirection: 'row', gap: space[2] }} testID="invite-code">
            {invitation.code.split('').map((ch, i) => (
              <View
                key={i}
                style={{
                  width: 44,
                  height: 56,
                  borderRadius: radius.sm,
                  backgroundColor: accent.soft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text variant="title" color={accent.ink}>
                  {ch}
                </Text>
              </View>
            ))}
          </View>
        </Tap>
        <Button label={Platform.OS === 'web' ? t('pair.copyCode') : t('pair.shareCode')} icon={Platform.OS === 'web' ? Copy : Share2} variant="secondary" onPress={share} />
        <OrbitLoader size={44} label={t('pair.waiting')} />
        <Text variant="caption" tone="subtle" align="center">
          {t('pair.expires')}
        </Text>
      </Surface>
    </Animated.View>
  );
}

/** Partner B: enters the code, sees who it belongs to, consents, waits. */
function JoinPanel() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reload = useSession((s) => s.reload);
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<PersonPreview | null>(null);
  const [consent, setConsent] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  async function lookUp() {
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('preview_invitation', { p_code: code });
    setBusy(false);
    if (err) setError(t(errorKey(err)));
    else setPreview(data as PersonPreview);
  }

  async function claim() {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.rpc('claim_invitation', { p_code: code, p_consent: consent });
    setBusy(false);
    if (err) {
      setError(t(errorKey(err)));
      return;
    }
    setClaimed(true);
  }

  useEffect(() => {
    if (!claimed) return;
    poll.current = setInterval(async () => {
      const { data } = await supabase.rpc('my_couple_id');
      if (data) {
        haptic('success');
        if (poll.current) clearInterval(poll.current);
        await reload();
      }
    }, 2500);
    return () => {
      if (poll.current) clearInterval(poll.current);
    };
  }, [claimed, reload]);

  if (claimed && preview) {
    return (
      <Surface style={{ alignItems: 'center', gap: space[4], paddingVertical: space[8] }}>
        <Avatar spec={preview.avatar} accent={preview.accent} size={96} seed={3} />
        <OrbitLoader size={44} label={t('pair.waitingConfirm', { name: preview.display_name })} />
      </Surface>
    );
  }

  return (
    <Surface style={{ gap: space[4] }}>
      <Field
        label={t('pair.enterCode')}
        value={code}
        onChangeText={(v) => {
          setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
          setPreview(null);
        }}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={6}
        style={{ fontSize: 24, letterSpacing: 8, textAlign: 'center' }}
        testID="join-code"
      />
      {!preview ? (
        <Button label={t('pair.lookUp')} onPress={lookUp} loading={busy} disabled={code.length !== 6} testID="look-up" />
      ) : (
        <Animated.View entering={FadeIn} style={{ gap: space[4], alignItems: 'center' }}>
          <Avatar spec={preview.avatar} accent={preview.accent} size={96} seed={3} />
          <Text variant="headline" align="center">
            {t('pair.previewTitle', { name: preview.display_name })}
          </Text>
          <Chip
            label={t('pair.consent', { name: preview.display_name })}
            selected={consent}
            onPress={() => setConsent(!consent)}
            icon={Heart}
          />
          <Text variant="caption" tone="subtle" align="center">
            {t('pair.consentHint')}
          </Text>
          <Button label={t('pair.join')} variant="love" icon={Heart} onPress={claim} loading={busy} disabled={!consent} testID="claim" />
        </Animated.View>
      )}
      {error ? (
        <Text tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <Text variant="caption" tone="subtle">
        {t('pair.privacyNote')}
      </Text>
    </Surface>
  );
}
