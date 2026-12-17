/**
 * Renders the PWA icons from an inline SVG using the Chromium that
 * Playwright already installs - so there is no image-library dependency.
 *
 *   node scripts/build-icons.mjs
 */
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'apps', 'web', 'public', 'icons');

const MAIN = '#1C5FD0';
const PAPER = '#FFFFFF';
const ACCENT = '#F5A524';
const BG = '#F4F8FC';

/**
 * `maskable` icons must keep their content inside the safe zone - a circle
 * of 80% diameter - because Android crops them to the launcher's shape.
 * So the maskable variant draws the same mark smaller on a full bleed.
 */
function svg({ size, maskable }) {
  const pad = maskable ? size * 0.22 : size * 0.08;
  const inner = size - pad * 2;
  const r = maskable ? 0 : size * 0.22;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" rx="${r}" fill="${MAIN}"/>
    <g transform="translate(${pad} ${pad}) scale(${inner / 64})">
      <path d="M4 2h26l10 10v38a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z" fill="${PAPER}"/>
      <path d="M30 2v10h10z" fill="${BG}"/>
      <rect x="8" y="20" width="24" height="4" rx="2" fill="${MAIN}"/>
      <rect x="8" y="30" width="18" height="4" rx="2" fill="${MAIN}"/>
      <rect x="8" y="40" width="12" height="4" rx="2" fill="${ACCENT}"/>
    </g>
  </svg>`;
}

const TARGETS = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-512-maskable.png', size: 512, maskable: true },
];

const browser = await chromium.launch();
const page = await browser.newPage();

for (const t of TARGETS) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<style>html,body{margin:0;padding:0;background:transparent}</style>${svg(t)}`,
    { waitUntil: 'load' },
  );
  await page.screenshot({
    path: path.join(outDir, t.file),
    omitBackground: true,
    clip: { x: 0, y: 0, width: t.size, height: t.size },
  });
  console.log(`  ${t.file}  ${t.size}x${t.size}${t.maskable ? ' (maskable)' : ''}`);
}

await browser.close();
console.log('icons written to apps/web/public/icons/');
