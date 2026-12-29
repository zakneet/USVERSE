// Builds the sign-up and password emails from the app's locale files, so they
// speak the person's language (their `locale` in the account's metadata).
// The emails carry a code to type in the app, never a link: on an iPhone a link
// opens Safari, which does not share its session with the installed app.
// `npm test` fails when the files drift. Usage: node scripts/email-templates.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LANGS = ['en', 'fr', 'ar'];
const RTL = new Set(['ar']);
const KINDS = { confirmation: 'confirm', recovery: 'recovery' };

const locale = (lang) => JSON.parse(readFileSync(new URL(`../src/i18n/locales/${lang}.json`, import.meta.url), 'utf8'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Go templates: pick the branch for the person's language, English when unknown.
const byLang = (parts) => `{{ $l := printf "%v" .Data.locale }}{{ if eq $l "${LANGS[1]}" }}${parts[LANGS[1]]}{{ else if eq $l "${LANGS[2]}" }}${parts[LANGS[2]]}{{ else }}${parts[LANGS[0]]}{{ end }}`;

function page(lang, s, kind) {
  const dir = RTL.has(lang) ? 'rtl' : 'ltr';
  const font = RTL.has(lang) ? "'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif" : "'DM Sans',Helvetica,Arial,sans-serif";
  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(s.email[kind].title)}</title></head>
<body style="margin:0;padding:0;background:#FFF4EC;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF4EC;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="max-width:460px;background:#FFFFFF;border-radius:28px;overflow:hidden;font-family:${font};color:#2B1B33;text-align:${dir === 'rtl' ? 'right' : 'left'};">
<tr><td style="height:8px;background:#7B61D9;background-image:linear-gradient(90deg,#7B61D9,#C2416F);font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:32px 32px 8px;">
<div style="font-size:13px;letter-spacing:3px;font-weight:700;color:#C2416F;">USVERSE</div>
<h1 style="margin:12px 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:34px;font-weight:600;color:#2B1B33;">${esc(s.email[kind].title)}</h1>
<p style="margin:0 0 20px;font-size:16px;line-height:24px;color:#5C4A66;">${esc(s.email[kind].body)}</p>
</td></tr>
<tr><td align="center" style="padding:0 32px;">
<div dir="ltr" style="display:inline-block;padding:16px 24px;border-radius:20px;background:#F3EEFF;border:1px solid #E2D8FF;font-family:'SF Mono',Menlo,Consolas,monospace;font-size:34px;line-height:40px;letter-spacing:10px;font-weight:700;color:#4B2F8F;">{{ .Token }}</div>
</td></tr>
<tr><td style="padding:20px 32px 32px;">
<p style="margin:0 0 8px;font-size:14px;line-height:21px;color:#5C4A66;">${esc(s.email.expires)}</p>
<p style="margin:0;font-size:14px;line-height:21px;color:#8A7A92;">${esc(s.email.ignore)}</p>
</td></tr>
</table>
<p style="margin:16px 0 0;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:14px;color:#8A7A92;">${esc(s.welcome.title)}</p>
</td></tr>
</table>
</body>
</html>`;
}

/** The Go templates the auth server renders: one page and one subject per kind of email. */
export function emailTemplates() {
  const strings = Object.fromEntries(LANGS.map((l) => [l, locale(l)]));
  const out = {};
  for (const [file, kind] of Object.entries(KINDS)) {
    out[file] = {
      subject: byLang(Object.fromEntries(LANGS.map((l) => [l, strings[l].email[kind].subject.replace('{{code}}', '{{ .Token }}')]))),
      html: byLang(Object.fromEntries(LANGS.map((l) => [l, page(l, strings[l], kind)]))) + '\n',
    };
  }
  return out;
}

const CONFIG = new URL('../supabase/config.jsonc', import.meta.url);
/** The local stack's config.jsonc, with each email's subject in step with the templates. */
export function localConfig() {
  let text = readFileSync(CONFIG, 'utf8');
  for (const [file, t] of Object.entries(emailTemplates())) {
    const re = new RegExp(`("${file}": \\{ "subject": )"(?:[^"\\\\]|\\\\.)*"`);
    if (!re.test(text)) throw new Error(`supabase/config.jsonc has no auth.email.template.${file}`);
    text = text.replace(re, (_, head) => head + JSON.stringify(t.subject));
  }
  return text;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [file, t] of Object.entries(emailTemplates())) {
    writeFileSync(new URL(`../supabase/templates/${file}.html`, import.meta.url), t.html);
    writeFileSync(new URL(`../supabase/templates/${file}.subject`, import.meta.url), t.subject + '\n');
  }
  writeFileSync(CONFIG, localConfig());
  console.log('supabase/templates and the local config updated');
}
