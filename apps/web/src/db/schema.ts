/**
 * The phone's local database. This is the PRIMARY store, not a cache:
 * everything is written here first and works with no network at all.
 * Sync is a background job that reconciles it with the server later.
 */
import Dexie, { type Table } from 'dexie';
import type {
  PriceItem, Customer, Quote, QuoteLine, Job, ServiceDue,
} from '@qg/shared';

/**
 * Local-only bookkeeping added to every synced row.
 *
 * `_dirty` is the outbox: rather than keeping a separate queue that can
 * drift out of step with the data, a changed row flags itself and the sync
 * engine pushes every flagged row. Dexie cannot index booleans, so it is
 * 0 or 1.
 */
export interface LocalMeta {
  _dirty: 0 | 1;
  /** Set when the server refused this row, e.g. the free-plan limit. */
  _rejected?: string | null;
}

export type LocalPriceItem = PriceItem & LocalMeta;
export type LocalCustomer = Customer & LocalMeta;
export type LocalQuote = Quote & LocalMeta;
export type LocalQuoteLine = QuoteLine & LocalMeta;
export type LocalJob = Job & LocalMeta;
export type LocalServiceDue = ServiceDue & LocalMeta;

/** Small key/value store for the cursor, token, device code and profile. */
export interface MetaRow {
  key: string;
  value: unknown;
}

export class QuoteDb extends Dexie {
  priceItems!: Table<LocalPriceItem, string>;
  customers!: Table<LocalCustomer, string>;
  quotes!: Table<LocalQuote, string>;
  quoteLines!: Table<LocalQuoteLine, string>;
  jobs!: Table<LocalJob, string>;
  serviceDues!: Table<LocalServiceDue, string>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super('quote-generator');

    // Indexes are chosen for the queries the app actually makes:
    //   _dirty          -> what to push
    //   technicianId    -> scoping after a different user logs in
    //   deletedAt       -> hiding soft-deleted rows in lists
    this.version(1).stores({
      priceItems: 'id, _dirty, technicianId, category, trade, sortIndex, deletedAt',
      customers: 'id, _dirty, technicianId, name, phone, deletedAt',
      quotes: 'id, _dirty, technicianId, customerId, number, status, createdAt, deletedAt',
      quoteLines: 'id, _dirty, quoteId, sortIndex, deletedAt',
      jobs: 'id, _dirty, technicianId, quoteId, customerId, completedAt, deletedAt',
      serviceDues: 'id, _dirty, technicianId, customerId, dueDate, status, deletedAt',
      meta: 'key',
    });

    // v2: quotes gained a customer snapshot, a revised-from link and a reopen
    // stamp. No new indexes, but quotes already on the phone get the
    // customer's CURRENT details as their snapshot so a later edit of the
    // customer cannot change them. (Not marked dirty: the server did the
    // same backfill for its own copy.)
    this.version(2)
      .stores({})
      .upgrade(async (tx) => {
        const byId = new Map<string, { name: string; phone: string | null }>();
        for (const c of await tx.table('customers').toArray()) byId.set(c.id, c);
        await tx.table('quotes').toCollection().modify((q: Record<string, unknown>) => {
          if (q['customerName'] === undefined) {
            const c = q['customerId'] ? byId.get(q['customerId'] as string) : undefined;
            q['customerName'] = c?.name ?? null;
            q['customerPhone'] = c?.phone ?? null;
          }
          q['revisedFromId'] ??= null;
          q['reopenedAt'] ??= null;
        });
      });
  }
}

export const db = new QuoteDb();

/** Every synced store, so the sync engine can loop over them generically. */
export const SYNC_TABLES = [
  { store: 'priceItems', wire: 'price_item' },
  { store: 'customers', wire: 'customer' },
  { store: 'quotes', wire: 'quote' },
  { store: 'quoteLines', wire: 'quote_line' },
  { store: 'jobs', wire: 'job' },
  { store: 'serviceDues', wire: 'service_due' },
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

/** Wipes local data - used when a different technician logs in. */
export async function clearLocalData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const t of SYNC_TABLES) await db.table(t.store).clear();
    await db.meta.clear();
  });
}
