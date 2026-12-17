/**
 * Daily SQLite backup.
 *
 *   node scripts/backup.mjs
 *   node scripts/backup.mjs --db ./data/app.db --out ./backups --keep 14
 *
 * Why VACUUM INTO rather than copying the file:
 * SQLite in WAL mode keeps recent writes in app.db-wal, so copying app.db
 * alone can produce a torn, out-of-date backup. `VACUUM INTO` asks SQLite
 * itself for a consistent, compacted snapshot while the server keeps
 * serving - no downtime, no locking the app out.
 *
 * The snapshot is then gzipped (quotes compress well) and old ones are
 * pruned: the last `--keep` days, plus one per week for 8 weeks, so a
 * problem noticed late can still be recovered from.
 *
 * On the VPS, run it from cron - see README "Backups".
 */
import Database from 'better-sqlite3';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, stat, unlink, rm } from 'node:fs/promises';
import { createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Minimal flag parsing - no dependency needed for five options. */
function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const dbPath = path.resolve(root, arg('db', process.env.DB_PATH ?? 'data/app.db'));
const outDir = path.resolve(root, arg('out', process.env.BACKUP_DIR ?? 'backups'));
const keepDays = Number(arg('keep', process.env.BACKUP_KEEP_DAYS ?? '14'));
const keepWeeks = Number(arg('keep-weeks', '8'));

const DAY_MS = 86_400_000;

/** 2026-12-17T0930 - sorts correctly and is readable in `ls`. */
function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` +
    `T${p(d.getHours())}${p(d.getMinutes())}`
  );
}

async function main() {
  // Fail loudly if the database is not there: a silent "backed up nothing"
  // is worse than an error in the cron mail.
  try {
    await stat(dbPath);
  } catch {
    console.error(`backup: no database at ${dbPath}`);
    console.error('(expected until milestone 2 creates it)');
    process.exit(1);
  }

  await mkdir(outDir, { recursive: true });

  const name = `app-${stamp()}.db`;
  const snapshot = path.join(outDir, name);
  const gz = snapshot + '.gz';

  // --- snapshot -----------------------------------------------------------
  const started = Date.now();
  const db = new Database(dbPath, { readonly: true });
  try {
    // Integrity check first: never overwrite good backups with a corrupt one.
    const check = db.pragma('quick_check', { simple: true });
    if (check !== 'ok') throw new Error(`integrity check failed: ${check}`);

    // VACUUM INTO refuses to overwrite, so the unique timestamp matters.
    db.prepare('VACUUM INTO ?').run(snapshot);
  } finally {
    db.close();
  }

  // --- compress -----------------------------------------------------------
  await pipeline(createReadStream(snapshot), createGzip({ level: 9 }), createWriteStream(gz));
  await unlink(snapshot); // keep only the compressed copy

  const { size } = await stat(gz);
  console.log(
    `backup: ${path.basename(gz)}  ${(size / 1024).toFixed(0)} KB  ` +
      `(${Date.now() - started} ms)`,
  );

  // --- prune --------------------------------------------------------------
  const now = Date.now();
  const files = (await readdir(outDir))
    .filter((f) => /^app-.*\.db\.gz$/.test(f))
    .sort()
    .reverse(); // newest first

  const keptWeeks = new Set();
  let removed = 0;

  for (const f of files) {
    const full = path.join(outDir, f);
    const age = now - (await stat(full)).mtimeMs;

    if (age <= keepDays * DAY_MS) continue; // inside the daily window

    // Outside it, keep the newest backup of each of the last `keepWeeks` weeks.
    const week = Math.floor(age / (7 * DAY_MS));
    if (week < keepWeeks && !keptWeeks.has(week)) {
      keptWeeks.add(week);
      continue;
    }

    await rm(full, { force: true });
    removed++;
  }

  if (removed) console.log(`backup: pruned ${removed} old backup(s)`);
  console.log(`backup: ${files.length - removed} backup(s) in ${path.relative(root, outDir)}`);
}

main().catch((e) => {
  console.error('backup FAILED:', e.message);
  process.exit(1);
});
