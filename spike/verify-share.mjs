import { chromium } from 'playwright';
import { writeFileSync, readFileSync } from 'node:fs';
const W = 'http://localhost:5173';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && errors.push(m.text()));
await page.addInitScript(() => { window.__opened = []; window.__printed = 0; window.open = (u) => { window.__opened.push(String(u)); return null; }; window.print = () => { window.__printed++; }; });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { c ? pass++ : fail++; console.log((c ? '  PASS ' : '  FAIL ') + m + (c ? '' : '  ' + x)); };
const nav = (i) => page.locator(`a.nav-link[href="${['/', '/customers', '/prices', '/settings'][i]}"]`).click(); // 0 quotes, 1 customers, 2 prices, 3 settings
const phone = '070' + String(Math.floor(1000000 + Math.random() * 8999999)), PIN = '482913';
const dexieCount = (store) => page.evaluate(async (s) => (await (await import('/src/db/schema.ts')).db.table(s).toArray()).filter((r) => !r.deletedAt).length, store);

console.log('== setup ==');
await page.goto(W + '/');
await page.locator('.login-tab').nth(1).click();
await page.locator('input[name=phone]').fill(phone);
await page.locator('input[autocomplete=name]').fill('Kasun Perera');
await page.locator('.trade-btn').nth(2).click();
await page.locator('input.pin-input').fill(PIN);
await page.locator('button[type=submit]').click();
await page.locator('.nav-link').nth(1).waitFor();
await nav(2);
await page.locator('.empty-actions .btn-primary').first().click();
await page.waitForSelector('.item');

console.log('\n== business profile + logo ==');
await nav(3);
await page.locator('.profile-card input.field-input').nth(1).fill('Cool Care Lanka');
await page.locator('.profile-card input[type=tel]').fill('077 111 2222');
// a real 40x40 PNG made in the page, uploaded through the file input
const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#1C5FD0'; x.fillRect(0, 0, 400, 300); x.fillStyle = '#F5A524'; x.fillRect(100, 75, 200, 150); return c.toDataURL('image/png').split(',')[1]; });
await page.locator('.profile-card input[type=file]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
await page.locator('img.logo-preview').waitFor();
const logoDims = await page.locator('img.logo-preview').evaluate((i) => [i.naturalWidth, i.naturalHeight]);
ok(Math.max(...logoDims) <= 256, 'logo shrunk on the phone to <= 256 px: ' + logoDims.join('x'));
await page.locator('.profile-card .btn-primary').click();
await page.getByText('Saved. New PDFs will use these details.').waitFor();
ok(true, 'profile saved');
await page.locator('.profile-card input[type=tel]').fill('12345');
await page.locator('.profile-card .btn-primary').click();
ok(await page.getByText('Enter a valid Sri Lankan phone number.').isVisible(), 'bad public phone refused');
await page.locator('.profile-card input[type=tel]').fill('077 111 2222');
await page.locator('.profile-card .btn-primary').click();
await page.getByText('Saved. New PDFs').waitFor();

console.log('\n== autosave ==');
await nav(0);
await page.getByRole('button', { name: /New quote/ }).click();
await page.locator('.pick-field').click();
await page.locator('.sheet input.field-input').first().fill('Nimal Silva');
await page.locator('.sheet input[type=tel]').fill('077 123 4567');
await page.locator('.sheet button[type=submit]').click();
await page.locator('.pick-field', { hasText: 'Nimal Silva' }).waitFor();
ok(await dexieCount('quotes') === 0, 'customer alone does not create a quote');
await page.getByRole('button', { name: /Add items/ }).click();
await page.locator('.item', { hasText: 'Split AC general service' }).locator('.item-main').click();
await page.locator('.sheet-done').click();
await page.getByText('✓ Saved automatically').waitFor({ timeout: 6000 });
ok(await dexieCount('quotes') === 1 && await dexieCount('quoteLines') === 1, 'autosaved with NO tap on Save draft');
const number = (await page.locator('.builder-top h1').innerText()).trim();
ok(/^\d{4}-[0-9A-Z]{3}-001$/.test(number), 'number allocated by autosave: ' + number);
await page.locator('.line').first().locator('.stepper button').nth(1).click();
await page.getByText('✓ Saved automatically').waitFor({ timeout: 6000 });
await page.locator('.line').first().locator('.stepper button').nth(1).click();
await page.waitForTimeout(300);
await page.locator('.line').first().locator('.stepper button').nth(1).click();
await page.getByText('✓ Saved automatically').waitFor({ timeout: 6000 });
ok(await dexieCount('quotes') === 1, 'edits update the same quote, never create a second');
ok(await page.getByTestId('total').innerText() === 'Rs. 14,000.00', 'total = 4 x 3,500', await page.getByTestId('total').innerText());

console.log('\n== phone dies (reload) ==');
await page.locator('.line').first().locator('.stepper button').nth(0).click();   // edit, then reload before the timer fires
await page.reload();
await page.locator('.builder-top').waitFor();
await page.waitForTimeout(500);
ok(await dexieCount('quotes') === 1, 'quote survived the reload');
await page.goto(W + '/');
await page.locator('.quote-row').first().click();
await page.locator('.line').first().waitFor();
const qtyAfter = await page.locator('.qty-input').first().inputValue();
ok(['3', '4'].includes(qtyAfter), 'quantity kept (3 or 4 depending on timing): ' + qtyAfter);
await page.locator('.line').first().locator('.qty-input').fill('4');

console.log('\n== share panel: synced vs not ==');
await page.getByText('✓ Saved automatically').waitFor({ timeout: 8000 });
await page.waitForFunction(() => !document.querySelector('[data-testid=not-synced]'), null, { timeout: 25000 });
ok(await page.getByTestId('pdf').isEnabled(), 'synced: PDF button enabled');
await ctx.setOffline(true);
await page.evaluate(() => window.dispatchEvent(new Event('offline')));
await page.locator('.line').first().locator('.qty-input').fill('5');
await page.getByText('✓ Saved automatically').waitFor({ timeout: 6000 });
await page.getByTestId('not-synced').waitFor();
ok(await page.getByTestId('not-synced').innerText().then((x) => x.includes('Not synced yet')), 'offline edit shows "Not synced yet"');
ok(await page.getByTestId('pdf').isDisabled(), 'PDF button disabled until synced');
ok(await page.getByTestId('print').isEnabled(), 'Print works offline');
await page.getByTestId('print').click();
ok(await page.evaluate(() => window.__printed) === 1, 'Print button calls the phone print');
const printVisible = await (async () => { await page.emulateMedia({ media: 'print' }); const r = await page.evaluate(() => ({
  sheet: getComputedStyle(document.querySelector('.print-sheet')).display,
  root: getComputedStyle(document.querySelector('#root')).display,
  text: document.querySelector('.print-sheet').innerText })); await page.emulateMedia({ media: 'screen' }); return r; })();
ok(printVisible.sheet === 'block' && printVisible.root === 'none', 'in print mode only the quote sheet shows');
ok(printVisible.text.includes(number) && printVisible.text.includes('Cool Care Lanka') && printVisible.text.includes('Nimal Silva') && printVisible.text.includes('17,500.00'), 'print sheet has number, business, customer and live total', printVisible.text.slice(0, 200));
await ctx.setOffline(false);
await page.evaluate(() => window.dispatchEvent(new Event('online')));
await page.waitForFunction(() => !document.querySelector('[data-testid=not-synced]'), null, { timeout: 25000 });
ok(true, 'back online: "Not synced yet" clears by itself');

console.log('\n== PDF download ==');
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.getByTestId('pdf').click()]);
const f = 'spike/out/downloaded.pdf'; await dl.saveAs(f);
const pdf = readFileSync(f);
ok(pdf.subarray(0, 5).toString() === '%PDF-' && dl.suggestedFilename() === `quote-${number}.pdf`, 'PDF downloaded: ' + dl.suggestedFilename() + ' ' + (pdf.length / 1024).toFixed(0) + ' KB');

console.log('\n== WhatsApp: language + Sent ==');
await page.getByRole('button', { name: 'සිංහල' }).click();
await page.getByTestId('send').click();
await page.waitForFunction(() => window.__opened.length === 1);
const wa = await page.evaluate(() => window.__opened[0]);
ok(wa.startsWith('https://wa.me/94771234567?text='), 'opens wa.me for the customer: ' + wa.slice(0, 40));
const msg = decodeURIComponent(wa.split('?text=')[1]);
ok(msg.includes('ආයුබෝවන් Nimal Silva') && msg.includes(number) && msg.includes('Cool Care Lanka') && msg.includes('Rs. 17,500.00'), 'message is Sinhala with customer, number, business, total', msg);
const link = msg.match(/https?:\/\/\S+/)[0];
ok(/\/q\/[0-9A-Z]{22}\?lang=si$/.test(link), 'message carries the public link in Sinhala: ' + link);
await page.getByText(/Sent on \d/).waitFor();
ok(true, 'quote is now marked Sent');
await page.locator('.autosave').waitFor();
ok(await page.locator('fieldset[disabled]').count() === 1, 'a sent quote is read-only');
await page.screenshot({ path: 'spike/out/share-si.png', fullPage: true });
await page.getByRole('button', { name: /← Back|← ආපසු/ }).first().click().catch(() => {});

console.log('\n== customer opens the link on another phone ==');
const cust = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, extraHTTPHeaders: { 'x-forwarded-for': `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.9` } });
const cp = await cust.newPage();
const r1 = await cp.goto(link.replace(/^https?:\/\/[^/]+/, W));
ok(r1.status() === 200, 'public page opens with no login');
ok(await cp.locator('html').getAttribute('lang') === 'si', 'opens in the language the technician chose');
ok((await cp.content()).includes('Cool Care Lanka'), 'shows the technician business');
await cp.screenshot({ path: 'spike/out/public-si.png', fullPage: true });
await cp.getByRole('link', { name: 'English' }).click();
await cp.getByRole('button', { name: 'Approve quote' }).waitFor();
ok(true, 'customer can switch to English');
await cp.locator('#nm').fill('Nimal');
await cp.getByRole('button', { name: 'Approve quote' }).click();
await cp.getByText('Quote approved').waitFor();
ok(true, 'customer taps Approve and sees confirmation');
await cp.screenshot({ path: 'spike/out/public-approved-en.png', fullPage: true });
await cp.reload();
ok(await cp.getByText('Quote approved').isVisible() && await cp.locator('#ap').count() === 0, 'reload shows approved, no buttons');
await cust.close();

console.log('\n== technician sees the answer ==');
await page.goto(W + '/');
await page.locator('.quote-row').first().waitFor();
await page.evaluate(async () => (await import('/src/sync/engine.ts')).trySync());
await page.waitForFunction(() => document.querySelector('.quote-row')?.innerText.includes('Approved'), null, { timeout: 25000 });
ok(true, 'list shows Approved after sync');
await page.locator('.quote-row').first().click();
await page.getByText(/Approved by Nimal on/).waitFor({ timeout: 10000 }).catch(async () => { await page.getByText(/අනුමත/).first().waitFor(); });
ok(true, 'quote shows who approved it');
for (const lang of ['ta']) {
  await page.evaluate((l) => localStorage.setItem('qg.lang', l), lang);
  await page.reload();
  await page.locator('.share').waitFor();
  await page.screenshot({ path: `spike/out/share-${lang}.png`, fullPage: true });
}
await page.evaluate(() => localStorage.setItem('qg.lang', 'en'));

console.log('\nconsole errors:', errors.length ? errors : 'none');
console.log(`${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
