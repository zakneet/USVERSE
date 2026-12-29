/** Maps backend errors to translation keys; never shows raw SQL to people. */
const KNOWN = [
  'invalid_invitation',
  'cannot_pair_self',
  'already_paired',
  'consent_required',
  'too_many_attempts',
  'not_paired',
  'confirmation_required',
  'slow_down',
  'not_allowed',
  'project_too_large',
  'invalid_letter',
  'invalid_open_date',
  'invalid_day',
  'invalid_answer',
  'already_revealed',
  'invalid_plan',
  'invalid_dream',
  'invalid_counter',
  'invalid_comment',
  'invalid_device',
  'invalid_card',
  'too_many_cards',
  'spicy_off',
  'not_yours',
  'invalid_checkin',
  'invalid_song',
  'invalid_voice',
  'invalid_photos',
  'not_enough_photos',
  'not_enough_letters',
  'not_enough_story',
  'already_adopted',
  'invalid_pet',
] as const;

export function errorKey(err: unknown): string {
  const e = err as { code?: string; message?: string; name?: string } | null;
  const code = e?.code ?? '';
  const msg = (e?.message ?? String(err ?? '')).toLowerCase();
  for (const k of KNOWN) if (msg.includes(k)) return `errors.${k}`;
  if (code === 'invalid_credentials' || msg.includes('invalid login')) return 'errors.invalid_credentials';
  if (code === 'user_already_exists' || msg.includes('already registered')) return 'errors.user_exists';
  if (code === 'weak_password' || msg.includes('password should')) return 'errors.weak_password';
  if (code === 'email_not_confirmed') return 'errors.email_not_confirmed';
  if (code === 'otp_expired' || msg.includes('token has expired or is invalid')) return 'errors.invalid_code';
  if (code === 'same_password') return 'errors.same_password';
  if (code === 'email_address_not_authorized' || code === 'email_provider_disabled') return 'errors.email_unavailable';
  if (code === 'signup_disabled' || msg.includes('signups not allowed')) return 'errors.signup_disabled';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return 'errors.rate_limited';
  if (code === 'validation_failed' || msg.includes('invalid email') || msg.includes('unable to validate email')) return 'errors.invalid_email';
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('timeout') || msg.includes('offline')) return 'errors.network';
  return 'errors.generic';
}
