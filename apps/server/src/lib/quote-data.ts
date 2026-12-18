/**
 * Loads everything needed to show or print one quote. Used by the PDF, the
 * public page and the technician's own PDF download, so all three always
 * agree.
 */
import { formatPhoneLocal, type Lang } from '@qg/shared';
import type { DB } from '../db/index.js';

export interface QuoteBundle {
  quote: {
    id: string; number: string; status: string; lang: Lang;
    discountKind: 'pct' | 'flat'; discountValue: number;
    subtotalCents: number; discountCents: number; totalCents: number;
    note: string | null; validUntil: number; publicToken: string;
    createdAt: number; approvedAt: number | null; approvedName: string | null;
    declinedAt: number | null;
  };
  lines: { name: string; unit: string; unitPriceCents: number; qtyMilli: number; lineTotalCents: number }[];
  technician: { name: string; businessName: string | null; phone: string; logoDataUrl: string | null };
  customer: { name: string; phone: string | null } | null;
  /** True once the technician has marked the job completed. */
  jobCompleted: boolean;
}

interface QuoteRow {
  id: string; technician_id: string; customer_id: string | null; customer_name: string | null;
  customer_phone: string | null; number: string; status: string; lang: Lang;
  discount_kind: 'pct' | 'flat'; discount_value: number; subtotal_cents: number; discount_cents: number;
  total_cents: number; note: string | null; valid_until: number; public_token: string; created_at: number;
  approved_at: number | null; approved_name: string | null; declined_at: number | null;
}

/** Builds the bundle from a quote row (already fetched by id or token). */
export function bundleFromRow(db: DB, q: QuoteRow): QuoteBundle {
  const lines = db
    .prepare(
      `SELECT name, unit, unit_price_cents, qty_milli, line_total_cents FROM quote_line
       WHERE quote_id = ? AND technician_id = ? AND deleted_at IS NULL ORDER BY sort_index`,
    )
    .all(q.id, q.technician_id) as {
      name: string; unit: string; unit_price_cents: number; qty_milli: number; line_total_cents: number;
    }[];

  const tech = db
    .prepare('SELECT name, business_name, phone, public_phone, logo_data_url FROM technician WHERE id = ?')
    .get(q.technician_id) as {
      name: string; business_name: string | null; phone: string;
      public_phone: string | null; logo_data_url: string | null;
    };

  const cust = q.customer_id
    ? (db
        .prepare('SELECT name, phone FROM customer WHERE id = ? AND technician_id = ? AND deleted_at IS NULL')
        .get(q.customer_id, q.technician_id) as { name: string; phone: string | null } | undefined)
    : undefined;

  return {
    quote: {
      id: q.id, number: q.number, status: q.status, lang: q.lang,
      discountKind: q.discount_kind, discountValue: q.discount_value,
      subtotalCents: q.subtotal_cents, discountCents: q.discount_cents, totalCents: q.total_cents,
      note: q.note, validUntil: q.valid_until, publicToken: q.public_token,
      createdAt: q.created_at, approvedAt: q.approved_at, approvedName: q.approved_name,
      declinedAt: q.declined_at,
    },
    lines: lines.map((l) => ({
      name: l.name, unit: l.unit, unitPriceCents: l.unit_price_cents,
      qtyMilli: l.qty_milli, lineTotalCents: l.line_total_cents,
    })),
    technician: {
      name: tech.name, businessName: tech.business_name,
      phone: formatPhoneLocal(tech.public_phone ?? tech.phone), logoDataUrl: tech.logo_data_url,
    },
    // The snapshot taken when the quote was saved, so renaming a customer
    // later never rewrites a quote they already have.
    customer: q.customer_name != null
      ? { name: q.customer_name, phone: q.customer_phone }
      : cust ? { name: cust.name, phone: cust.phone } : null,
    jobCompleted: !!db
      .prepare('SELECT 1 FROM job WHERE quote_id = ? AND technician_id = ? AND deleted_at IS NULL')
      .get(q.id, q.technician_id),
  };
}

export const QUOTE_COLUMNS = `id, technician_id, customer_id, customer_name, customer_phone, number, status, lang, discount_kind, discount_value,
  subtotal_cents, discount_cents, total_cents, note, valid_until, public_token, created_at,
  approved_at, approved_name, declined_at`;
