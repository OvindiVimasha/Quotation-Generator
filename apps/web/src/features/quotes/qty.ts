/**
 * Quantities are stored as integer THOUSANDTHS (qtyMilli) so 1.5 m of pipe
 * is 1500 and totals never touch floating point. See @qg/shared money.ts.
 */

/** "2", "1.5", "0.25" -> milli. Returns null for junk or zero/negative. */
export function parseQtyMilli(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d*\.?\d{0,3}$/.test(t) || t === '' || t === '.') return null;
  const milli = Math.round(Number(t) * 1000);
  return milli > 0 && milli <= 999_999_000 ? milli : null;
}

/** 1500 -> "1.5", 2000 -> "2" */
export function formatQty(milli: number): string {
  return String(milli / 1000);
}

const STEP = 1000;

export function qtyPlus(milli: number): number {
  return milli + STEP;
}

/** Minus never goes below one whole unit: removing is a separate button,
 *  so a stray tap cannot delete a line. */
export function qtyMinus(milli: number): number {
  return milli > STEP ? milli - STEP : milli;
}
