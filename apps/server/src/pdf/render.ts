/**
 * Renders a quote to PDF with headless Chromium.
 *
 * ONE long-lived browser is kept (launching costs ~1 s and ~100 MB each
 * time); each PDF uses a fresh page that is closed afterwards. The spike
 * measured ~225 MB peak, so this fits a 1 GB VPS with swap. Renders are
 * queued one at a time so two simultaneous requests can never double that.
 *
 * Fonts are static TTF instances (see spike/FINDINGS.md: variable fonts at
 * non-default weights make Chromium emit huge Type3 fonts). They are fed to
 * the page through request interception, so nothing touches the network or
 * the file system from inside the page.
 */
import { chromium, type Browser } from 'playwright';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Lang } from '@qg/shared';
import type { QuoteBundle } from '../lib/quote-data.js';
import { fromRoot } from '../lib/paths.js';
import { pdfHtml } from './quote-html.js';

const FONT_DIR = fromRoot('assets/fonts');
const FONT_ORIGIN = 'http://fonts.invalid';

const LAUNCH_ARGS = [
  '--disable-dev-shm-usage', '--disable-gpu', '--disable-extensions',
  '--disable-background-networking', '--disable-sync', '--no-first-run',
  '--renderer-process-limit=1', '--js-flags=--max-old-space-size=256',
];

let browserPromise: Promise<Browser> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium.launch({ args: LAUNCH_ARGS }).then((b) => {
      // If Chromium dies, forget it so the next request launches a new one.
      b.on('disconnected', () => { browserPromise = null; });
      return b;
    });
    browserPromise.catch(() => { browserPromise = null; });
  }
  return browserPromise;
}

async function renderOnce(html: string): Promise<Buffer> {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.route(`${FONT_ORIGIN}/**`, async (route) => {
      const file = path.basename(new URL(route.request().url()).pathname);
      // basename() blocks any path tricks; only our six font files exist.
      try {
        await route.fulfill({ body: await readFile(path.join(FONT_DIR, file)), contentType: 'font/ttf' });
      } catch {
        await route.abort();
      }
    });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate('document.fonts.ready.then(() => true)');
    return Buffer.from(await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true }));
  } finally {
    await page.close().catch(() => {});
  }
}

export function renderQuotePdf(bundle: QuoteBundle, lang: Lang): Promise<Buffer> {
  const html = pdfHtml(bundle, lang, FONT_ORIGIN);
  // Serialise: wait for the previous render, whether it worked or not.
  const run = queue.then(() => renderOnce(html), () => renderOnce(html));
  queue = run.catch(() => {});
  return run;
}

export async function closePdfBrowser(): Promise<void> {
  if (!browserPromise) return;
  const b = await browserPromise.catch(() => null);
  browserPromise = null;
  await b?.close().catch(() => {});
}
