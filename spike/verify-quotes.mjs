import { chromium } from 'playwright';
const W = 'http://localhost:5173';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && errors.push(m.text()));
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { c ? pass++ : fail++; console.log((c ? '  PASS ' : '  FAIL ') + m + (c ? '' : '  ' + x)); };
const total = async () => (await page.getByTestId('total').innerText()).trim();
const nav = (i) => page.locator(`a.nav-link[href="${['/', '/customers', '/prices', '/settings'][i]}"]`).click(); // 0 quotes, 1 customers, 2 prices, 3 settings

const phone = '070' + String(Math.floor(1000000 + Math.random() * 8999999));
const PIN = '482913';

console.log('== setup: account + price list (online) ==');
await page.goto(W + '/');
await page.locator('.login-tab').nth(1).click();
await page.locator('input[name=phone]').fill(phone);
await page.locator('input[autocomplete=name]').fill('Perera');
await page.locator('.trade-btn').nth(2).click();
await page.locator('input.pin-input').fill(PIN);
await page.locator('button[type=submit]').click();
await page.locator('.nav-link').nth(1).waitFor();
await nav(2);
await page.locator('.empty-actions .btn-primary').first().click();
await page.waitForSelector('.item');
await nav(0);
await page.getByText('No quotes yet').waitFor();
ok(true, 'empty quote list shown');
await page.waitForTimeout(1500);

console.log('\n== AIRCRAFT MODE: go offline ==');
await ctx.setOffline(true);
await page.evaluate(() => window.dispatchEvent(new Event('offline')));

await page.getByRole('button', { name: /New quote/ }).click();
await page.waitForURL('**/quotes/new');
ok(await total() === 'Rs. 0.00', 'total starts at Rs. 0.00');

console.log('\n== customer: add new in two taps ==');
await page.locator('.pick-field').click();
await page.locator('.sheet input.field-input').first().fill('Nimal Silva');
await page.locator('.sheet input[type=tel]').fill('077 123 4567');
await page.locator('.sheet button[type=submit]').click();
await page.locator('.pick-field', { hasText: 'Nimal Silva' }).waitFor();
ok((await page.locator('.pick-field').innerText()).includes('0771234567'), 'customer selected, phone shown in local form');

console.log('\n== items + quantities ==');
await page.getByRole('button', { name: /Add items/ }).click();
await page.locator('.item', { hasText: 'Split AC general service' }).locator('.item-main').click();
await page.locator('.item', { hasText: 'Split AC general service' }).locator('.item-main').click();
await page.locator('.item', { hasText: 'Gas refill' }).locator('.item-main').click();
ok((await page.locator('.item', { hasText: 'Split AC general service' }).locator('.qty-badge').innerText()) === '×2', 'tapping twice gives x2');
await page.locator('.sheet-done').click();
ok(await page.locator('.line').count() === 2, 'two lines on the quote');
ok(await total() === 'Rs. 15,500.00', '2 x 3,500 + 8,500 = 15,500.00', await total());

const line1 = page.locator('.line').nth(0);
await line1.locator('.stepper button').nth(1).click();
ok(await total() === 'Rs. 19,000.00', 'plus -> qty 3 -> 19,000.00', await total());
await line1.locator('.stepper button').nth(0).click();
await line1.locator('.stepper button').nth(0).click();
await line1.locator('.stepper button').nth(0).click();
ok(await line1.locator('.qty-input').inputValue() === '1', 'minus stops at 1, never removes the line');
await line1.locator('.stepper button').nth(1).click();
const line2 = page.locator('.line').nth(1);
await line2.locator('.qty-input').fill('1.5');
ok(await total() === 'Rs. 19,750.00', 'typed 1.5 -> 7,000 + 12,750 = 19,750.00', await total());
await line2.locator('.qty-input').fill('abc');
ok(await total() === 'Rs. 19,750.00', 'junk quantity ignored');
await line2.locator('.qty-input').blur();
ok(await line2.locator('.qty-input').inputValue() === '1.5', 'junk snaps back to last good value');

console.log('\n== discount ==');
const disc = page.locator('input[placeholder="0 %"]');
await disc.fill('10');
ok(await total() === 'Rs. 17,775.00', '10% off 19,750 = 17,775.00', await total());
await page.locator('.seg-btn', { hasText: 'Rs.' }).click();
await page.locator('input[placeholder="0.00"]').fill('500');
ok(await total() === 'Rs. 19,250.00', 'flat Rs.500 off = 19,250.00', await total());
await page.locator('input[placeholder="0.00"]').fill('99999');
ok(await total() === 'Rs. 0.00', 'discount can never exceed the subtotal');
await page.locator('input[placeholder="0.00"]').fill('abc');
ok(await page.getByText('Enter a valid discount.').first().isVisible(), 'bad discount flagged');
await page.locator('input[placeholder="0.00"]').fill('500');

console.log('\n== note and valid-until ==');
await page.locator('textarea').fill('Includes parts. Pay on completion.');
const expect14 = (() => { const d = new Date(Date.now() + 14 * 86400000); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; })();
ok(await page.locator('input[type=date]').inputValue() === expect14, 'valid-until defaults to 14 days out: ' + expect14);

console.log('\n== validation: no items ==');
await page.screenshot({ path: 'spike/out/builder-en.png', fullPage: false });

console.log('\n== save draft while offline ==');
await page.getByRole('button', { name: 'Save draft' }).click();
await page.getByText(/Draft saved as/).waitFor();
const saved1 = (await page.locator('.notice').innerText()).match(/\d{4}-[0-9A-Z]{3}-\d{3}/)?.[0];
ok(/^\d{4}-[0-9A-HJKMNP-TV-Z]{3}-001$/.test(saved1 ?? ''), 'number follows YYMM-DEV-001: ' + saved1);
ok(await page.locator('.quote-row').count() === 1, 'listed');
ok((await page.locator('.quote-row').innerText()).includes('Draft'), 'status Draft');
ok((await page.locator('.quote-row').innerText()).includes('Waiting to sync'), 'flagged waiting to sync (offline)');
ok((await page.locator('.quote-row').innerText()).includes('19,250.00'), 'total on the row');
ok((await page.locator('.usage').innerText()).includes('1 of 5'), 'usage 1 of 5');

console.log('\n== 2nd quote offline, same customer, 2 taps ==');
await page.getByRole('button', { name: /New quote/ }).click();
await page.locator('.pick-field').click();
await page.locator('.sheet .item-main', { hasText: 'Nimal Silva' }).click();
await page.getByRole('button', { name: /Add items/ }).click();
await page.locator('.item', { hasText: 'Call-out and inspection' }).first().locator('.item-main').click();
await page.locator('.sheet-done').click();
await page.getByRole('button', { name: 'Save draft' }).click();
await page.getByText(/Draft saved as/).waitFor();
const saved2 = (await page.locator('.notice').innerText()).match(/\d{4}-[0-9A-Z]{3}-\d{3}/)?.[0];
ok(saved2 && saved2.endsWith('-002') && saved2.slice(0, 8) === saved1.slice(0, 8), 'second number is -002 on the same device code: ' + saved2);

console.log('\n== back online: it syncs ==');
await ctx.setOffline(false);
await page.evaluate(() => window.dispatchEvent(new Event('online')));
await page.waitForFunction(() => !document.body.innerText.includes('Waiting to sync'), null, { timeout: 20000 });
ok(true, '"Waiting to sync" clears on its own once online');

const login = await (await fetch('http://127.0.0.1:8080/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone, pin: PIN }) })).json();
const pull = await (await fetch('http://127.0.0.1:8080/api/sync/pull?since=0', { headers: { authorization: 'Bearer ' + login.token } })).json();
const sq = (pull.changes.quote || []).sort((a, b) => a.number.localeCompare(b.number));
ok(sq.length === 2, 'server holds both quotes', String(sq.length));
ok(sq[0]?.number === saved1 && sq[0]?.total_cents === 1925000, 'server copy of #1: number + total_cents 1,925,000', JSON.stringify(sq[0]));
const sl = (pull.changes.quote_line || []).filter((l) => l.quote_id === sq[0]?.id);
ok(sl.length === 2 && sl.some((l) => l.qty_milli === 1500 && l.unit_price_cents === 850000), 'server lines carry snapshot price and qty 1.5');
ok((pull.changes.customer || []).length === 1 && pull.changes.customer[0].phone === '+94771234567', 'customer synced with canonical phone');
ok(pull.quotaUsed === 2, 'server counts 2 of 5');

console.log('\n== snapshot: editing the price list does not change an old quote ==');
await nav(2);
await page.locator('.item-main', { hasText: 'Split AC general service' }).click();
await page.locator('.sheet input[inputmode=decimal]').fill('9999');
await page.locator('.sheet button[type=submit]').click();
await page.waitForSelector('text=9,999.00');
await nav(0);
await page.locator('.quote-row', { hasText: saved1 }).click();
await page.locator('.line').first().waitFor();
const l1 = await page.locator('.line').first().innerText();
ok(l1.includes('3,500.00') && !l1.includes('9,999'), 'old quote still shows 3,500.00 per unit');
ok(await total() === 'Rs. 19,250.00', 'old quote total unchanged');

console.log('\n== edit a saved draft keeps its number ==');
await page.locator('.line').first().locator('.stepper button').nth(1).click();
await page.getByRole('button', { name: 'Save draft' }).click();
await page.getByText(/Draft saved as/).waitFor();
ok((await page.locator('.notice').innerText()).includes(saved1), 'same number after edit');
ok(await page.locator('.quote-row').count() === 2, 'still 2 quotes, not 3');

console.log('\n== free plan limit: 5 a month ==');
for (let i = 3; i <= 5; i++) {
  await page.getByRole('button', { name: /New quote/ }).click();
  await page.getByRole('button', { name: /Add items/ }).click();
  await page.locator('.item .item-main').first().click();
  await page.locator('.sheet-done').click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText(/Draft saved as/).waitFor();
}
ok(await page.locator('.quote-row').count() === 5, 'five quotes made');
ok((await page.locator('.usage').innerText()).includes('5 of 5'), 'usage 5 of 5');
await page.getByRole('button', { name: /New quote/ }).click();
await page.getByText('Free quote limit reached').waitFor();
ok((await page.locator('.limit-card').innerText()).includes('5 quotes a month'), 'clear limit message, not a silent failure');
await page.screenshot({ path: 'spike/out/limit-en.png' });
await page.getByRole('button', { name: 'Back to quotes' }).click();
await page.locator('.quote-row').first().click();
await page.locator('.builder').waitFor();
ok(true, 'existing quotes can still be opened at the limit');
await page.getByRole('button', { name: /Back/ }).click();

console.log('\n== server refuses a 6th (e.g. made on another device) ==');
await page.evaluate(async () => {
  const { db } = await import('/src/db/schema.ts');
  const { trySync } = await import('/src/sync/engine.ts');
  const t = (await db.meta.get('auth.technician')).value;
  const now = Date.now();
  await db.quotes.put({ id: crypto.randomUUID(), technicianId: t.id, customerId: null, number: '9999-ZZZ-001', status: 'draft',
    discountKind: 'flat', discountValue: 0, subtotalCents: 100, discountCents: 0, totalCents: 100, note: null, lang: 'en',
    validUntil: now + 86400000, publicToken: crypto.randomUUID().replace(/-/g, ''), createdAt: now, sentAt: null, approvedAt: null,
    approvedName: null, declinedAt: null, updatedAt: now, deletedAt: null, _dirty: 1, _rejected: null });
  await trySync();
});
await page.getByText('Not synced: limit').waitFor({ timeout: 15000 });
ok(true, 'rejected quote is flagged in the list, not silently dropped');
await page.locator('.quote-row', { hasText: '9999-ZZZ-001' }).click();
await page.getByText(/not synced because the free plan limit/).waitFor({ timeout: 5000 });
ok(true, 'builder explains why');
await page.getByRole('button', { name: 'Delete this quote' }).click();
await page.getByRole('button', { name: 'Tap again to delete' }).click();
await page.locator('.quote-row').first().waitFor();
ok(await page.locator('.quote-row').count() === 5, 'deleting it leaves the real 5');

console.log('\n== Sinhala and Tamil ==');
for (const lang of ['si', 'ta']) {
  await page.evaluate((l) => localStorage.setItem('qg.lang', l), lang);
  await page.goto(W + '/');
  await page.locator('.quote-row').first().waitFor();
  await page.screenshot({ path: `spike/out/quotes-${lang}.png` });
  await page.locator('.quote-row').first().click();
  await page.locator('.line').first().waitFor();
  await page.screenshot({ path: `spike/out/builder-${lang}.png` });
}
await page.evaluate(() => localStorage.setItem('qg.lang', 'en'));

console.log('\nconsole errors:', errors.length ? errors : 'none');
console.log(`${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
