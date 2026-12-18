import { chromium } from 'playwright';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  PASS ' : '  FAIL ') + m); };

const phone = '070' + String(Math.floor(1000000 + Math.random() * 8999999));
await page.goto('http://localhost:5173/');
await page.getByRole('tab', { name: /create account/i }).click();
await page.locator('input[name=phone]').fill(phone);
await page.locator('input[autocomplete=name]').fill('Perera');
await page.getByRole('button', { name: 'Both' }).click();
await page.locator('input.pin-input').fill('482913');
await page.locator('button[type=submit]').click();
await page.locator('a.nav-link[href="/prices"]').click();
await page.waitForURL('**/prices');

console.log('\n== empty state ==');
await page.getByText('Set up your price list').waitFor();
ok(true, 'empty state shows');
await page.screenshot({ path: 'spike/out/prices-empty.png' });
await page.getByRole('button', { name: /Start with AC items/ }).click();
await page.waitForSelector('.item');
const n1 = await page.locator('.item').count();
ok(n1 === 8, 'AC services seeded and listed (8 services), got ' + n1);

console.log('\n== parts tab ==');
await page.getByRole('button', { name: 'Parts', exact: true }).click();
ok((await page.locator('.item').count()) === 4, 'AC parts = 4');
await page.getByRole('button', { name: 'Services', exact: true }).click();

console.log('\n== hide by tapping the eye ==');
const first = page.locator('.item').first();
await first.locator('.item-eye').click();
await page.waitForSelector('.item.is-hidden');
ok((await page.locator('.item.is-hidden').count()) === 1, 'one item hidden');
await first.locator('.item-eye').click();
await page.waitForFunction(() => !document.querySelector('.item.is-hidden'));
ok(true, 'tap again shows it');

console.log('\n== edit ==');
await page.locator('.item-main').first().click();
await page.locator('.sheet input.field-input').first().fill('Edited name');
await page.locator('.sheet input[inputmode=decimal]').fill('4,250.50');
await page.locator('.sheet button[type=submit]').click();
await page.waitForSelector('text=Edited name');
ok(await page.locator('.item', { hasText: 'Edited name' }).locator('.item-price').innerText() === '4,250.50', 'edited price shows 4,250.50');

console.log('\n== validation ==');
await page.locator('.fab').click();
await page.locator('.sheet button[type=submit]').click();
ok(await page.getByText('Please enter a name.').isVisible(), 'empty name rejected');
await page.locator('.sheet input.field-input').first().fill('My new job');
await page.locator('.sheet input[inputmode=decimal]').fill('abc');
await page.locator('.sheet button[type=submit]').click();
ok(await page.getByText(/Enter a price/).isVisible(), 'bad price rejected');
await page.locator('.sheet input[inputmode=decimal]').fill('999');
await page.locator('.sheet button[type=submit]').click();
await page.waitForSelector('text=My new job');
ok(true, 'new item added');

console.log('\n== delete needs two taps ==');
await page.locator('.item-main', { hasText: 'My new job' }).click();
await page.getByRole('button', { name: 'Delete' }).click();
ok(await page.getByRole('button', { name: 'Tap again to delete' }).isVisible(), 'asks to confirm');
await page.getByRole('button', { name: 'Tap again to delete' }).click();
await page.waitForFunction(() => !document.body.innerText.includes('My new job'));
ok(true, 'deleted');

console.log('\n== idempotent templates ==');
const before = await page.locator('.item').count();
await page.getByRole('button', { name: 'Add missing ready-made items' }).click();
await page.getByText(/Plumbing|items added|item added/).first().waitFor();
await page.getByRole('button', { name: 'Services', exact: true }).click();
ok((await page.locator('.item').count()) >= before, 'adds missing (both-trade technician gets plumbing too)');
await page.getByRole('button', { name: 'Add missing ready-made items' }).click();
await page.getByText('You already have all the ready-made items.').waitFor();
ok(true, 'second tap adds nothing');

console.log('\n== syncs to the server ==');
await page.locator('a.nav-link[href="/settings"]').click();
await page.getByRole('button', { name: 'Sync now' }).click();
await page.waitForFunction(() => /All changes saved/.test(document.body.innerText), null, { timeout: 15000 });
ok(true, 'sync completes with nothing pending');

console.log('\n== Sinhala and Tamil ==');
for (const lang of ['si', 'ta']) {
  await page.evaluate((l) => localStorage.setItem('qg.lang', l), lang);
  await page.goto('http://localhost:5173/prices');
  await page.waitForSelector('.item');
  await page.screenshot({ path: `spike/out/prices-${lang}.png` });
}
await page.evaluate(() => localStorage.setItem('qg.lang', 'en'));
await page.goto('http://localhost:5173/prices');
await page.waitForSelector('.item');
await page.screenshot({ path: 'spike/out/prices-en.png' });
await page.locator('.item-main').first().click();
await page.screenshot({ path: 'spike/out/prices-sheet.png' });

console.log('\nconsole errors:', errors.length ? errors : 'none');
console.log(`${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
