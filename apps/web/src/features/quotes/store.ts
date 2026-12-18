/**
 * Quote reads and writes, numbering, and the free-plan quota.
 * Everything here works with no network.
 */
import {
  computeTotals, lineTotalCents, uuidv7, publicToken, yearMonthKey,
  formatQuoteNumber, parseQuoteNumber, FREE_PLAN_QUOTES_PER_MONTH,
  type DiscountKind, type Lang,
} from '@qg/shared';
import { db, type LocalQuote, type LocalQuoteLine } from '../../db/schema';
import { meta } from '../../db/meta';
import { refreshPending, trySync } from '../../sync/engine';
import { patchLocal } from '../../db/repo';
import { QUOTE_VALID_DAYS } from '@qg/shared';

// ---------------------------------------------------------------------------
// Quota
// ---------------------------------------------------------------------------

export interface QuotaState {
  used: number;
  /** null = no limit (pro plan) */
  limit: number | null;
  blocked: boolean;
}

/**
 * Quotes this technician created this calendar month, as far as THIS PHONE
 * knows. Counts unsynced quotes too, so the warning is right while offline.
 * Quotes the server refused are not counted: they never took an allowance.
 *
 * Offline this is advisory - another device may have used some - and the
 * server has the final say at sync time.
 */
export async function countThisMonth(technicianId: string): Promise<number> {
  const ym = yearMonthKey();
  const rows = await db.quotes.where('technicianId').equals(technicianId).toArray();
  return rows.filter(
    (q) =>
      q.deletedAt == null &&
      q._rejected !== 'plan_limit' &&
      yearMonthKey(new Date(q.createdAt)) === ym,
  ).length;
}

export async function getQuota(
  technicianId: string,
  plan: 'free' | 'pro',
): Promise<QuotaState> {
  const used = await countThisMonth(technicianId);
  // Prefer what the server last told us (it knows if we were upgraded).
  const server = await meta.getQuota();
  const limit = server ? server.limit : plan === 'free' ? FREE_PLAN_QUOTES_PER_MONTH : null;
  return { used, limit, blocked: limit !== null && used >= limit };
}

// ---------------------------------------------------------------------------
// Numbering: YYMM-DEVICE-NNN, see @qg/shared quote-number.ts
// ---------------------------------------------------------------------------

/**
 * Must be called inside a transaction that includes quotes and meta, so two
 * quick saves can never draw the same number.
 *
 * The counter is the larger of the stored value and the highest number
 * already on this device, so even if the stored counter were lost we would
 * never go backwards and reuse a number.
 */
async function allocateNumber(): Promise<string> {
  const yearMonth = yearMonthKey();
  const deviceCode = await meta.getDeviceCode();
  const key = `quoteSeq.${yearMonth}.${deviceCode}`;

  const stored = ((await db.meta.get(key))?.value as number | undefined) ?? 0;
  let highest = 0;
  await db.quotes.each((q) => {
    const p = parseQuoteNumber(q.number);
    if (p && p.yearMonth === yearMonth && p.deviceCode === deviceCode) {
      highest = Math.max(highest, p.sequence);
    }
  });

  const sequence = Math.max(stored, highest) + 1;
  await db.meta.put({ key, value: sequence });
  return formatQuoteNumber({ yearMonth, deviceCode, sequence });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function loadQuotes(technicianId: string): Promise<LocalQuote[]> {
  const rows = await db.quotes.where('technicianId').equals(technicianId).toArray();
  return rows.filter((q) => q.deletedAt == null).sort((a, b) => b.createdAt - a.createdAt);
}

export async function loadQuote(
  id: string,
): Promise<{ quote: LocalQuote; lines: LocalQuoteLine[] } | null> {
  const quote = await db.quotes.get(id);
  if (!quote || quote.deletedAt != null) return null;
  const lines = (await db.quoteLines.where('quoteId').equals(id).toArray())
    .filter((l) => l.deletedAt == null)
    .sort((a, b) => a.sortIndex - b.sortIndex);
  return { quote, lines };
}

// ---------------------------------------------------------------------------
// Save
// ---------------------------------------------------------------------------

/** A line as edited on screen. Name, unit and price are SNAPSHOTS. */
export interface DraftLine {
  id: string;
  priceItemId: string | null;
  name: string;
  unit: string;
  unitPriceCents: number;
  qtyMilli: number;
}

export interface QuoteDraft {
  /** Undefined for a brand-new quote. */
  id?: string;
  customerId: string | null;
  lines: DraftLine[];
  discountKind: DiscountKind;
  discountValue: number;
  note: string;
  validUntil: number;
  lang: Lang;
  /** Set only when creating a revised copy of another quote. */
  revisedFromId?: string | null;
}

export class PlanLimitError extends Error {
  constructor() {
    super('plan_limit');
  }
}

/**
 * Saves a draft. One transaction: the quote, its lines and the number
 * counter are written together or not at all.
 *
 * Totals are recomputed here from the lines rather than trusted from the
 * screen, with the same function the server and the PDF use.
 */
export async function saveQuote(
  technicianId: string,
  plan: 'free' | 'pro',
  draft: QuoteDraft,
): Promise<LocalQuote> {
  const totals = computeTotals(draft.lines, draft.discountKind, draft.discountValue);
  const now = Date.now();
  let saved!: LocalQuote;

  await db.transaction('rw', db.quotes, db.quoteLines, db.meta, db.customers, async () => {
    const existing = draft.id ? await db.quotes.get(draft.id) : undefined;
    // Freeze the customer's name and phone into the quote. Editing the
    // customer later must not change a quote the customer already has.
    const cust = draft.customerId ? await db.customers.get(draft.customerId) : undefined;

    let number: string;
    if (existing) {
      number = existing.number; // a number the customer may have seen never changes
    } else {
      // Re-check inside the transaction: the screen's check can be stale.
      const quota = await getQuota(technicianId, plan);
      if (quota.blocked) throw new PlanLimitError();
      number = await allocateNumber();
    }

    saved = {
      ...(existing ?? {
        id: draft.id ?? uuidv7(),
        technicianId,
        status: 'draft' as const,
        publicToken: publicToken(),
        createdAt: now,
        sentAt: null,
        approvedAt: null,
        approvedName: null,
        declinedAt: null,
        revisedFromId: draft.revisedFromId ?? null,
        reopenedAt: null,
      }),
      number,
      customerId: draft.customerId,
      customerName: cust?.name ?? null,
      customerPhone: cust?.phone ?? null,
      discountKind: draft.discountKind,
      discountValue: draft.discountValue,
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      totalCents: totals.totalCents,
      note: draft.note.trim() || null,
      lang: draft.lang,
      validUntil: draft.validUntil,
      updatedAt: now,
      deletedAt: null,
      _dirty: 1,
      _rejected: null,
    } as LocalQuote;
    await db.quotes.put(saved);

    // Lines: soft-delete the ones the technician removed, upsert the rest.
    const old = await db.quoteLines.where('quoteId').equals(saved.id).toArray();
    const keep = new Set(draft.lines.map((l) => l.id));
    for (const o of old) {
      if (o.deletedAt == null && !keep.has(o.id)) {
        await db.quoteLines.update(o.id, { deletedAt: now, updatedAt: now, _dirty: 1 });
      }
    }
    await db.quoteLines.bulkPut(
      draft.lines.map((l, i): LocalQuoteLine => ({
        id: l.id,
        quoteId: saved.id,
        priceItemId: l.priceItemId,
        name: l.name,
        unit: l.unit,
        unitPriceCents: l.unitPriceCents,
        qtyMilli: l.qtyMilli,
        lineTotalCents: lineTotalCents(l),
        sortIndex: i,
        updatedAt: now,
        deletedAt: null,
        _dirty: 1,
        _rejected: null,
      })),
    );
  });

  await refreshPending();
  void trySync(); // sends now if there is signal; otherwise stays queued
  return saved;
}

/** Soft-deletes a quote and its lines. Frees that month's allowance. */
export async function deleteQuote(id: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.quotes, db.quoteLines, async () => {
    await db.quotes.update(id, { deletedAt: now, updatedAt: now, _dirty: 1 });
    const lines = await db.quoteLines.where('quoteId').equals(id).toArray();
    for (const l of lines) {
      if (l.deletedAt == null) {
        await db.quoteLines.update(l.id, { deletedAt: now, updatedAt: now, _dirty: 1 });
      }
    }
  });
  await refreshPending();
  void trySync();
}

// ---------------------------------------------------------------------------
// Revised copy and reopen
// ---------------------------------------------------------------------------

/**
 * Makes a NEW draft from a sent/approved/declined quote: same customer, same
 * items (fresh line ids), linked back to the original through revisedFromId.
 * The original is left exactly as it is. It takes a new number and counts
 * against the monthly allowance like any new quote, so it can throw
 * PlanLimitError. The valid-until date restarts at the default: the old one
 * may already have passed.
 */
export async function createRevisedCopy(
  technicianId: string,
  plan: 'free' | 'pro',
  originalId: string,
): Promise<LocalQuote> {
  const found = await loadQuote(originalId);
  if (!found) throw new Error('quote_not_found');
  const { quote, lines } = found;
  return saveQuote(technicianId, plan, {
    customerId: quote.customerId,
    lines: lines.map((l) => ({
      id: uuidv7(), priceItemId: l.priceItemId, name: l.name, unit: l.unit,
      unitPriceCents: l.unitPriceCents, qtyMilli: l.qtyMilli,
    })),
    discountKind: quote.discountKind,
    discountValue: quote.discountValue,
    note: quote.note ?? '',
    validUntil: endOfLocalDay(Date.now() + QUOTE_VALID_DAYS * 86_400_000),
    lang: quote.lang,
    revisedFromId: quote.id,
  });
}

function endOfLocalDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

/**
 * Reopens a DECLINED quote so the customer can answer again from the same
 * link. It goes back to "sent". reopenedAt is the stamp that tells the
 * server this is deliberate and not a stale copy of the quote.
 */
export async function reopenQuote(id: string): Promise<void> {
  await patchLocal('quotes', id, { status: 'sent', declinedAt: null, reopenedAt: Date.now() });
  void trySync();
}

/** Quotes linked to this one: the one it was copied from, and its copies. */
export async function loadRevisionLinks(technicianId: string, id: string) {
  const all = (await db.quotes.where('technicianId').equals(technicianId).toArray()).filter((q) => q.deletedAt == null);
  const me = all.find((q) => q.id === id);
  return {
    from: me?.revisedFromId ? all.find((q) => q.id === me.revisedFromId) ?? null : null,
    copies: all.filter((q) => q.revisedFromId === id),
  };
}
