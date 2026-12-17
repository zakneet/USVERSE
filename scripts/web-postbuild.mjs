// Makes the exported web build installable on phones ("Add to Home Screen") and
// servable from a sub-path such as GitHub Pages.
// Usage: node scripts/web-postbuild.mjs <dist dir> [base path, e.g. /USVERSE]
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const base = (process.argv[3] ?? '').replace(/\/$/, '');
const index = join(dist, 'index.html');

const manifest = {
  name: 'USVERSE',
  short_name: 'USVERSE',
  description: 'Your world. Your person. Your story.',
  start_url: `${base}/`,
  scope: `${base}/`,
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#FFFBF6',
  theme_color: '#FFF6EC',
  icons: [
    { src: `${base}/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: `${base}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: `${base}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
writeFileSync(join(dist, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

const head = [
  `<link rel="manifest" href="${base}/manifest.webmanifest">`,
  `<link rel="apple-touch-icon" href="${base}/apple-touch-icon.png">`,
  '<meta name="theme-color" content="#FFF6EC" media="(prefers-color-scheme: light)">',
  '<meta name="theme-color" content="#160E1A" media="(prefers-color-scheme: dark)">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="USVERSE">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<meta name="description" content="Your world. Your person. Your story.">',
  '<meta name="robots" content="noindex">',
].join('\n    ');

let html = readFileSync(index, 'utf8');
// Safe to run again: an earlier block (from another base path) is replaced.
html = html.replace(/\s*<!-- install -->[\s\S]*?<!-- \/install -->/, '').replace('</head>', `    <!-- install -->\n    ${head}\n    <!-- /install -->\n  </head>`);
html = html.replace(/<meta name="viewport" content="[^"]*"\s*\/?>/, '<meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover">');
writeFileSync(index, html);

// GitHub Pages serves 404.html for unknown paths: the app's router takes over from there.
copyFileSync(index, join(dist, '404.html'));
writeFileSync(join(dist, '.nojekyll'), '');
console.log(`web build ready in ${dist} (base "${base || '/'}")`);
