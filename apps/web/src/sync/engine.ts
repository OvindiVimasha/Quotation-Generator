/**
 * THE SYNC ENGINE
 *
 * Push everything dirty, then pull everything new. Both directions are
 * idempotent, so an interrupted sync in a tunnel is harmless: the next run
 * picks up where it stopped.
 *
 * Deliberately simple, because the data model makes it safe to be:
 *  - one technician owns their own rows, so cross-user conflicts cannot happen
 *  - conflicts resolve last-write-wins on updatedAt
 *  - deletes are soft, so they sync like any other change
 */
import { db, SYNC_TABLES } from '../db/schema.js';
import { meta } from '../db/meta.js';
import { apiFetch, OfflineError, UnauthorizedError } from './api.js';
import { toWire, fromWire } from './wire.js';
import { reprefixQuoteNumber } from '@qg/shared';

export interface Rejection {
  table: string;
  id: string;
  reason: 'plan_limit' | 'number_conflict' | 'bad_row';
  message: string;
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  rejections: Rejection[];
  cursor: number;
  quota: { used: number; limit: number | null } | null;
}

interface PushResponse {
  ok: true;
  cursor: number;
  deviceCode: string;
  rejections: Rejection[];
}

interface PullResponse {
  cursor: number;
  changes: Record<string, Record<string, unknown>[]>;
  done: boolean;
  plan: string;
  quotaUsed: number;
  quotaLimit: number | null;
}

/** Guards against two syncs overlapping (e.g. a timer firing mid-sync). */
let running: Promise<SyncResult> | null = null;

export function syncNow(): Promise<SyncResult> {
  if (running) return running;
  running = doSync().finally(() => {
    running = null;
  });
  return running;
}

async function doSync(): Promise<SyncResult> {
  const token = await meta.getToken();
  if (!token) throw new UnauthorizedError();

  const rejections = await push();
  const { pulled, cursor, quota } = await pull();

  await meta.setLastSyncAt(Date.now());

  return {
    pushed: rejections.pushed,
    pulled,
    rejections: rejections.rejections,
    cursor,
    quota,
  };
}

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------

async function push(): Promise<{ pushed: number; rejections: Rejection[] }> {
  const changes: Record<string, Record<string, unknown>[]> = {};
  const sentIds: Record<string, string[]> = {};
  let total = 0;

  for (const t of SYNC_TABLES) {
    const dirty = await db.table(t.store).where('_dirty').equals(1).toArray();
    if (!dirty.length) continue;
    changes[t.wire] = dirty.map((r) => toWire(r as Record<string, unknown>));
    sentIds[t.store] = dirty.map((r) => (r as { id: string }).id);
    total += dirty.length;
  }

  const deviceCode = await meta.getDeviceCode();

  // Nothing to send, but still register the device so the server knows this
  // install exists and can reassign a clashing code early.
  const res = await apiFetch<PushResponse>('/sync/push', {
    method: 'POST',
    body: { deviceCode, changes },
  });

  // The server may hand back a different code if another device already
  // held ours. Adopt it, and renumber our unsynced quotes to match.
  if (res.deviceCode !== deviceCode) {
    await meta.setDeviceCode(res.deviceCode);
    await renumberLocalQuotes(res.deviceCode);
  }

  const rejectedByTable = new Map<string, Map<string, Rejection>>();
  for (const r of res.rejections) {
    const key = SYNC_TABLES.find((t) => t.wire === r.table)?.store;
    if (!key) continue;
    if (!rejectedByTable.has(key)) rejectedByTable.set(key, new Map());
    rejectedByTable.get(key)!.set(r.id, r);
  }

  // Clear the dirty flag only on rows the server actually took. A rejected
  // row stays dirty so it retries, and carries the reason for the UI.
  await db.transaction('rw', db.tables, async () => {
    for (const [store, ids] of Object.entries(sentIds)) {
      const rejected = rejectedByTable.get(store);
      for (const id of ids) {
        const bad = rejected?.get(id);
        if (bad) {
          await db.table(store).update(id, { _rejected: bad.reason });
        } else {
          await db.table(store).update(id, { _dirty: 0, _rejected: null });
        }
      }
    }
  });

  return { pushed: total - res.rejections.length, rejections: res.rejections };
}

/**
 * After the server reassigns our device code, quotes created offline carry
 * the old prefix. Rewrite the ones that have not reached the server yet;
 * anything already synced keeps the number the customer may have seen.
 */
async function renumberLocalQuotes(newCode: string): Promise<void> {
  const dirty = await db.quotes.where('_dirty').equals(1).toArray();
  await db.transaction('rw', db.quotes, async () => {
    for (const q of dirty) {
      const renumbered = reprefixQuoteNumber(q.number, newCode);
      if (renumbered !== q.number) {
        await db.quotes.update(q.id, { number: renumbered });
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Pull
// ---------------------------------------------------------------------------

async function pull(): Promise<{
  pulled: number;
  cursor: number;
  quota: { used: number; limit: number | null } | null;
}> {
  let cursor = await meta.getCursor();
  let pulled = 0;
  let quota: { used: number; limit: number | null } | null = null;

  // The server caps each page, so loop until it says there is no more.
  for (let page = 0; page < 100; page++) {
    const res = await apiFetch<PullResponse>(`/sync/pull?since=${cursor}`);
    quota = { used: res.quotaUsed, limit: res.quotaLimit };

    const batch = Object.entries(res.changes);
    if (batch.length) {
      await db.transaction('rw', db.tables, async () => {
        for (const [wire, rows] of batch) {
          const store = SYNC_TABLES.find((t) => t.wire === wire)?.store;
          if (!store) continue;

          for (const raw of rows) {
            const incoming = fromWire(raw) as { id: string; updatedAt: number };
            const local = (await db.table(store).get(incoming.id)) as
              | { updatedAt: number; _dirty: 0 | 1 }
              | undefined;

            // Never clobber a local edit that is newer and not yet pushed:
            // the technician's unsaved work outranks the server's copy.
            if (local?._dirty === 1 && local.updatedAt > incoming.updatedAt) continue;

            await db.table(store).put({ ...incoming, _dirty: 0, _rejected: null });
            pulled++;
          }
        }
      });
    }

    cursor = res.cursor;
    await meta.setCursor(cursor);
    if (res.done) break;
  }

  if (quota) await meta.setQuota(quota);
  return { pulled, cursor, quota };
}

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

type Listener = (state: SyncState) => void;

export interface SyncState {
  status: 'idle' | 'syncing' | 'offline' | 'error';
  pendingCount: number;
  lastSyncAt: number | null;
  lastError: string | null;
  rejections: Rejection[];
  quota: { used: number; limit: number | null } | null;
}

let state: SyncState = {
  status: 'idle',
  pendingCount: 0,
  lastSyncAt: null,
  lastError: null,
  rejections: [],
  quota: null,
};

const listeners = new Set<Listener>();

export function subscribeSync(fn: Listener): () => void {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}

function emit(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  for (const fn of listeners) fn(state);
}

/** Counts rows waiting to be pushed, for the "3 changes waiting" badge. */
export async function countPending(): Promise<number> {
  let n = 0;
  for (const t of SYNC_TABLES) {
    n += await db.table(t.store).where('_dirty').equals(1).count();
  }
  return n;
}

export async function refreshPending(): Promise<void> {
  emit({ pendingCount: await countPending() });
}

/** Runs a sync and keeps the observable state in step. Never throws. */
export async function trySync(): Promise<void> {
  if (!navigator.onLine) {
    emit({ status: 'offline', pendingCount: await countPending() });
    return;
  }
  emit({ status: 'syncing' });
  try {
    const res = await syncNow();
    emit({
      status: 'idle',
      lastSyncAt: Date.now(),
      lastError: null,
      rejections: res.rejections,
      quota: res.quota,
      pendingCount: await countPending(),
    });
  } catch (err) {
    if (err instanceof OfflineError) {
      emit({ status: 'offline', pendingCount: await countPending() });
    } else if (err instanceof UnauthorizedError) {
      emit({ status: 'error', lastError: 'unauthorized' });
      window.dispatchEvent(new CustomEvent('qg:unauthorized'));
    } else {
      emit({
        status: 'error',
        lastError: err instanceof Error ? err.message : 'sync failed',
        pendingCount: await countPending(),
      });
    }
  }
}

let timer: number | null = null;

/** Sync on start, when connectivity returns, and every few minutes. */
export function startAutoSync(intervalMs = 120_000): () => void {
  const onOnline = () => void trySync();
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', () => void refreshPending());

  void trySync();
  timer = window.setInterval(() => void trySync(), intervalMs);

  return () => {
    window.removeEventListener('online', onOnline);
    if (timer !== null) window.clearInterval(timer);
    timer = null;
  };
}
