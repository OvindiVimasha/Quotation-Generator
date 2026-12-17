/**
 * ID generation. Everything is generated on the CLIENT, because quotes are
 * created offline in basements and must not wait for a server round trip.
 */

/** Crockford base32: no I, L, O or U, so it cannot be misread or misheard. */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  crypto.getRandomValues(out);
  return out;
}

/**
 * UUID v7 - time-ordered, so SQLite and IndexedDB keep inserts at the end of
 * the index instead of scattering them (much faster on a cheap phone).
 */
export function uuidv7(): string {
  const bytes = randomBytes(16);
  const ts = Date.now();

  // 48-bit big-endian millisecond timestamp.
  bytes[0] = (ts / 2 ** 40) & 0xff;
  bytes[1] = (ts / 2 ** 32) & 0xff;
  bytes[2] = (ts / 2 ** 24) & 0xff;
  bytes[3] = (ts / 2 ** 16) & 0xff;
  bytes[4] = (ts / 2 ** 8) & 0xff;
  bytes[5] = ts & 0xff;

  bytes[6] = (bytes[6]! & 0x0f) | 0x70; // version 7
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // RFC 4122 variant

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

/**
 * The public quote link token. 22 Crockford chars = 110 bits of entropy,
 * so the link is not guessable even with the server answering fast.
 */
export function publicToken(): string {
  const bytes = randomBytes(22);
  let out = '';
  for (const b of bytes) out += CROCKFORD[b % 32];
  return out;
}

/**
 * A short per-install device code, drawn once on first run and kept forever.
 * 3 Crockford chars = 32,768 possibilities. See quoteNumber() for why.
 */
export function deviceCode(): string {
  const bytes = randomBytes(3);
  let out = '';
  for (const b of bytes) out += CROCKFORD[b % 32];
  return out;
}

/** Normalises what a human typed/read back into canonical Crockford. */
export function normalizeCrockford(input: string): string {
  return input
    .toUpperCase()
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0')
    .replace(/U/g, 'V')
    .replace(/[^0-9A-Z]/g, '');
}
