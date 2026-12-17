/**
 * PIN hashing, login throttling and access tokens.
 *
 * A 6-digit PIN is only a million possibilities, so the lockout is doing as
 * much work as the hash is. Both matter: bcrypt stops an attacker who has
 * stolen the database, the lockout stops one hammering the login endpoint.
 */
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { lockoutMsForAttempts, PIN_MAX_ATTEMPTS } from '@qg/shared';
import { env } from './env.js';
import type { DB } from '../db/index.js';

/** Cost 10 is about 80 ms here - slow enough to matter, fast enough to log in. */
const BCRYPT_ROUNDS = 10;

const secret = new TextEncoder().encode(env.jwtSecret);
const ISSUER = 'quote-generator';

export async function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, BCRYPT_ROUNDS);
}

export async function verifyPin(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pin, hash);
}

export interface TokenClaims {
  sub: string;          // technician id
  tv: number;           // token version - a PIN reset bumps it
}

/**
 * Tokens last 90 days. That is deliberately long: the technician may be
 * offline for a week at a time, and being logged out in a basement makes
 * the app useless. An admin PIN reset bumps token_version, which revokes
 * every outstanding token immediately.
 */
const TOKEN_TTL = '90d';

export async function signToken(claims: TokenClaims): Promise<string> {
  return new SignJWT({ tv: claims.tv })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(TOKEN_TTL)
    .sign(secret);
}

export async function verifyToken(token: string): Promise<TokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secret, { issuer: ISSUER });
    if (!payload.sub || typeof payload['tv'] !== 'number') return null;
    return { sub: payload.sub, tv: payload['tv'] as number };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Lockout
// ---------------------------------------------------------------------------

export interface LockState {
  locked: boolean;
  lockedUntil: number | null;
  /** Attempts left before the next lockout, for the "2 tries left" message. */
  remaining: number;
}

export function getLockState(db: DB, phone: string, now = Date.now()): LockState {
  const row = db
    .prepare('SELECT failed_count, locked_until FROM login_attempt WHERE phone = ?')
    .get(phone) as { failed_count: number; locked_until: number | null } | undefined;

  if (!row) return { locked: false, lockedUntil: null, remaining: PIN_MAX_ATTEMPTS };

  if (row.locked_until && row.locked_until > now) {
    return { locked: true, lockedUntil: row.locked_until, remaining: 0 };
  }
  return {
    locked: false,
    lockedUntil: null,
    remaining: Math.max(0, PIN_MAX_ATTEMPTS - row.failed_count),
  };
}

/** Records a failure and applies the escalating lockout from @qg/shared. */
export function recordFailure(db: DB, phone: string, now = Date.now()): LockState {
  db.prepare(
    `INSERT INTO login_attempt (phone, failed_count, last_failed_at)
     VALUES (?, 1, ?)
     ON CONFLICT (phone) DO UPDATE SET
       failed_count = failed_count + 1,
       last_failed_at = excluded.last_failed_at`,
  ).run(phone, now);

  const row = db
    .prepare('SELECT failed_count FROM login_attempt WHERE phone = ?')
    .get(phone) as { failed_count: number };

  const lockMs = lockoutMsForAttempts(row.failed_count);
  if (lockMs > 0) {
    const until = now + lockMs;
    db.prepare('UPDATE login_attempt SET locked_until = ? WHERE phone = ?').run(until, phone);
    return { locked: true, lockedUntil: until, remaining: 0 };
  }

  return {
    locked: false,
    lockedUntil: null,
    remaining: Math.max(0, PIN_MAX_ATTEMPTS - row.failed_count),
  };
}

/** A successful login wipes the counter. */
export function clearFailures(db: DB, phone: string): void {
  db.prepare('DELETE FROM login_attempt WHERE phone = ?').run(phone);
}
