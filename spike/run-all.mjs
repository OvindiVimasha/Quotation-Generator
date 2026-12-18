/**
 * Runs every automated check in turn and prints one line each.
 *
 *   1. Start the backend with the account limit lifted (see README > Tests):
 *        $env:REGISTER_RATE_MAX = '1000'; npm run dev:server
 *   2. Start the web app:   npm run dev
 *   3. Run this:            npm run test:e2e
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const suites = [
  ['dates (unit)', 'verify-dates.mjs'],
  ['server: PDF, public page, limits', 'verify-public.mjs'],
  ['price list', 'verify-prices.mjs'],
  ['seeded language', 'verify-seed-lang.mjs'],
  ['quote builder (M4)', 'verify-quotes.mjs'],
  ['sharing and approval (M5)', 'verify-share.mjs'],
  ['customers and jobs (M6)', 'verify-m6.mjs'],
  ['service due (M7)', 'verify-m7.mjs'],
];

let failed = 0;
for (const [name, file] of suites) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(here, file)], { encoding: 'utf8', timeout: 600_000 });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  const summary = out.match(/(\d+) passed, (\d+) failed/);
  const unit = file === 'verify-dates.mjs' ? `${(out.match(/^PASS/gm) ?? []).length} passed, ${(out.match(/^FAIL/gm) ?? []).length} failed` : null;
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(36)} ${summary?.[0] ?? unit ?? 'did not finish'}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  if (!ok) console.log(out.split('\n').filter((l) => /FAIL|Error|error/.test(l)).slice(0, 6).join('\n'));
}
console.log(failed ? `\n${failed} suite(s) failed` : '\nAll suites passed');
process.exit(failed ? 1 : 0);
