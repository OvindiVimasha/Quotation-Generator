/**
 * One HTML renderer for the customer-facing quote. The PDF and the public
 * approval page share it, so what the customer reads and what they download
 * can never drift apart.
 *
 * Everything that came from a user is escaped. Colours and fonts are CSS
 * variables, matching the app's design tokens.
 */
import {
  DOC_STRINGS, fillDoc, formatDateDMY, formatQtyMilli, formatRupees, formatRs, formatPhoneLocal,
  type Lang,
} from '@qg/shared';
import type { QuoteBundle } from '../lib/quote-data.js';

export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** The status of a quote as the customer should see it. */
export type DocState = 'open' | 'approved' | 'declined';

/** Where the @font-face files are fetched from (differs for PDF and web). */
export function fontFaceCss(base: string, ext: 'ttf' | 'woff2'): string {
  const fmt = ext === 'ttf' ? 'truetype' : 'woff2';
  const face = (family: string, file: string, weight: number) =>
    `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:swap;` +
    `src:url('${base}/${file}-${weight === 400 ? 'regular' : 'bold'}.${ext}') format('${fmt}');}`;
  return [
    face('Inter', 'inter', 400), face('Inter', 'inter', 700),
    face('Noto Sans Sinhala', 'noto-sans-sinhala', 400), face('Noto Sans Sinhala', 'noto-sans-sinhala', 700),
    face('Noto Sans Tamil', 'noto-sans-tamil', 400), face('Noto Sans Tamil', 'noto-sans-tamil', 700),
  ].join('\n');
}

/** Design tokens + layout. Colours follow the app palette. */
const BASE_CSS = `
:root{--bg:#F4F8FC;--main:#1C5FD0;--text:#14213D;--accent:#F5A524;--muted:#5a6a88;--line:#dde5f0;--ok:#1b7f4d;--bad:#b42323;}
*{box-sizing:border-box}
html,body{margin:0}
body{color:var(--text);font-size:15px;line-height:1.45;font-synthesis:none;font-family:'Inter','Noto Sans Sinhala','Noto Sans Tamil',sans-serif}
/* Every stack lists ALL three scripts: a customer's name or an item name can
   be in a different script from the quote language, and a server has no
   system font to fall back on (it would print empty boxes). */
body.si{font-family:'Noto Sans Sinhala','Noto Sans Tamil','Inter',sans-serif}
body.ta{font-family:'Noto Sans Tamil','Noto Sans Sinhala','Inter',sans-serif}
.doc{max-width:720px;margin:0 auto;padding:16px}
.head{display:flex;gap:14px;align-items:center;border-bottom:3px solid var(--main);padding-bottom:12px;margin-bottom:14px}
.logo{width:64px;height:64px;object-fit:contain;flex-shrink:0}
.biz{font-size:20px;font-weight:700;color:var(--main);margin:0}
.sub{color:var(--muted);font-size:13px}
.title{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:0 0 10px}
.title h1{margin:0;font-size:22px;color:var(--main)}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px 16px;margin-bottom:14px}
.meta dt{font-size:12px;color:var(--muted);margin:0}
.meta dd{margin:0;font-weight:700}
table{width:100%;border-collapse:collapse}
th{background:var(--bg);text-align:left;padding:8px;font-size:12px;color:var(--muted)}
td{padding:8px;border-bottom:1px solid var(--line);vertical-align:top}
.r{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.unit{color:var(--muted);font-size:12px}
.sum{margin:10px 0 0 auto;width:100%;max-width:300px}
.sum div{display:flex;justify-content:space-between;padding:4px 8px}
.sum .tot{border-top:2px solid var(--main);font-size:18px;font-weight:700;margin-top:4px;padding-top:8px;color:var(--main)}
.note{background:var(--bg);border-radius:8px;padding:10px 12px;margin-top:14px;white-space:pre-wrap}
.note b{display:block;font-size:12px;color:var(--muted);margin-bottom:2px}
.valid{margin-top:12px;font-weight:700}
.foot{margin-top:18px;color:var(--muted);font-size:12px}
tr{break-inside:avoid}
`;

/** Extra styles for the interactive page only. */
const WEB_CSS = `
body{background:var(--bg)}
.card{background:#fff;border-radius:14px;box-shadow:0 1px 3px rgba(20,33,61,.12);padding:16px;margin-bottom:14px}
.bar{display:flex;gap:8px;justify-content:flex-end;margin-bottom:10px;align-items:center;flex-wrap:wrap}
.bar a{padding:8px 12px;border-radius:999px;border:2px solid var(--line);color:var(--text);text-decoration:none;font-size:14px}
.bar a.on{border-color:var(--main);background:#e8f0fc;font-weight:700}
.actions{display:grid;gap:10px;margin-top:14px}
.btn{min-height:56px;border-radius:12px;border:0;font:inherit;font-size:17px;font-weight:700;cursor:pointer;width:100%}
.btn.ok{background:var(--main);color:#fff}
.btn.no{background:#fff;color:var(--text);border:2px solid var(--line)}
.btn:disabled{opacity:.6}
input.nm{width:100%;min-height:52px;border:2px solid var(--line);border-radius:12px;padding:0 12px;font:inherit;font-size:16px}
.result{border-radius:12px;padding:14px;font-weight:700}
.result.ok{background:#e6f5ec;color:var(--ok)}
.result.no{background:#fbeaea;color:var(--bad)}
.err{color:var(--bad);margin-top:8px;font-weight:700}
.msg{text-align:center;padding:40px 16px}
.msg h1{color:var(--main)}
.dl{display:block;text-align:center;margin-top:12px;color:var(--main);font-weight:700}
`;

function moneyRow(label: string, value: string, cls = ''): string {
  return `<div class="${cls}"><span>${esc(label)}</span><span>${esc(value)}</span></div>`;
}

/** The quote itself: header, customer, lines, totals, note, validity. */
export function quoteBody(b: QuoteBundle, lang: Lang): string {
  const s = DOC_STRINGS[lang];
  const t = b.technician;
  const q = b.quote;
  const name = t.businessName || t.name;

  const lines = b.lines
    .map(
      (l) => `<tr>
  <td>${esc(l.name)}<div class="unit">${esc(formatRupees(l.unitPriceCents))} / ${esc(l.unit)}</div></td>
  <td class="r">${esc(formatQtyMilli(l.qtyMilli))}</td>
  <td class="r">${esc(formatRupees(l.lineTotalCents))}</td>
</tr>`,
    )
    .join('');

  const discountLabel =
    q.discountKind === 'pct' ? `${s.discount} (${q.discountValue / 100}%)` : s.discount;

  return `
<div class="head">
  ${t.logoDataUrl ? `<img class="logo" alt="" src="${esc(t.logoDataUrl)}">` : ''}
  <div>
    <p class="biz">${esc(name)}</p>
    <div class="sub">${t.businessName ? esc(t.name) + ' · ' : ''}${esc(s.call)} ${esc(t.phone)}</div>
  </div>
</div>
<div class="title"><h1>${esc(s.quote)}</h1><span class="sub">${esc(s.number)} ${esc(q.number)}</span></div>
<dl class="meta">
  <div><dt>${esc(s.customer)}</dt><dd>${esc(b.customer?.name ?? '—')}</dd></div>
  <div><dt>${esc(s.date)}</dt><dd>${esc(formatDateDMY(q.createdAt))}</dd></div>
</dl>
<table>
  <thead><tr><th>${esc(s.item)}</th><th class="r">${esc(s.qty)}</th><th class="r">${esc(s.amount)} (Rs.)</th></tr></thead>
  <tbody>${lines}</tbody>
</table>
<div class="sum">
  ${q.discountCents > 0 ? moneyRow(s.subtotal, formatRupees(q.subtotalCents)) : ''}
  ${q.discountCents > 0 ? moneyRow(discountLabel, '− ' + formatRupees(q.discountCents)) : ''}
  ${moneyRow(s.total, formatRs(q.totalCents), 'tot')}
</div>
${q.note ? `<div class="note"><b>${esc(s.note)}</b>${esc(q.note)}</div>` : ''}
<div class="valid">${esc(s.validUntil)}: ${esc(formatDateDMY(q.validUntil))}</div>`;
}

/** A complete HTML document for the PDF. */
export function pdfHtml(b: QuoteBundle, lang: Lang, fontBase: string): string {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<style>${fontFaceCss(fontBase, 'ttf')}${BASE_CSS}@page{size:A4;margin:14mm}body{font-size:12px}.doc{padding:0;max-width:none}.logo{width:56px;height:56px}</style>
</head><body class="${lang}"><div class="doc">${quoteBody(b, lang)}</div></body></html>`;
}

export interface WebOptions {
  lang: Lang;
  token: string;
  state: DocState;
  fontBase: string;
  /** The job is completed: the answer can no longer be changed. */
  locked?: boolean;
}

/** The public approval page. */
export function webHtml(b: QuoteBundle, o: WebOptions): string {
  const s = DOC_STRINGS[o.lang];
  const q = b.quote;
  const langs: [Lang, string][] = [['en', 'English'], ['si', 'සිංහල'], ['ta', 'தமிழ்']];
  const picker = langs
    .map(([l, label]) => `<a class="${l === o.lang ? 'on' : ''}" href="/q/${o.token}?lang=${l}">${label}</a>`)
    .join('');

  let panel: string;
  // After an answer the customer can still switch to the other one until the
  // valid-until date (unless the work is done).
  const changeBlock = (other: 'approve' | 'decline') => o.locked
    ? `<p class="sub">${esc(s.lockedHint)}</p>`
    : `<p class="sub">${esc(fillDoc(s.changeHint, { date: formatDateDMY(q.validUntil) }))}</p>
<div class="actions" id="actions">
  ${other === 'approve' ? `<input class="nm" id="nm" maxlength="60" autocomplete="name" placeholder="${esc(s.yourName)}">` : '<input type="hidden" id="nm">'}
  <button class="btn ${other === 'approve' ? 'ok' : 'no'}" id="${other === 'approve' ? 'ap' : 'dc'}">${esc(other === 'approve' ? s.approveInstead : s.declineInstead)}</button>
</div>
<div class="err" id="err" role="alert"></div>`;

  if (o.state === 'approved') {
    panel = `<div class="result ok" id="result">${esc(s.approvedTitle)}${q.approvedAt ? ' — ' + esc(fillDoc(s.approvedOn, { date: formatDateDMY(q.approvedAt) })) : ''}</div>${changeBlock('decline')}`;
  } else if (o.state === 'declined') {
    panel = `<div class="result no" id="result">${esc(s.declinedTitle)}${q.declinedAt ? ' — ' + esc(fillDoc(s.declinedOn, { date: formatDateDMY(q.declinedAt) })) : ''}</div>${changeBlock('approve')}`;
  } else {
    panel = `<p class="sub">${esc(s.reviewPrompt)}</p>
<div class="actions" id="actions">
  <input class="nm" id="nm" maxlength="60" autocomplete="name" placeholder="${esc(s.yourName)}">
  <button class="btn ok" id="ap">${esc(s.approve)}</button>
  <button class="btn no" id="dc">${esc(s.decline)}</button>
</div>
<div class="err" id="err" role="alert"></div>`;
  }

  // Small, dependency-free script. Strings are embedded as JSON.
  const script = (o.state === 'open' || !o.locked) ? `<script>
(function(){
  var S=${JSON.stringify({ tooMany: s.tooMany, failed: s.failed, confirm: s.confirmDecline, wait: s.pleaseWait })};
  var T=${JSON.stringify(o.token)},L=${JSON.stringify(o.lang)};
  function send(action){
    var err=document.getElementById('err');err.textContent='';
    var btns=document.querySelectorAll('.btn');btns.forEach(function(b){b.disabled=true});
    fetch('/q/'+T+'/respond',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({action:action,name:document.getElementById('nm').value,lang:L})})
    .then(function(r){
      if(r.status===429){throw new Error(S.tooMany)}
      if(!r.ok&&r.status!==409){throw new Error(S.failed)}
      location.reload();
    }).catch(function(e){err.textContent=e.message||S.failed;btns.forEach(function(b){b.disabled=false})});
  }
  var ap=document.getElementById('ap'),dc=document.getElementById('dc');
  if(ap)ap.onclick=function(){send('approve')};
  if(dc)dc.onclick=function(){if(confirm(S.confirm))send('decline')};
})();
</script>` : '';

  return `<!doctype html><html lang="${o.lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(s.quote)} ${esc(q.number)}</title>
<style>${fontFaceCss(o.fontBase, 'woff2')}${BASE_CSS}${WEB_CSS}</style>
</head><body class="${o.lang}"><div class="doc">
<div class="bar"><span class="sub">${esc(s.language)}</span>${picker}</div>
<div class="card">${quoteBody(b, o.lang)}</div>
<div class="card">${panel}<a class="dl" href="/q/${o.token}/pdf?lang=${o.lang}">${esc(s.downloadPdf)}</a></div>
</div>${script}</body></html>`;
}

/** A plain message page (expired, not found, too many requests). */
export function messageHtml(lang: Lang, title: string, body: string, fontBase: string): string {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(title)}</title>
<style>${fontFaceCss(fontBase, 'woff2')}${BASE_CSS}${WEB_CSS}</style></head>
<body class="${lang}"><div class="doc"><div class="card msg"><h1>${esc(title)}</h1><p>${esc(body)}</p></div></div></body></html>`;
}

export { formatPhoneLocal };
