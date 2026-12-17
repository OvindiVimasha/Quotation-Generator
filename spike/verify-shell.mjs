/** Screenshots the shell in all three languages on a cheap-Android viewport. */
import { chromium } from 'playwright';
import path from 'node:path';

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 360, height: 740 },   // common budget Android size
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

const shots = [];
for (const lang of ['en', 'si', 'ta']) {
  await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
  await page.evaluate((l) => localStorage.setItem('qg.lang', l), lang);
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const file = path.resolve('spike/out/shell-' + lang + '.png');
  await page.screenshot({ path: file, fullPage: true });
  const htmlLang = await page.evaluate(() => document.documentElement.lang);
  const font = await page.evaluate(() =>
    getComputedStyle(document.body).fontFamily.split(',')[0].replace(/"/g, ''));
  const title = await page.locator('h1').first().innerText();
  shots.push({ lang, htmlLang, font, title });
}
console.log(JSON.stringify(shots, null, 2));
console.log('console errors:', errors.length ? errors : 'none');

await browser.close();
