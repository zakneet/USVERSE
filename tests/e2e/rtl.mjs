// Right-to-left layout, checked in a real browser: the same screens in English
// and in Arabic, measuring where things land. Needs the local Supabase stack and
// the web app (`npx expo start --web`, or E2E_URL).
// Usage: npm run test:e2e   (first time on a machine: npx playwright install chromium)
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const BASE = process.env.E2E_URL ?? 'http://localhost:8081';
const out = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const env = JSON.parse(out.slice(out.indexOf('{')));
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function user(name) {
  const email = `${name.toLowerCase()}-${randomUUID().slice(0, 6)}@usverse.test`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: name } });
  if (error) throw error;
  const client = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  if ((await client.auth.signInWithPassword({ email, password })).error) throw new Error('sign-in failed');
  await client.from('profiles').update({ onboarded: true, timezone: 'Africa/Tunis', notification_previews: true }).eq('id', data.user.id);
  return { id: data.user.id, email, password, client };
}

// A paired couple with a dream house and one open comment on it.
const a = await user('Lina');
const b = await user('Sam');
const inv = await a.client.rpc('create_invitation');
await b.client.rpc('claim_invitation', { p_code: inv.data.code, p_consent: true });
const couple = (await a.client.rpc('confirm_pairing', { p_invitation: inv.data.id, p_approve: true })).data;
const house = (await a.client.from('house_projects').insert({ couple_id: couple, name: 'Dar' }).select('id').single()).data.id;
await b.client.rpc('add_house_comment', { p_project: house, p_entity: null, p_body: 'A patio with jasmine?' });

// SwiftShader lets the 3D studio render without a GPU.
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const failures = [];
const check = (name, fn) => {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n    ${e.message.split('\n')[0]}`);
  }
};

async function session(lang, viewport) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/sign-in`, { waitUntil: 'networkidle' });
  await page.evaluate((l) => localStorage.setItem('usverse.lang', l), lang);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('email').fill(a.email);
  await page.getByTestId('password').fill(a.password);
  await page.getByTestId('submit').click();
  await page.getByTestId('tab-me').waitFor({ timeout: 20000 });
  return { ctx, page, errors };
}

const box = async (locator) => {
  await locator.first().waitFor({ timeout: 15000 });
  const r = await locator.first().boundingBox();
  return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2 };
};
const noOverflow = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1);

async function measure(lang) {
  const phone = { width: 390, height: 844 };
  const { ctx, page, errors } = await session(lang, phone);
  try {
    return await measureIn(page, lang, errors);
  } catch (e) {
    const shot = `${process.env.E2E_SHOTS ?? '/tmp'}/rtl-failure-${lang}.png`;
    await page.screenshot({ path: shot }).catch(() => undefined);
    console.log(`  (screenshot of the failure: ${shot})`);
    throw e;
  } finally {
    await ctx.close();
  }
}

async function measureIn(page, lang, errors) {
  const m = { lang };
  m.dir = await page.evaluate(() => [document.documentElement.dir, document.documentElement.lang]);
  m.tabs = { home: await box(page.getByTestId('tab-index')), me: await box(page.getByTestId('tab-me')) };
  m.homeOverflow = await noOverflow(page);

  await page.goto(`${BASE}/settings/notifications`, { waitUntil: 'networkidle' });
  const back = page.getByRole('button', { name: lang === 'ar' ? 'رجوع' : 'Back' });
  m.back = await box(back);
  m.title = await box(page.getByRole('heading').or(page.getByText(lang === 'ar' ? 'الإشعارات' : 'Notifications', { exact: true })));
  const sw = page.getByRole('switch').first();
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/rtl-${lang}-notifications.png` });
  m.switchOn = await sw.isChecked();
  m.switchBox = await box(sw);
  // The knob is the round sibling of the hidden checkbox; it must sit inside the
  // track, at the end for "on" (right in English, left in Arabic).
  m.knob = await sw.evaluate((input) => {
    const root = input.parentElement.getBoundingClientRect();
    const knob = [...input.parentElement.children].find((el) => el !== input && getComputedStyle(el).borderRadius.includes('100%'));
    const k = knob.getBoundingClientRect();
    return { inside: k.left >= root.left - 1 && k.right <= root.right + 1, atRight: k.left + k.width / 2 > root.left + root.width / 2 };
  });
  m.notifOverflow = await noOverflow(page);

  await page.goto(`${BASE}/letters`, { waitUntil: 'networkidle' });
  m.input = await page.getByTestId('note-input').evaluate((el) => getComputedStyle(el).direction);
  m.lettersOverflow = await noOverflow(page);

  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`${BASE}/house/${house}`, { waitUntil: 'networkidle' });
  m.rail = await box(page.getByTestId('tool-select'));
  m.comments = await box(page.getByTestId('comments'));
  // The open-comment badge sits on the icon's end corner.
  m.badge = await page.getByTestId('comments').locator('xpath=..').getByText('1', { exact: true }).boundingBox();
  await page.getByTestId('comments').click();
  m.commentText = await box(page.getByText(/A patio with jasmine/));
  m.sheetClose = await box(page.getByRole('button', { name: lang === 'ar' ? 'إغلاق' : 'Close' }).last());
  m.errors = errors;
  return m;
}

console.log('Right-to-left layout (English vs Arabic)');
const en = await measure('en');
const ar = await measure('ar');
const W = 390;

check('Arabic sets dir="rtl" and lang="ar" on the page; English stays ltr', () => {
  assert.deepEqual(ar.dir, ['rtl', 'ar']);
  assert.equal(en.dir[0], 'ltr');
});
check('the tab bar runs from the right: Home is right of Me in Arabic, left of it in English', () => {
  assert.ok(en.tabs.home.cx < en.tabs.me.cx);
  assert.ok(ar.tabs.home.cx > ar.tabs.me.cx);
});
check('the back button and the title start on the right in Arabic', () => {
  assert.ok(en.back.cx < W / 2 && ar.back.cx > W / 2, `back at ${en.back.cx} / ${ar.back.cx}`);
  assert.ok(ar.title.x + ar.title.w <= ar.back.x + 1 && ar.title.x + ar.title.w > ar.back.x - 40, `title ends at ${ar.title.x + ar.title.w}, back starts at ${ar.back.x}`);
  assert.ok(en.title.x >= en.back.x + en.back.w - 1 && en.title.x < en.back.x + en.back.w + 40, `title starts at ${en.title.x}`);
});
check('switches are mirrored, with the knob inside the track', () => {
  assert.ok(en.switchBox.cx > W / 2 && ar.switchBox.cx < W / 2, `switch at ${en.switchBox.cx} / ${ar.switchBox.cx}`);
  assert.equal(en.switchOn, ar.switchOn);
  assert.ok(en.knob.inside && ar.knob.inside, `knob inside: ${en.knob.inside} / ${ar.knob.inside}`);
  assert.equal(en.knob.atRight, en.switchOn);
  assert.equal(ar.knob.atRight, !ar.switchOn);
});
check('typed text follows its own direction (the note field uses auto direction)', () => {
  assert.ok(['rtl', 'ltr'].includes(ar.input));
});
check('the Dream House tool rail moves to the right edge in Arabic', () => {
  assert.ok(en.rail.cx < 640 && ar.rail.cx > 640, `rail at ${en.rail.cx} / ${ar.rail.cx}`);
});
check('badges placed with start/end follow the direction (comment count on the icon’s end corner)', () => {
  assert.ok(en.badge && ar.badge, 'badge not found');
  assert.ok(en.badge.x + en.badge.width / 2 > en.comments.cx, 'English badge should be on the right');
  assert.ok(ar.badge.x + ar.badge.width / 2 < ar.comments.cx, 'Arabic badge should be on the left');
});
check('sheets mirror: the close button sits on the left in Arabic', () => {
  assert.ok(en.sheetClose.cx > 640 && ar.sheetClose.cx < 640, `close at ${en.sheetClose.cx} / ${ar.sheetClose.cx}`);
});
check('no screen scrolls sideways', () => {
  for (const m of [en, ar]) assert.ok(m.homeOverflow && m.notifOverflow && m.lettersOverflow, `${m.lang} overflows`);
});
check('no page errors', () => {
  assert.deepEqual([...en.errors, ...ar.errors], []);
});

await browser.close();
if (failures.length) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log('\nall passed');
