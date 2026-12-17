/**
 * Server-side checks for milestone 5: PDF, public page, approve/decline,
 * expiry and rate limits. Needs `npm run dev:server` running on :8080.
 */
import { execFileSync } from 'node:child_process';
const API = 'http://127.0.0.1:8080';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { c ? pass++ : fail++; console.log((c ? '  PASS ' : '  FAIL ') + m + (c ? '' : '  ' + x)); };
const j = async (path, opts = {}) => { const r = await fetch(API + path, opts); let b = null; try { b = await r.clone().json(); } catch {} return { r, b }; };

const phone = '071' + String(Math.floor(1000000 + Math.random() * 8999999)), pin = '482913';
const reg = await j('/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ phone, pin, name: 'Kasun Perera', trade: 'ac', lang: 'si' }) });
const token = reg.b.token; const auth = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
ok(!!token, 'registered');

const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
let p = await j('/api/profile', { method: 'PUT', headers: auth, body: JSON.stringify({ name: 'Kasun Perera', businessName: 'Kasun Cool Care', publicPhone: '077 111 2222', logoDataUrl: logo }) });
ok(p.r.status === 200, 'profile saved with logo');
p = await j('/api/profile', { method: 'PUT', headers: auth, body: JSON.stringify({ name: 'K', logoDataUrl: 'data:text/html;base64,PHNjcmlwdD4=' }) });
ok(p.r.status === 400, 'non-image logo refused');
p = await j('/api/profile', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' });
ok(p.r.status === 401, 'profile needs login');

const tokenChars = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const mkTok = () => Array.from({ length: 22 }, () => tokenChars[Math.floor(Math.random() * 32)]).join('');
const now = Date.now();
const mkQuote = (n, validUntil, tok, extra = {}) => ({ id: crypto.randomUUID(), customer_id: CID, number: n, status: 'sent', discount_kind: 'pct', discount_value: 1000,
  subtotal_cents: 1950000, discount_cents: 195000, total_cents: 1755000, note: 'ප්‍රමාණය සහ <b>note</b> குளிரூட்டி', lang: 'si', valid_until: validUntil,
  public_token: tok, created_at: now, sent_at: now, approved_at: null, approved_name: null, declined_at: null, updated_at: now, deleted_at: null, ...extra });
const CID = crypto.randomUUID();
const live = mkQuote('2612-AAA-001', now + 5 * 86400000, mkTok());
const expired = mkQuote('2612-AAA-002', now - 1000, mkTok());
const second = mkQuote('2612-AAA-003', now + 5 * 86400000, mkTok());
const line = (q, name, price, qty, i) => ({ id: crypto.randomUUID(), quote_id: q.id, price_item_id: null, name, unit: 'job', unit_price_cents: price, qty_milli: qty, line_total_cents: price * qty / 1000, sort_index: i, updated_at: now, deleted_at: null });
const push = await j('/api/sync/push', { method: 'POST', headers: auth, body: JSON.stringify({ deviceCode: 'AAA', changes: {
  customer: [{ id: CID, name: 'නිමල් සිල්වා', phone: '+94771234567', address: null, notes: null, created_at: now, updated_at: now, deleted_at: null }],
  quote: [live, expired, second],
  quote_line: [line(live, 'වායු සමීකරණ සේවාව', 350000, 2000, 0), line(live, 'குளிரூட்டி வாயு நிரப்புதல்', 850000, 1500, 1), line(expired, 'x', 100, 1000, 0), line(second, 'y', 100, 1000, 0)],
} }) });
ok(push.r.status === 200, 'quotes pushed', JSON.stringify(push.b));

// A second account pushing a row with an id that belongs to the first must be refused.
const intr = await j('/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '075' + String(Math.floor(1000000 + Math.random() * 8999999)), pin: '591846', name: 'Intruder', trade: 'ac', lang: 'en' }) });
const hijack = await j('/api/sync/push', { method: 'POST', headers: { authorization: 'Bearer ' + intr.b.token, 'content-type': 'application/json' }, body: JSON.stringify({ deviceCode: 'BBB', changes: { customer: [{ id: CID, name: 'HIJACKED', phone: null, address: null, notes: null, created_at: now, updated_at: now + 99999, deleted_at: null }] } }) });
ok(JSON.stringify(hijack.b).includes('another account'), "another account's id is refused", JSON.stringify(hijack.b));

console.log('\n== public page ==');
let g = await fetch(`${API}/q/${live.public_token}`);
let html = await g.text();
ok(g.status === 200 && html.includes('2612-AAA-001'), 'page loads by token');
ok(html.includes('නිමල් සිල්වා') && html.includes('Kasun Cool Care') && html.includes('077 111 2222') === false && html.includes('0771112222'), 'customer, business and public phone shown');
ok(html.includes('data:image/png;base64'), 'logo shown');
ok(!html.includes('<b>note</b>') && html.includes('&lt;b&gt;note&lt;/b&gt;'), 'note is HTML-escaped');
ok(html.includes('Rs. 17,550.00'), 'total in Rs.');
ok(/content-security-policy/i.test([...g.headers.keys()].join()), 'CSP header set');
ok(g.headers.get('cache-control') === 'no-store', 'not cached');
g = await fetch(`${API}/q/${live.public_token}?lang=ta`); html = await g.text();
ok(html.includes('மேற்கோளை ஒப்புக்கொள்'), 'Tamil page via ?lang=ta');
g = await fetch(`${API}/q/${live.public_token}?lang=en`); html = await g.text();
ok(html.includes('Approve quote'), 'English page via ?lang=en');

g = await fetch(`${API}/q/${expired.public_token}`); html = await g.text();
ok(g.status === 410 && html.includes('මෙම මිල ගණන කල් ඉකුත්') && html.includes('Kasun Cool Care'), 'expired link: 410, says so, names the technician', String(g.status));
let r = await fetch(`${API}/q/${expired.public_token}/respond`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'approve' }) });
ok(r.status === 410, 'cannot approve an expired quote');
g = await fetch(`${API}/q/${expired.public_token}/pdf`);
ok(g.status === 410, 'expired quote PDF refused too');
g = await fetch(`${API}/q/${mkTok()}`);
ok(g.status === 404, 'unknown token: 404');
g = await fetch(`${API}/q/not-a-token`);
ok(g.status === 404, 'malformed token: 404');

console.log('\n== PDF ==');
const t0 = Date.now();
g = await fetch(`${API}/q/${live.public_token}/pdf`);
const buf = Buffer.from(await g.arrayBuffer());
ok(g.status === 200 && buf.subarray(0, 5).toString() === '%PDF-', 'customer PDF served', String(g.status));
console.log(`      first render ${Date.now() - t0} ms, ${(buf.length / 1024).toFixed(0)} KB`);
ok(buf.length < 150 * 1024, 'PDF stays small (< 150 KB)', String(buf.length));
ok(!buf.includes(Buffer.from('/Subtype /Type3')) && !buf.includes(Buffer.from('/Subtype/Type3')), 'no Type3 fonts');
const t1 = Date.now();
for (const l of ['en', 'ta']) { const x = await fetch(`${API}/q/${live.public_token}/pdf?lang=${l}`); ok(x.status === 200, `PDF in ${l}`); }
console.log(`      two more renders ${Date.now() - t1} ms`);
import('node:fs').then((fs) => fs.writeFileSync('spike/out/server-quote.pdf', buf));
g = await fetch(`${API}/api/quotes/${live.id}/pdf`, { headers: auth });
ok(g.status === 200 && g.headers.get('content-type') === 'application/pdf', 'technician PDF with login');
g = await fetch(`${API}/api/quotes/${live.id}/pdf`);
ok(g.status === 401, 'technician PDF needs login');
const other = await j('/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '072' + String(Math.floor(1000000 + Math.random() * 8999999)), pin: '591846', name: 'Other', trade: 'ac', lang: 'en' }) });
g = await fetch(`${API}/api/quotes/${live.id}/pdf`, { headers: { authorization: 'Bearer ' + other.b.token } });
ok(g.status === 404, "another technician cannot get my quote's PDF");

console.log('\n== approve / decline ==');
const post = (tok, body) => fetch(`${API}/q/${tok}/respond`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
r = await post(live.public_token, { action: 'approve', name: '  නිමල්  ' });
ok(r.status === 200, 'approve ok');
r = await post(live.public_token, { action: 'approve' });
ok(r.status === 200, 'double tap is harmless');
r = await post(live.public_token, { action: 'decline' });
ok(r.status === 409, 'cannot flip an answer');
let pull = await j('/api/sync/pull?since=0', { headers: auth });
const q1 = pull.b.changes.quote.find((q) => q.id === live.id);
ok(q1.status === 'approved' && q1.approved_name === 'නිමල්' && q1.approved_at > 0, 'technician pulls status approved with the name');
// the technician's stale copy ("sent") must not undo the approval
await j('/api/sync/push', { method: 'POST', headers: auth, body: JSON.stringify({ deviceCode: 'AAA', changes: { quote: [{ ...live, updated_at: Date.now() + 5000, status: 'sent' }] } }) });
pull = await j('/api/sync/pull?since=0', { headers: auth });
ok(pull.b.changes.quote.find((q) => q.id === live.id).status === 'approved', "technician's stale push cannot undo the approval");
g = await fetch(`${API}/q/${live.public_token}`); html = await g.text();
ok(html.includes('අනුමතයි') && !html.includes('id="ap"'), 'page now shows approved, no buttons');
r = await post(second.public_token, { action: 'maybe' });
ok(r.status === 400, 'bad action refused');
r = await post(second.public_token, { action: 'decline' });
ok(r.status === 200, 'decline ok');

console.log('\n== rate limits ==');
const tok = mkTok(); let codes = [];
for (let i = 0; i < 35; i++) codes.push((await fetch(`${API}/q/${tok}`)).status);
ok(codes.slice(0, 30).every((c) => c === 404) && codes.slice(30).every((c) => c === 429), 'per-token: 30 views, then 429', codes.join(','));
const g429 = await fetch(`${API}/q/${tok}`);
ok(g429.status === 429 && Number(g429.headers.get('retry-after')) > 0, '429 carries Retry-After');
let n429 = 0; const codes2 = [];
for (let i = 0; i < 12; i++) { const rr = await post(mkTok(), { action: 'approve' }); codes2.push(rr.status); }
ok(codes2.filter((c) => c === 429).length >= 1, 'approve/decline has a tighter per-IP cap (10/hour)', codes2.join(','));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
