/** Why is Chromium emitting Type3? Test each variable in isolation. */
import { chromium } from 'playwright';

const html = (fam) => `<!doctype html><meta charset="utf-8">
<style>@import url('file:///D:/Quote%20Generator/assets/fonts/fonts.css');
body{font-family:${fam};font-size:14pt}</style>
<body><p>Hello 1234 ABC</p><p>සිංහල ප්‍රමාණය</p><p>தமிழ் மொத்தம்</p></body>`;

async function probe(label, launchOpts, fam) {
  let browser;
  try {
    browser = await chromium.launch(launchOpts);
    const page = await browser.newPage();
    await page.setContent(html(fam), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    const raw = pdf.toString('latin1');
    console.log(
      label.padEnd(42),
      'size=' + String(Math.round(pdf.length / 1024) + 'KB').padEnd(8),
      'Type3=' + String((raw.match(/\/Subtype\s*\/Type3/g) || []).length).padEnd(4),
      'FontFile2=' + ((raw.match(/\/FontFile2/g) || []).length),
    );
  } catch (e) {
    console.log(label.padEnd(42), 'ERROR:', e.message.split('\n')[0].slice(0, 70));
  } finally {
    await browser?.close();
  }
}

await probe('headless-shell  + vendored woff2', {}, "'Noto Sans Sinhala','Noto Sans Tamil',Inter");
await probe('headless-shell  + system Arial  ', {}, 'Arial, sans-serif');
await probe('full chromium   + vendored woff2', { channel: 'chromium' }, "'Noto Sans Sinhala','Noto Sans Tamil',Inter");
await probe('full chromium   + system Arial  ', { channel: 'chromium' }, 'Arial, sans-serif');
