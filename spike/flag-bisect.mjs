/** Which launch flag makes Chromium fall back to Type3 fonts? */
import { chromium } from 'playwright';

const ALL = [
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--disable-extensions',
  '--disable-background-networking',
  '--disable-sync',
  '--no-first-run',
  '--renderer-process-limit=1',
  '--js-flags=--max-old-space-size=256',
];

const html = `<!doctype html><meta charset="utf-8">
<style>@import url('file:///D:/Quote%20Generator/assets/fonts/fonts.css');
body{font-family:'Noto Sans Sinhala','Noto Sans Tamil',Inter;font-size:14pt}</style>
<body><p>Hello 1234</p><p>සිංහල ප්‍රමාණය</p><p>தமிழ் மொத்தம்</p></body>`;

async function probe(label, args) {
  let browser;
  try {
    browser = await chromium.launch({ args });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    const raw = pdf.toString('latin1');
    const t3 = (raw.match(/\/Subtype\s*\/Type3/g) || []).length;
    const ff = (raw.match(/\/FontFile2/g) || []).length;
    console.log(
      (t3 ? 'TYPE3  ' : 'ok     ') + label.padEnd(40),
      String(Math.round(pdf.length / 1024) + 'KB').padEnd(7),
      'Type3=' + String(t3).padEnd(4), 'FontFile2=' + ff,
    );
  } catch (e) {
    console.log('ERR    ' + label.padEnd(40), e.message.split('\n')[0].slice(0, 60));
  } finally { await browser?.close(); }
}

await probe('(no args)', []);
await probe('ALL flags', ALL);
for (const f of ALL) await probe('only ' + f, [f]);
