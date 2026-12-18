import type { Cents, DiscountKind } from './money.js';

export type Lang = 'en' | 'si' | 'ta';
export const LANGS: readonly Lang[] = ['en', 'si', 'ta'];

export type Plan = 'free' | 'pro';
export type Trade = 'ac' | 'plumbing' | 'both';
export type ItemCategory = 'service' | 'part';
export type QuoteStatus = 'draft' | 'sent' | 'approved' | 'declined' | 'expired';
export type ServiceDueStatus = 'pending' | 'reminded' | 'done' | 'skipped';

/**
 * Fields every synced record carries. `updatedAt` drives last-write-wins,
 * `deletedAt` is a soft delete so a deletion can propagate to the server
 * (a row that simply vanished locally is indistinguishable from one that
 * never synced).
 */
export interface SyncMeta {
  id: string;
  updatedAt: number;
  deletedAt: number | null;
}

export interface Technician extends SyncMeta {
  phone: string;
  name: string;
  businessName: string | null;
  publicPhone: string | null;
  logoDataUrl: string | null;
  plan: Plan;
  lang: Lang;
  trade: Trade;
  deviceCode: string;
  createdAt: number;
}

export interface PriceItem extends SyncMeta {
  technicianId: string;
  name: string;
  category: ItemCategory;
  trade: Trade;
  unit: string;
  priceCents: Cents;
  active: boolean;
  /** Set when seeded from a template, so we can offer a re-seed later. */
  templateKey: string | null;
  sortIndex: number;
}

export interface Customer extends SyncMeta {
  technicianId: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  createdAt: number;
}

export interface Quote extends SyncMeta {
  technicianId: string;
  customerId: string | null;
  /** SNAPSHOT of the customer's name/phone when the quote was last saved as a
   *  draft. Editing the customer later never changes a quote the customer has
   *  seen. null = no customer (or a quote from before snapshots existed). */
  customerName: string | null;
  customerPhone: string | null;
  /** The quote this one is a revised copy of. */
  revisedFromId: string | null;
  /** Set when the technician reopens a declined quote; lets the server tell
   *  an explicit reopen from a stale copy. */
  reopenedAt: number | null;
  number: string;
  status: QuoteStatus;
  discountKind: DiscountKind;
  discountValue: number;
  subtotalCents: Cents;
  discountCents: Cents;
  totalCents: Cents;
  note: string | null;
  lang: Lang;
  /** Epoch ms. The public link stops working after this date. */
  validUntil: number;
  publicToken: string;
  createdAt: number;
  sentAt: number | null;
  approvedAt: number | null;
  approvedName: string | null;
  declinedAt: number | null;
}

export interface QuoteLine extends SyncMeta {
  quoteId: string;
  priceItemId: string | null;
  /** Name and price are SNAPSHOT here: editing the price list later must
   *  never rewrite a quote the customer has already seen. */
  name: string;
  unit: string;
  unitPriceCents: Cents;
  qtyMilli: number;
  lineTotalCents: Cents;
  sortIndex: number;
}

export interface Job extends SyncMeta {
  technicianId: string;
  quoteId: string;
  customerId: string | null;
  completedAt: number;
  notes: string | null;
}

export interface ServiceDue extends SyncMeta {
  technicianId: string;
  customerId: string;
  jobId: string | null;
  /** Local date as YYYY-MM-DD: a due date is a calendar day, not an instant. */
  dueDate: string;
  kind: string;
  status: ServiceDueStatus;
  lastRemindedAt: number | null;
}
