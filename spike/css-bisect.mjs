/** Which CSS feature pushes Chromium into Type3 fonts? */
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const cssUrl = pathToFileURL(path.resolve('assets/fonts/fonts.css')).href;
const browser = await chromium.launch();

async function probe(label, extraCss, body) {
  const page = await browser.newPage();
  await page.setContent(
    `<!doctype html><meta charset="utf-8"><style>@import url('${cssUrl}');
     body{font-family:Inter,'Noto Sans Sinhala','Noto Sans Tamil',sans-serif;font-size:11pt}
     ${extraCss}</style><body>${body}</body>`,
    { waitUntil: 'load' },
  );
  await page.evaluate(() => document.fonts.ready);
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  const raw = pdf.toString('latin1');
  const t3 = (raw.match(/\/Subtype\s*\/Type3/g) || []).length;
  console.log(
    (t3 ? 'TYPE3 ' : 'ok    ') + label.padEnd(34),
    String(Math.round(pdf.length / 1024) + 'KB').padEnd(7),
    'Type3=' + String(t3).padEnd(4),
    'FontFile2=' + (raw.match(/\/FontFile2/g) || []).length,
  );
  await page.close();
}

const txt = '<p>සිංහල ප්‍රමාණය</p><p>தமிழ் மொத்தம்</p><p>Rs 1,250.00</p>';

await probe('plain', '', txt);
await probe('tabular-nums', '.n{font-variant-numeric:tabular-nums}', txt + '<p class="n">1,250.00</p>');
await probe('font-weight:700', '', txt + '<p style="font-weight:700">Bold සිංහල</p>');
await probe('mm padding on body', 'body{padding:18mm 14mm}', txt);
await probe('colored background', 'body{background:#F4F8FC}', txt);
await probe('table + th bg', 'table{border-collapse:collapse}th{background:#F4F8FC;padding:3mm}', '<table><tr><th>සිංහල</th></tr></table>');
await probe('border-radius badge', '.b{background:#F5A524;border-radius:3mm;padding:2mm}', '<span class="b">සිංහල</span>');
await probe('opacity/alpha color', 'p{color:rgba(20,33,61,.85)}', txt);

await browser.close();
