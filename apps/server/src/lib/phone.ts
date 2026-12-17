/**
 * Sri Lankan phone numbers, normalised to one canonical form so that
 * 077 123 4567, 0771234567, 94771234567 and +94771234567 are all the same
 * account. Without this, a technician can accidentally create a second
 * account and lose their price list.
 */

const LK_COUNTRY = '94';

export type PhoneResult =
  | { ok: true; phone: string }
  | { ok: false; reason: 'empty' | 'format' };

/** Canonical form: +94XXXXXXXXX (country code + 9 digits). */
export function normalizePhone(input: string): PhoneResult {
  const digits = (input ?? '').replace(/[^\d]/g, '');
  if (!digits) return { ok: false, reason: 'empty' };

  let national: string;

  if (digits.startsWith('00' + LK_COUNTRY)) {
    national = digits.slice(4);
  } else if (digits.startsWith(LK_COUNTRY) && digits.length >= 11) {
    national = digits.slice(2);
  } else if (digits.startsWith('0')) {
    national = digits.slice(1);
  } else {
    national = digits;
  }

  // Sri Lankan subscriber numbers are 9 digits after the leading 0,
  // and the first of those is never 0.
  if (!/^[1-9]\d{8}$/.test(national)) return { ok: false, reason: 'format' };

  return { ok: true, phone: `+${LK_COUNTRY}${national}` };
}

/** 0771234567 - how a technician expects to see their own number. */
export function formatPhoneLocal(canonical: string): string {
  const m = /^\+94(\d{9})$/.exec(canonical);
  return m ? '0' + m[1] : canonical;
}

/** 94771234567 - the form wa.me links need (no plus, no spaces). */
export function toWaMe(canonical: string): string {
  return canonical.replace(/^\+/, '');
}
