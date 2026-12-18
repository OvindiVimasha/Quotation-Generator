import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { checkPin, uuidv7, PIN_LENGTH, type Lang, type Trade } from '@qg/shared';
import { getDb } from '../db/index.js';
import { env } from '../lib/env.js';
import { normalizePhone, formatPhoneLocal } from '../lib/phone.js';
import {
  hashPin, verifyPin, signToken, verifyToken,
  getLockState, recordFailure, clearFailures,
} from '../lib/auth.js';

const phoneSchema = z.string().min(6).max(20);
const pinSchema = z.string().length(PIN_LENGTH);

const registerSchema = z.object({
  phone: phoneSchema,
  pin: pinSchema,
  name: z.string().trim().min(1).max(80),
  businessName: z.string().trim().max(80).optional(),
  lang: z.enum(['en', 'si', 'ta']).default('en'),
  trade: z.enum(['ac', 'plumbing', 'both']).default('both'),
});

const loginSchema = z.object({ phone: phoneSchema, pin: pinSchema });

/** Reads the bearer token and resolves it to a live technician. */
export async function requireAuth(req: FastifyRequest) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;

  const claims = await verifyToken(token);
  if (!claims) return null;

  const tech = getDb()
    .prepare('SELECT id, plan, token_version FROM technician WHERE id = ?')
    .get(claims.sub) as { id: string; plan: string; token_version: number } | undefined;

  // token_version mismatch means an admin reset the PIN: the old token dies.
  if (!tech || tech.token_version !== claims.tv) return null;

  return { id: tech.id, plan: tech.plan as 'free' | 'pro' };
}

export async function authRoutes(app: FastifyInstance) {
  /**
   * Create an account. There is no SMS or e-mail, so there is no
   * verification step: the phone number is a username, not a proven
   * identity. That is an accepted trade-off for "no paid APIs".
   */
  app.post('/api/auth/register', {
    config: { rateLimit: { max: env.registerRateMax, timeWindow: '1 hour' } },
  }, async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_input', detail: parsed.error.flatten() });
    }
    const body = parsed.data;

    const phone = normalizePhone(body.phone);
    if (!phone.ok) return reply.code(400).send({ error: 'invalid_phone' });

    const pinProblem = checkPin(body.pin);
    if (pinProblem) return reply.code(400).send({ error: 'invalid_pin', reason: pinProblem });

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM technician WHERE phone = ?')
      .get(phone.phone);
    if (existing) return reply.code(409).send({ error: 'phone_taken' });

    const now = Date.now();
    const id = uuidv7();
    const pinHash = await hashPin(body.pin);

    db.prepare(
      `INSERT INTO technician
         (id, phone, pin_hash, name, business_name, plan, lang, trade, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'free', ?, ?, ?, ?)`,
    ).run(
      id, phone.phone, pinHash, body.name, body.businessName ?? null,
      body.lang as Lang, body.trade as Trade, now, now,
    );

    const token = await signToken({ sub: id, tv: 1 });
    return reply.code(201).send({
      token,
      technician: {
        id, name: body.name, businessName: body.businessName ?? null,
        phone: formatPhoneLocal(phone.phone), plan: 'free',
        lang: body.lang, trade: body.trade,
      },
    });
  });

  /** Log in with phone + 6-digit PIN, throttled by the lockout schedule. */
  app.post('/api/auth/login', {
    config: { rateLimit: { max: 20, timeWindow: '15 minutes' } },
  }, async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' });

    const phone = normalizePhone(parsed.data.phone);
    if (!phone.ok) return reply.code(400).send({ error: 'invalid_phone' });

    const db = getDb();
    const now = Date.now();

    const lock = getLockState(db, phone.phone, now);
    if (lock.locked) {
      return reply.code(429).send({
        error: 'locked',
        lockedUntil: lock.lockedUntil,
        retryAfterMs: (lock.lockedUntil ?? now) - now,
      });
    }

    const tech = db
      .prepare('SELECT id, pin_hash, name, business_name, phone, public_phone, logo_data_url, plan, lang, trade, token_version FROM technician WHERE phone = ?')
      .get(phone.phone) as
      | { id: string; pin_hash: string; name: string; business_name: string | null;
          phone: string; public_phone: string | null; logo_data_url: string | null;
          plan: string; lang: string; trade: string; token_version: number }
      | undefined;

    // Always run a bcrypt comparison, even when the phone is unknown, so the
    // response time does not reveal whether an account exists.
    const DUMMY_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8e1Vb4Xx0y2Qk3K5Qp2W7y8Zr1aG6u';
    const ok = await verifyPin(parsed.data.pin, tech?.pin_hash ?? DUMMY_HASH);

    if (!tech || !ok) {
      const after = recordFailure(db, phone.phone, now);
      return reply.code(401).send({
        error: 'invalid_credentials',
        attemptsRemaining: after.remaining,
        lockedUntil: after.lockedUntil,
      });
    }

    clearFailures(db, phone.phone);
    const token = await signToken({ sub: tech.id, tv: tech.token_version });

    return reply.send({
      token,
      technician: {
        id: tech.id, name: tech.name, businessName: tech.business_name,
        phone: formatPhoneLocal(tech.phone), plan: tech.plan,
        publicPhone: tech.public_phone ? formatPhoneLocal(tech.public_phone) : null,
        logoDataUrl: tech.logo_data_url,
        lang: tech.lang, trade: tech.trade,
      },
    });
  });

  /** Who am I - used on app start to decide whether the session is alive. */
  app.get('/api/auth/me', async (req, reply) => {
    const auth = await requireAuth(req);
    if (!auth) return reply.code(401).send({ error: 'unauthorized' });

    const tech = getDb()
      .prepare('SELECT id, name, business_name, phone, public_phone, logo_data_url, plan, lang, trade FROM technician WHERE id = ?')
      .get(auth.id) as Record<string, unknown>;

    return reply.send({
      technician: {
        id: tech['id'], name: tech['name'], businessName: tech['business_name'],
        phone: formatPhoneLocal(String(tech['phone'])), plan: tech['plan'],
        publicPhone: tech['public_phone'] ? formatPhoneLocal(String(tech['public_phone'])) : null,
        logoDataUrl: tech['logo_data_url'],
        lang: tech['lang'], trade: tech['trade'],
      },
    });
  });
}
