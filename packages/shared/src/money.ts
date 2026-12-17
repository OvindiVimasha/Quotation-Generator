/**
 * All money in this app is stored as INTEGER CENTS, never as a float.
 * Rs. 1,250.50  ->  125050
 *
 * Floating point cannot represent 0.1 exactly, so adding up a quote in
 * rupees-as-float drifts by a cent or two on long quotes. Technicians
 * notice that, so we never do it.
 */

export type Cents = number;

/** Parse user keyboard input ("1250", "1250.50", "1,250.5") into cents. */
export function parseRupees(input: string): Cents | null {
  const cleaned = input.replace(/[,\s]/g, '').replace(/^Rs\.?/i, '');
  if (cleaned === '' || !/^\d*\.?\d{0,2}$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  // Round rather than truncate: "10.005" should not silently become 10.00.
  return Math.round(value * 100);
}

/** 125050 -> "1,250.50"  (no currency symbol, for input fields) */
export function formatRupees(cents: Cents): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  // Sri Lankan grouping follows the Western 3-digit convention.
  const grouped = whole.toLocaleString('en-US');
  return `${negative ? '-' : ''}${grouped}.${String(frac).padStart(2, '0')}`;
}

/** 125050 -> "Rs. 1,250.50"  (for display and the PDF) */
export function formatRs(cents: Cents): string {
  return `Rs. ${formatRupees(cents)}`;
}

export type DiscountKind = 'pct' | 'flat';

export interface QuoteTotals {
  subtotalCents: Cents;
  discountCents: Cents;
  totalCents: Cents;
}

export interface LineForTotal {
  unitPriceCents: Cents;
  /** Quantity in thousandths, so 1.5 hours is stored as 1500. Integers only. */
  qtyMilli: number;
}

/** One line's total, rounded to the nearest cent exactly once. */
export function lineTotalCents(line: LineForTotal): Cents {
  return Math.round((line.unitPriceCents * line.qtyMilli) / 1000);
}

/**
 * The single place quote totals are computed, so the phone, the server and
 * the PDF can never disagree about what a quote says.
 */
export function computeTotals(
  lines: readonly LineForTotal[],
  discountKind: DiscountKind,
  /** Percent in hundredths (12.5% -> 1250), or flat amount in cents. */
  discountValue: number,
): QuoteTotals {
  const subtotalCents = lines.reduce((sum, l) => sum + lineTotalCents(l), 0);

  let discountCents =
    discountKind === 'pct'
      ? Math.round((subtotalCents * discountValue) / 10000)
      : Math.round(discountValue);

  // A discount can never exceed the subtotal or go negative.
  discountCents = Math.max(0, Math.min(discountCents, subtotalCents));

  return {
    subtotalCents,
    discountCents,
    totalCents: subtotalCents - discountCents,
  };
}
