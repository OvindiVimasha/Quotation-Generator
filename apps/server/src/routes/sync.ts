import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  FREE_PLAN_QUOTES_PER_MONTH, yearMonthKey, parseQuoteNumber,
  reprefixQuoteNumber, deviceCode as newDeviceCode,
} from '@qg/shared';
import { getDb, nextSeq, type DB } from '../db/index.js';
import { requireAuth } from './auth.js';

/* ===========================================================================
 * SYNC PROTOCOL
 *
 *   push: client sends every locally-changed row
 *   pull: client asks for everything with server_seq > its cursor
 *
 * Conflict rule is last-write-wins on `updated_at`. For this app that is the
 * right call rather than a cop-out: one technician edits their own data, on
 * one phone at a time. Real concurrent edits are rare, and a merge UI would
 * cost more than it saves.
 *
 * Deletes are soft (`deleted_at`), so they propagate like any other change.
 * ======================================================================== */

/** Columns each table accepts from a client, in insert order. */
const TABLES = {
  price_item: ['id', 'name', 'category', 'trade', 'unit', 'price_cents', 'active',
    'template_key', 'sort_index', 'updated_at', 'deleted_at'],
  customer: ['id', 'name', 'phone', 'address', 'notes', 'created_at',
    'updated_at', 'deleted_at'],
  quote: ['id', 'customer_id', 'customer_name', 'customer_phone', 'revised_from_id', 'reopened_at', 'number', 'status', 'discount_kind', 'discount_value',
    'subtotal_cents', 'discount_cents', 'total_cents', 'note', 'lang', 'valid_until',
    'public_token', 'created_at', 'sent_at', 'approved_at', 'approved_name',
    'declined_at', 'updated_at', 'deleted_at'],
  quote_line: ['id', 'quote_id', 'price_item_id', 'name', 'unit', 'unit_price_cents',
    'qty_milli', 'line_total_cents', 'sort_index', 'updated_at', 'deleted_at'],
  job: ['id', 'quote_id', 'customer_id', 'completed_at', 'notes',
    'updated_at', 'deleted_at'],
  service_due: ['id', 'customer_id', 'job_id', 'due_date', 'kind', 'status',
    'last_reminded_at', 'updated_at', 'deleted_at'],
} as const;

type TableName = keyof typeof TABLES;
const TABLE_NAMES = Object.keys(TABLES) as TableName[];

const rowSchema = z.record(z.unknown());
const pushSchema = z.object({
  deviceCode: z.string().min(1).max(8),
  changes: z.record(z.array(rowSchema)).default({}),
});

/** Why the server refused one row. The client surfaces these to the user. */
export type RejectReason = 'plan_limit' | 'number_conflict' | 'bad_row';

export interface Rejection {
  table: TableName;
  id: string;
  reason: RejectReason;
  message: string;
}

/**
 * Registers a device code, guaranteeing uniqueness per technician.
 * If the code is already held by a DIFFERENT device, a free one is issued
 * and returned; the client adopts it and re-prefixes its unsynced quote
 * numbers. This is what makes the offline numbering scheme collision-proof.
 */
function registerDevice(db: DB, technicianId: string, requested: string): string {
  const now = Date.now();
  const deviceId = `${technicianId}:${requested}`;

  const holder = db
    .prepare('SELECT id FROM device WHERE technician_id = ? AND code = ?')
    .get(technicianId, requested) as { id: string } | undefined;

  if (holder) {
    db.prepare('UPDATE device SET last_seen_at = ? WHERE id = ?').run(now, holder.id);
    return requested;
  }

  // Free - take it.
  try {
    db.prepare(
      'INSERT INTO device (id, technician_id, code, created_at, last_seen_at) VALUES (?,?,?,?,?)',
    ).run(deviceId, technicianId, requested, now, now);
    return requested;
  } catch {
    // Lost a race; fall through to allocation.
  }

  // Allocate an unused code. 32^3 = 32,768 so this terminates immediately
  // in practice, but the bound keeps it honest.
  for (let i = 0; i < 50; i++) {
    const candidate = newDeviceCode();
    const taken = db
      .prepare('SELECT 1 FROM device WHERE technician_id = ? AND code = ?')
      .get(technicianId, candidate);
    if (taken) continue;
    db.prepare(
      'INSERT INTO device (id, technician_id, code, created_at, last_seen_at) VALUES (?,?,?,?,?)',
    ).run(`${technicianId}:${candidate}`, technicianId, candidate, now, now);
    return candidate;
  }
  throw new Error('could not allocate a device code');
}

/**
 * Counts quotes a technician created in a given month, for the free-plan
 * limit. Counted server-side and at sync time, because offline clients
 * cannot be trusted to have seen each other's quotes.
 *
 * Soft-deleted quotes do not count - deleting a draft should give the
 * month's allowance back.
 */
function quotesInMonth(db: DB, technicianId: string, ym: string, excludeId?: string): number {
  const rows = db
    .prepare(
      `SELECT id, created_at FROM quote
       WHERE technician_id = ? AND deleted_at IS NULL`,
    )
    .all(technicianId) as { id: string; created_at: number }[];

  return rows.filter(
    (r) => r.id !== excludeId && yearMonthKey(new Date(r.created_at)) === ym,
  ).length;
}

export async function syncRoutes(app: FastifyInstance) {
  /**
   * Push local changes. Returns the rows the server refused, plus the
   * device code the client should use from now on.
   */
  app.post('/api/sync/push', async (req, reply) => {
    const auth = await requireAuth(req);
    if (!auth) return reply.code(401).send({ error: 'unauthorized' });

    const parsed = pushSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' });

    const db = getDb();
    const rejections: Rejection[] = [];
    let assignedCode = parsed.data.deviceCode;

    // One transaction for the whole push: a half-applied sync would leave
    // the phone believing things the server does not hold.
    const apply = db.transaction(() => {
      assignedCode = registerDevice(db, auth.id, parsed.data.deviceCode);

      for (const table of TABLE_NAMES) {
        const rows = parsed.data.changes[table] ?? [];
        const cols = TABLES[table] as readonly string[];

        for (const raw of rows) {
          const id = raw['id'];
          if (typeof id !== 'string' || !id) {
            rejections.push({ table, id: String(id), reason: 'bad_row', message: 'missing id' });
            continue;
          }

          const incomingUpdatedAt = Number(raw['updated_at'] ?? 0);

          // --- last-write-wins -------------------------------------------
          const current = db
            .prepare(`SELECT updated_at FROM ${table} WHERE id = ? AND technician_id = ?`)
            .get(id, auth.id) as { updated_at: number } | undefined;

          if (current && current.updated_at >= incomingUpdatedAt) {
            continue; // server copy is newer or identical - keep it
          }

          // --- protect the customer's answer ------------------------------
          // A technician's older, unsynced copy must never undo what the
          // customer did on the public page. The one exception is an
          // EXPLICIT reopen of a declined quote: it carries reopened_at,
          // newer than the decline. A stale "sent" copy has no such stamp.
          if (table === 'quote' && current) {
            const st = db
              .prepare('SELECT status, declined_at FROM quote WHERE id = ?')
              .get(id) as { status: string; declined_at: number | null } | undefined;
            if (st && (st.status === 'approved' || st.status === 'declined')) {
              const reopen =
                st.status === 'declined' &&
                raw['status'] === 'sent' &&
                Number(raw['reopened_at'] ?? 0) > Number(st.declined_at ?? 0);
              if (!reopen) {
                // Re-stamp the row so the phone's pull (right after this push)
                // returns the true status and replaces its stale copy.
                db.prepare('UPDATE quote SET server_seq = ? WHERE id = ?').run(nextSeq(db, auth.id), id);
                continue;
              }
            }
          }

          // --- free-plan limit, quotes only -------------------------------
          if (table === 'quote' && auth.plan === 'free' && !raw['deleted_at'] && !current) {
            const ym = yearMonthKey(new Date(Number(raw['created_at'] ?? Date.now())));
            if (quotesInMonth(db, auth.id, ym, id) >= FREE_PLAN_QUOTES_PER_MONTH) {
              rejections.push({
                table, id, reason: 'plan_limit',
                message: `Free plan allows ${FREE_PLAN_QUOTES_PER_MONTH} quotes per month.`,
              });
              continue;
            }
          }

          // --- quote number collision -------------------------------------
          // UNIQUE(technician_id, number) is the hard guarantee. If a number
          // is somehow taken by a different quote, re-prefix with this
          // device's (possibly reassigned) code rather than losing the quote.
          if (table === 'quote') {
            const wanted = String(raw['number'] ?? '');
            const clash = db
              .prepare('SELECT id FROM quote WHERE technician_id = ? AND number = ? AND id <> ?')
              .get(auth.id, wanted, id) as { id: string } | undefined;
            if (clash) {
              const parsedNum = parseQuoteNumber(wanted);
              raw['number'] = parsedNum
                ? reprefixQuoteNumber(wanted, assignedCode)
                : `${wanted}-${assignedCode}`;
            }
          }

          const seq = nextSeq(db, auth.id);
          const values = cols.map((c) => {
            const v = raw[c];
            if (v === undefined) return null;
            if (typeof v === 'boolean') return v ? 1 : 0;
            return v as string | number | null;
          });

          const placeholders = cols.map(() => '?').join(', ');
          const updates = cols
            .filter((c) => c !== 'id')
            .map((c) => `${c} = excluded.${c}`)
            .join(', ');

          try {
            // The WHERE makes an id that belongs to ANOTHER technician match
            // nothing, so one account can never overwrite another's row.
            const res = db.prepare(
              `INSERT INTO ${table} (${cols.join(', ')}, technician_id, server_seq)
               VALUES (${placeholders}, ?, ?)
               ON CONFLICT (id) DO UPDATE SET ${updates}, server_seq = excluded.server_seq
               WHERE ${table}.technician_id = excluded.technician_id`,
            ).run(...values, auth.id, seq);
            if (res.changes === 0) {
              rejections.push({ table, id, reason: 'bad_row', message: 'id belongs to another account' });
            }
          } catch (err) {
            rejections.push({
              table, id, reason: 'bad_row',
              message: err instanceof Error ? err.message : 'insert failed',
            });
          }
        }
      }
    });

    try {
      apply();
    } catch (err) {
      req.log.error({ err }, 'sync push failed');
      return reply.code(500).send({ error: 'sync_failed' });
    }

    const cursor = (db
      .prepare('SELECT last_seq FROM sync_seq WHERE technician_id = ?')
      .get(auth.id) as { last_seq: number } | undefined)?.last_seq ?? 0;

    return reply.send({ ok: true, cursor, deviceCode: assignedCode, rejections });
  });

  /** Pull everything newer than the client's cursor. */
  app.get('/api/sync/pull', async (req, reply) => {
    const auth = await requireAuth(req);
    if (!auth) return reply.code(401).send({ error: 'unauthorized' });

    const since = Number((req.query as Record<string, unknown>)['since'] ?? 0) || 0;
    // Bounded so one pull cannot blow up memory on a 1 GB box; the client
    // loops until `done` is true.
    const limit = 500;

    const db = getDb();
    const changes: Record<string, unknown[]> = {};
    let maxSeq = since;
    let total = 0;

    for (const table of TABLE_NAMES) {
      const rows = db
        .prepare(
          `SELECT * FROM ${table}
           WHERE technician_id = ? AND server_seq > ?
           ORDER BY server_seq LIMIT ?`,
        )
        .all(auth.id, since, limit) as Record<string, unknown>[];

      if (rows.length) {
        changes[table] = rows;
        total += rows.length;
        for (const r of rows) maxSeq = Math.max(maxSeq, Number(r['server_seq']));
      }
    }

    const plan = db
      .prepare('SELECT plan FROM technician WHERE id = ?')
      .get(auth.id) as { plan: string };

    // How much of this month's free allowance is used, so the phone can warn
    // before the technician writes a sixth quote rather than after.
    const used = quotesInMonth(db, auth.id, yearMonthKey());

    return reply.send({
      cursor: maxSeq,
      changes,
      done: total < limit,
      plan: plan.plan,
      quotaUsed: used,
      quotaLimit: plan.plan === 'free' ? FREE_PLAN_QUOTES_PER_MONTH : null,
    });
  });
}
