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
  // Games lie down: the phone turns the app like any other.
  orientation: 'any',
  background_color: '#FFFBF6',
  theme_color: '#FFF6EC',
  icons: [
    { src: `${base}/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: `${base}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: `${base}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
writeFileSync(join(dist, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

// iPhone launch screens (tools/splash.py): device size in points and pixel ratio.
const SPLASH = [
  [750, 1334, 2],
  [828, 1792, 2],
  [1125, 2436, 3],
  [1170, 2532, 3],
  [1080, 2340, 3],
  [1179, 2556, 3],
  [1284, 2778, 3],
  [1290, 2796, 3],
  [1206, 2622, 3],
  [1320, 2868, 3],
];
const splash = SPLASH.map(
  ([w, h, r]) =>
    `<link rel="apple-touch-startup-image" href="${base}/splash/${w}x${h}.png" media="(device-width: ${w / r}px) and (device-height: ${h / r}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)">`,
);
// Painted before the app's JavaScript loads: no white flash, no rubber-band gaps, no grey tap boxes.
const style = `<style>html,body{background:#FFFBF6;-webkit-text-size-adjust:100%;text-size-adjust:100%;overscroll-behavior:none}@media (prefers-color-scheme:dark){html,body{background:#160E1A}}*{-webkit-tap-highlight-color:transparent}[role=button],[role=tab],[role=switch]{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}</style>`;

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
  '<meta name="format-detection" content="telephone=no">',
  style,
  ...splash,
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
