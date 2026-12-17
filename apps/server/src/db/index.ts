import Database from 'better-sqlite3';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../lib/env.js';
import { fromRoot } from '../lib/paths.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export type DB = Database.Database;

let db: DB | null = null;

export function getDb(): DB {
  if (db) return db;

  // Relative to the repo root, so the server and scripts/backup.mjs
  // always open the same file.
  const file = fromRoot(env.dbPath);
  mkdirSync(path.dirname(file), { recursive: true });

  db = new Database(file);

  // WAL lets readers run while a write is in flight - important because the
  // PDF renderer and a sync push can overlap.
  db.pragma('journal_mode = WAL');
  // NORMAL is the right trade-off with WAL: durable across app crashes,
  // only at risk in an OS-level power loss, and far fewer fsyncs on a
  // cheap VPS disk.
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  // Wait rather than throw if another connection holds the write lock.
  db.pragma('busy_timeout = 5000');

  const schema = readFileSync(path.join(here, 'schema.sql'), 'utf8');
  db.exec(schema);

  return db;
}

export function closeDb(): void {
  db?.close();
  db = null;
}

/**
 * Allocates the next sequence number for a technician. Every synced row the
 * server accepts gets one, and clients pull everything above their cursor.
 * Called inside the caller's transaction.
 */
export function nextSeq(database: DB, technicianId: string): number {
  database
    .prepare(
      `INSERT INTO sync_seq (technician_id, last_seq) VALUES (?, 1)
       ON CONFLICT (technician_id) DO UPDATE SET last_seq = last_seq + 1`,
    )
    .run(technicianId);
  const row = database
    .prepare('SELECT last_seq FROM sync_seq WHERE technician_id = ?')
    .get(technicianId) as { last_seq: number };
  return row.last_seq;
}
