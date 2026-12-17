import { readFileSync, existsSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { normalizePhone, formatPhoneLocal } from '@qg/shared';
import { getDb } from '../db/index.js';
import { requireAuth } from './auth.js';
import { env } from '../lib/env.js';
import { fromRoot } from '../lib/paths.js';

/** A logo is stored inline as a small PNG/JPEG data URL, capped at 200 KB. */
const LOGO_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const MAX_LOGO_CHARS = 200_000;

const profileSchema = z.object({
  name: z.string().trim().min(1).max(80),
  businessName: z.string().trim().max(80).nullable().optional(),
  publicPhone: z.string().trim().max(20).nullable().optional(),
  logoDataUrl: z.string().max(MAX_LOGO_CHARS).nullable().optional(),
});

/**
 * Where customers' links should point. Set PUBLIC_ORIGIN for a real
 * deployment. During testing, scripts/tunnel.ps1 writes the current
 * trycloudflare.com address to data/public-origin.txt, so the link follows
 * the tunnel without restarting the server.
 */
export function currentPublicOrigin(): string {
  if (process.env['PUBLIC_ORIGIN_FORCE']) return process.env['PUBLIC_ORIGIN_FORCE'];
  const file = fromRoot('data/public-origin.txt');
  if (existsSync(file)) {
    const v = readFileSync(file, 'utf8').trim();
    if (/^https:\/\/[a-z0-9.-]+$/i.test(v)) return v;
  }
  return env.publicOrigin;
}

export async function profileRoutes(app: FastifyInstance) {
  app.get('/api/config', async () => ({ publicOrigin: currentPublicOrigin() }));

  app.put('/api/profile', async (req, reply) => {
    const auth = await requireAuth(req);
    if (!auth) return reply.code(401).send({ error: 'unauthorized' });

    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' });
    const b = parsed.data;

    let publicPhone: string | null = null;
    if (b.publicPhone) {
      const p = normalizePhone(b.publicPhone);
      if (!p.ok) return reply.code(400).send({ error: 'invalid_phone' });
      publicPhone = p.phone;
    }
    if (b.logoDataUrl && !LOGO_RE.test(b.logoDataUrl)) {
      return reply.code(400).send({ error: 'invalid_logo' });
    }

    getDb()
      .prepare(
        `UPDATE technician SET name = ?, business_name = ?, public_phone = ?, logo_data_url = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(b.name, b.businessName || null, publicPhone, b.logoDataUrl || null, Date.now(), auth.id);

    return reply.send({ ok: true, publicPhone: publicPhone ? formatPhoneLocal(publicPhone) : null });
  });
}
