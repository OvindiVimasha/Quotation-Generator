import { chromium } from 'playwright';
const browser = await chromium.launch();
for (const [lang, tradeBtn, startBtn] of [['si','Both',/ආරම්භ කරන්න/],['ta','Both',/தொடங்கு/]]) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.addInitScript((l) => localStorage.setItem('qg.lang', l), lang);
  await page.goto('http://localhost:5173/');
  const phone = '069' + String(Math.floor(1000000 + Math.random() * 8999999));
  await page.locator('.login-tab').nth(1).click();
  await page.locator('input[name=phone]').fill(phone);
  await page.locator('input[autocomplete=name]').fill('Test');
  await page.locator('.trade-btn').nth(2).click();
  await page.locator('input.pin-input').fill('482913');
  await page.locator('button[type=submit]').click();
  await page.locator('a.nav-link[href="/prices"]').click();
  await page.locator('.empty-actions .btn-primary').first().click();
  await page.waitForSelector('.item');
  await page.screenshot({ path: `spike/out/seeded-${lang}.png` });
  console.log(lang, 'first item:', await page.locator('.item-name').first().innerText(), '| unit:', await page.locator('.item-sub').first().innerText());
  await ctx.close();
}
await browser.close();
