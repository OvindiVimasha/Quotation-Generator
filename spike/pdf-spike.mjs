/**
 * PDF SPIKE - answers two questions before milestone 2:
 *
 *   1. Do Sinhala AND Tamil render correctly in a Playwright PDF?
 *      (complex-script shaping: conjuncts, vowel signs, ligatures)
 *   2. Does generating one fit inside a ~1 GB VPS?
 *
 * Run:  node spike/pdf-spike.mjs
 */
import { chromium } from 'playwright';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, 'out');
const MB = 1024 * 1024;

/**
 * Flags chosen for a small VPS. --disable-dev-shm-usage matters most:
 * containers give /dev/shm only 64 MB and Chromium crashes without it.
 */
const LAUNCH_ARGS = [
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--disable-extensions',
  '--disable-background-networking',
  '--disable-sync',
  '--no-first-run',
  '--renderer-process-limit=1',
  '--js-flags=--max-old-space-size=256',
];

/** Every descendant pid of `root`, so we measure the whole browser tree. */
async function processTree(root) {
  const ps = `
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize
    $want = New-Object System.Collections.Generic.HashSet[int]
    [void]$want.Add(${root})
    for ($i = 0; $i -lt 6; $i++) {
      foreach ($p in $all) {
        if ($want.Contains([int]$p.ParentProcessId)) { [void]$want.Add([int]$p.ProcessId) }
      }
    }
    $sum = 0; $n = 0
    foreach ($p in $all) {
      if ($want.Contains([int]$p.ProcessId)) { $sum += [double]$p.WorkingSetSize; $n++ }
    }
    Write-Output "$sum $n"
  `;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, maxBuffer: 1 << 20 },
    );
    const [bytes, count] = stdout.trim().split(/\s+/).map(Number);
    return { bytes: bytes || 0, count: count || 0 };
  } catch {
    return { bytes: 0, count: 0 };
  }
}

async function main() {
  await mkdir(outDir, { recursive: true });

  // launchServer (not launch) because only BrowserServer exposes the real
  // browser pid, which is what we need to measure the process tree.
  const t0 = Date.now();
  const server = await chromium.launchServer({ args: LAUNCH_ARGS });
  const browser = await chromium.connect(server.wsEndpoint());
  const launchMs = Date.now() - t0;
  const pid = server.process()?.pid;
  console.log(`launched chromium pid=${pid} in ${launchMs} ms`);

  // Sample memory across the whole render, keeping the peak.
  let peak = { bytes: 0, count: 0 };
  let sampling = true;
  const sampler = (async () => {
    while (sampling && pid) {
      const s = await processTree(pid);
      if (s.bytes > peak.bytes) peak = s;
      await new Promise((r) => setTimeout(r, 150));
    }
  })();

  const page = await browser.newPage();
  const htmlUrl = pathToFileURL(path.join(here, 'quote-sample.html')).href;

  const tRender = Date.now();
  await page.goto(htmlUrl, { waitUntil: 'load' });
  // Fonts must be fully parsed before layout, or Chromium measures with a
  // fallback face and the PDF ships the wrong metrics.
  await page.evaluate(() => document.fonts.ready);
  const renderMs = Date.now() - tRender;

  // A PNG as well, so the shaping can be checked by eye.
  await page.screenshot({ path: path.join(outDir, 'quote-sample.png'), fullPage: true });

  const tPdf = Date.now();
  const pdf = await page.pdf({
    path: path.join(outDir, 'quote-sample.pdf'),
    format: 'A4',
    printBackground: true,
    margin: { top: '0', bottom: '0', left: '0', right: '0' },
  });
  const pdfMs = Date.now() - tPdf;

  // Second PDF from a warm browser: that is the real per-quote cost, because
  // the server keeps one browser alive and reuses it.
  const tWarm = Date.now();
  const page2 = await browser.newPage();
  await page2.goto(htmlUrl, { waitUntil: 'load' });
  await page2.evaluate(() => document.fonts.ready);
  await page2.pdf({ format: 'A4', printBackground: true });
  const warmMs = Date.now() - tWarm;
  await page2.close();

  sampling = false;
  await sampler;
  await browser.close();
  await server.close();

  // Which fonts actually got embedded? Subset names appear in the raw PDF.
  // Chromium writes /FontName in the descriptor (with a subset prefix like
  // "BAAAAA+"). /FontFile2 means a real embedded TrueType program; Type3
  // means it gave up and drew each glyph as a vector procedure instead.
  const raw = await readFile(path.join(outDir, 'quote-sample.pdf'), 'latin1');
  const fontNames = [...new Set(
    [...raw.matchAll(/\/FontName\s*\/([A-Za-z0-9+#\-_]+)/g)].map((m) => m[1]),
  )];
  const embeddedTrueType = (raw.match(/\/FontFile2/g) || []).length;
  const type3Fonts = (raw.match(/\/Subtype\s*\/Type3/g) || []).length;
  const cidFonts = (raw.match(/\/Subtype\s*\/Type0/g) || []).length;
  const pdfStat = await stat(path.join(outDir, 'quote-sample.pdf'));

  const report = {
    chromiumLaunchMs: launchMs,
    firstPageRenderMs: renderMs,
    firstPdfMs: pdfMs,
    warmPdfMsEndToEnd: warmMs,
    peakTreeMemoryMB: +(peak.bytes / MB).toFixed(1),
    peakProcessCount: peak.count,
    pdfBytes: pdfStat.size,
    pdfSizeKB: +(pdfStat.size / 1024).toFixed(1),
    embeddedFonts: fontNames,
    hasSinhalaFont: fontNames.some((f) => /Sinhala/i.test(f)),
    hasTamilFont: fontNames.some((f) => /Tamil/i.test(f)),
    embeddedTrueTypePrograms: embeddedTrueType,
    type3Fonts,
    cidFonts,
  };

  await writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.log('\n=== SPIKE REPORT ===');
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('SPIKE FAILED:', err);
  process.exit(1);
});
