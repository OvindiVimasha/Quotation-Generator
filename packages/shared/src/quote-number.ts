/**
 * QUOTE NUMBERING - must never collide across devices, even fully offline.
 *
 * The problem
 * -----------
 * A technician may have a phone and a tablet, or a second phone after
 * replacing a cracked one. Both can be offline for days. A plain counter
 * ("001, 002, ...") collides the moment two devices both write their 7th
 * quote. We also cannot let the server assign the number on sync: the
 * technician may already have shown or printed the quote to the customer,
 * and a number that changes afterwards destroys trust in the document.
 *
 * The scheme
 * ----------
 *      2512-K7F-004
 *      ^^^^ ^^^ ^^^
 *       |    |   +-- per-device counter, resets each calendar month
 *       |    +------ this install's device code, 3 Crockford base32 chars
 *       +----------- year and month the quote was created (Dec 2025)
 *
 * Why this cannot collide
 * -----------------------
 * The counter is only ever incremented by one device, so two numbers can
 * only clash if two devices of the SAME technician drew the SAME device
 * code in the SAME month. Two guarantees stop that:
 *
 *   1. 32^3 = 32,768 codes. For a technician with 3 devices the birthday
 *      chance of any clash is about 1 in 7,300.
 *   2. That residual case is closed completely on the server: a device
 *      registers its code on first sync, and the server REJECTS a code
 *      already held by another of that technician's devices, handing back
 *      a free one. The client then adopts it for all future quotes.
 *
 * Numbers created before that first sync are still safe, because the
 * server also holds UNIQUE(technician_id, number) and, in the rare
 * reassignment case, rewrites the unsynced quotes' prefix during the same
 * first-sync transaction - before any of them has a public link.
 *
 * The real primary key is always the UUID. This number is for humans.
 */

export interface QuoteNumberParts {
  yearMonth: string;
  deviceCode: string;
  sequence: number;
}

/** "2512" for December 2025. Local time: the technician's own calendar. */
export function yearMonthKey(at: Date = new Date()): string {
  const yy = String(at.getFullYear() % 100).padStart(2, '0');
  const mm = String(at.getMonth() + 1).padStart(2, '0');
  return `${yy}${mm}`;
}

/**
 * Builds the display number. `sequence` is the device's own counter for
 * this month, starting at 1; it widens past 999 rather than wrapping.
 */
export function formatQuoteNumber(parts: QuoteNumberParts): string {
  const seq = String(parts.sequence).padStart(3, '0');
  return `${parts.yearMonth}-${parts.deviceCode}-${seq}`;
}

const QUOTE_NUMBER_RE = /^(\d{4})-([0-9A-HJKMNP-TV-Z]{3})-(\d{3,})$/;

export function parseQuoteNumber(value: string): QuoteNumberParts | null {
  const m = QUOTE_NUMBER_RE.exec(value.trim().toUpperCase());
  if (!m) return null;
  return {
    yearMonth: m[1]!,
    deviceCode: m[2]!,
    sequence: Number(m[3]!),
  };
}

/** Swaps the device code in place, for the first-sync reassignment case. */
export function reprefixQuoteNumber(value: string, newDeviceCode: string): string {
  const parts = parseQuoteNumber(value);
  if (!parts) return value;
  return formatQuoteNumber({ ...parts, deviceCode: newDeviceCode });
}
