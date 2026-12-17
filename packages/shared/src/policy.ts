/**
 * Product rules that BOTH the phone and the server must agree on.
 * Keeping them here stops the two sides drifting apart.
 */

/** Free plan: 5 quotes per calendar month, per technician. */
export const FREE_PLAN_QUOTES_PER_MONTH = 5;

/** PIN: exactly 6 digits. */
export const PIN_LENGTH = 6;

/**
 * Lockout. Attempts are counted per phone number on the server, and the
 * delay grows so a stolen phone cannot be brute-forced (10^6 PINs would
 * otherwise fall in hours).
 */
export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCKOUT_STEPS_MS: readonly number[] = [
  60_000,      // after 5 failures:  1 minute
  300_000,     // after 6:           5 minutes
  900_000,     // after 7:          15 minutes
  3_600_000,   // after 8:           1 hour
  86_400_000,  // after 9 or more:  24 hours
];

/** How long a lockout lasts given the total number of consecutive failures. */
export function lockoutMsForAttempts(failedAttempts: number): number {
  if (failedAttempts < PIN_MAX_ATTEMPTS) return 0;
  const step = failedAttempts - PIN_MAX_ATTEMPTS;
  const idx = Math.min(step, PIN_LOCKOUT_STEPS_MS.length - 1);
  return PIN_LOCKOUT_STEPS_MS[idx]!;
}

/** Obviously-weak PINs we refuse at signup. */
const WEAK_PINS = new Set([
  '000000', '111111', '222222', '333333', '444444', '555555',
  '666666', '777777', '888888', '999999',
  '123456', '654321', '012345', '543210', '121212', '123123',
]);

export type PinProblem = 'length' | 'digits' | 'weak' | null;

export function checkPin(pin: string): PinProblem {
  if (pin.length !== PIN_LENGTH) return 'length';
  if (!/^\d+$/.test(pin)) return 'digits';
  if (WEAK_PINS.has(pin)) return 'weak';
  return null;
}

/** Default validity of a quote, and therefore of its public link. */
export const QUOTE_VALID_DAYS = 30;

/** Public link rate limiting (per token, and per IP across all tokens). */
export const PUBLIC_LINK_RATE = {
  /** Views of one token. */
  tokenWindowMs: 60_000,
  tokenMaxRequests: 30,
  /** All public requests from one IP - blunts token guessing. */
  ipWindowMs: 60_000,
  ipMaxRequests: 120,
  /** Approve/decline taps are far rarer than views. */
  approveWindowMs: 3_600_000,
  approveMaxRequests: 10,
} as const;

/** Service intervals suggested after a job, in months. */
export const SERVICE_INTERVALS_MONTHS: Record<string, number> = {
  ac_service: 6,
  ac_deep_clean: 12,
  plumbing_check: 12,
};

/** How many days ahead counts as "due soon" (the amber state). */
export const DUE_SOON_DAYS = 30;
