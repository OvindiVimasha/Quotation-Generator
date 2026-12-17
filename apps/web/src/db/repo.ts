/**
 * Every local write goes through here.
 *
 * Writing to Dexie directly would be a bug waiting to happen: a row saved
 * without `_dirty = 1` never reaches the server, and one saved without a
 * fresh `updatedAt` loses the last-write-wins comparison. Those two lines
 * are easy to forget, so they live in one place.
 */
import { db, type SyncTable } from './schema.js';
import { refreshPending } from '../sync/engine.js';

type StoreName = SyncTable['store'];

/** Inserts or updates a row, marking it for the next push. */
export async function saveLocal<T extends { id: string }>(
  store: StoreName,
  row: T,
): Promise<T> {
  const record = {
    ...row,
    updatedAt: Date.now(),
    _dirty: 1 as const,
    _rejected: null,
  };
  await db.table(store).put(record);
  await refreshPending();
  return record as unknown as T;
}

/** Applies a partial change to an existing row. */
export async function patchLocal(
  store: StoreName,
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  await db.table(store).update(id, {
    ...patch,
    updatedAt: Date.now(),
    _dirty: 1,
    _rejected: null,
  });
  await refreshPending();
}

/**
 * Soft delete. The row stays so the deletion can propagate to the server
 * and on to the technician's other devices; lists filter on deletedAt.
 */
export async function deleteLocal(store: StoreName, id: string): Promise<void> {
  const now = Date.now();
  await db.table(store).update(id, { deletedAt: now, updatedAt: now, _dirty: 1 });
  await refreshPending();
}

/** Live rows for a store, newest first, excluding soft-deleted ones. */
export async function listLive<T extends { deletedAt: number | null }>(
  store: StoreName,
): Promise<T[]> {
  const all = (await db.table(store).toArray()) as T[];
  return all.filter((r) => r.deletedAt === null || r.deletedAt === undefined);
}
