import { describe, expect, it } from 'vitest';
import { todayIn, zonedInstant } from '@/i18n/format';
import { CAPSULE_HOUR } from '@/features/letters/model';
import { shiftDay } from '@/features/parallel/model';
import { admin, pairedCouple, type TestUser } from './helpers';

// Couples live in different places. The app works out "today" on the phone
// (todayIn) and the server checks it again from the profile's time zone; the
// two must agree everywhere, including half-hour and 45-minute offsets and
// the zones furthest from UTC.

const setZone = (u: TestUser, tz: string) => admin().from('profiles').update({ timezone: tz }).eq('id', u.id);
const answer = (u: TestUser, day: string) => u.client.rpc('answer_parallel_day', { p_day: day, p_body: `answer for ${day}` });
const errorOf = async (u: TestUser, day: string) => (await answer(u, day)).error?.message ?? null;

const ODD_ZONES = ['Asia/Kathmandu', 'America/St_Johns', 'Pacific/Chatham', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Pacific/Marquesas', 'Asia/Kolkata', 'Australia/Eucla'];

describe('time zones', () => {
  it.each(ODD_ZONES)('agrees with the phone on which days can be answered in %s', async (tz) => {
    const { a, b } = await pairedCouple();
    await setZone(a, tz);
    await setZone(b, tz);
    const today = todayIn(tz);
    // Run the checks away from midnight, so the clock cannot turn between them.
    const msToMidnight = zonedInstant(shiftDay(today, 1), 0, tz).getTime() - Date.now();
    if (msToMidnight < 20_000) await new Promise((r) => setTimeout(r, msToMidnight + 1000));
    const now = todayIn(tz);

    expect(await errorOf(a, shiftDay(now, 1))).toContain('invalid_day');
    expect(await errorOf(a, shiftDay(now, -2))).toContain('invalid_day');
    expect(await errorOf(a, now)).toBeNull();
    expect(await errorOf(b, shiftDay(now, -1))).toBeNull();
  });

  it('lets a couple 25 hours apart share a day, and says exactly when', async () => {
    const { a, b } = await pairedCouple();
    // Kiritimati is UTC+14 and Pago Pago UTC−11: the widest gap there is.
    await setZone(a, 'Pacific/Kiritimati');
    await setZone(b, 'Pacific/Pago_Pago');
    const ahead = todayIn('Pacific/Kiritimati');
    const behind = todayIn('Pacific/Pago_Pago');
    const gap = (Date.parse(ahead) - Date.parse(behind)) / 86400_000;
    expect([1, 2]).toContain(gap);

    // B's today is always open to B. A can match it as "yesterday", except in
    // the one hour a day when A's clock is already two dates ahead.
    expect(await errorOf(b, behind)).toBeNull();
    if (gap === 1) {
      expect(await errorOf(a, behind)).toBeNull();
      const revealed = (await a.client.from('parallel_answers').select('user_id').eq('day', behind)).data ?? [];
      expect(revealed).toHaveLength(2);
    } else {
      expect(await errorOf(a, behind)).toContain('invalid_day');
    }

    // Each day is open to both for 23 of its hours: from 11:00 UTC that day
    // (midnight in Pago Pago) until 10:00 UTC the next day (midnight two days
    // on in Kiritimati).
    const day = '2027-02-14';
    const opensForBoth = Math.max(zonedInstant(day, 0, 'Pacific/Kiritimati').getTime(), zonedInstant(day, 0, 'Pacific/Pago_Pago').getTime());
    const closesForA = zonedInstant(shiftDay(day, 2), 0, 'Pacific/Kiritimati').getTime();
    expect(new Date(opensForBoth).toISOString()).toBe('2027-02-14T11:00:00.000Z');
    expect((closesForA - opensForBoth) / 3600_000).toBe(23);
  });

  it('opens a time capsule at 9:00 in the writer’s zone, whatever the reader’s zone', async () => {
    const { a, b } = await pairedCouple();
    await setZone(a, 'Asia/Kathmandu');
    await setZone(b, 'America/St_Johns');
    // The capsule screen turns "the 14th" into 9:00 that day in A's zone.
    const day = shiftDay(todayIn('Asia/Kathmandu'), 3);
    const opensAt = zonedInstant(day, CAPSULE_HOUR, 'Asia/Kathmandu');
    expect(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit' }).format(opensAt)).toBe('09:00');
    expect(opensAt.toISOString()).toBe(`${day}T03:15:00.000Z`);

    const sent = await a.client.rpc('send_letter', { p_kind: 'capsule', p_body: 'See you soon', p_title: 'For later', p_opens_at: opensAt.toISOString() });
    expect(sent.error).toBeNull();
    const row = (await b.client.from('letters').select('opens_at').eq('sender_id', a.id).single()).data;
    expect(Date.parse(row!.opens_at)).toBe(opensAt.getTime());
    // In St John's (UTC−3:30) the same instant is 23:45 the day before.
    expect(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'America/St_Johns', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(opensAt),
    ).toBe(`${shiftDay(day, -1)}, 23:45`);
    // Sealed for B until then.
    expect((await b.client.from('letter_bodies').select('body')).data).toEqual([]);
  });
});
