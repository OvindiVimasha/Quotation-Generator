/**
 * Public, login-free routes for the customer, plus the technician's own PDF.
 *
 *   GET  /q/:token          the quote page (HTML)
 *   GET  /q/:token/pdf      the quote as a PDF
 *   POST /q/:token/respond  Approve or Decline
 *   GET  /q-assets/fonts/*  fonts for that page
 *   GET  /api/quotes/:id/pdf   technician's PDF (needs login)
 *
 * Protection, in order: the token must be well formed (22 random base32
 * chars = 110 bits, unguessable) -> rate limits (per token, per IP, tighter
 * on respond) -> the quote must exist -> it must not be past valid-until.
 * "Not found" and "expired" are different pages on purpose: an expired link
 * was real, so the customer deserves to be told to ask for a new one.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { DOC_STRINGS, fillDoc, PUBLIC_LINK_RATE, PUBLIC_TOKEN_RE, type Lang } from '@qg/shared';
import { getDb, nextSeq } from '../db/index.js';
import { requireAuth } from './auth.js';
import { enforce, type Limit } from '../lib/ratelimit.js';
import { bundleFromRow, QUOTE_COLUMNS, type QuoteBundle } from '../lib/quote-data.js';
import { webHtml, messageHtml, type DocState } from '../pdf/quote-html.js';
import { renderQuotePdf } from '../pdf/render.js';
import { fromRoot } from '../lib/paths.js';

const FONT_FILE_RE = /^(inter|noto-sans-sinhala|noto-sans-tamil)-(regular|bold)\.woff2$/;
const FONT_BASE = '/q-assets/fonts';

const pickLang = (v: unknown, fallback: Lang): Lang =>
  v === 'en' || v === 'si' || v === 'ta' ? v : fallback;

type Row = Parameters<typeof bundleFromRow>[1];

/** Why a token did not give a quote. */
type Lookup = { kind: 'ok'; row: Row } | { kind: 'notfound' } | { kind: 'expired'; row: Row };

function lookup(token: string): Lookup {
  if (!PUBLIC_TOKEN_RE.test(token)) return { kind: 'notfound' };
  const row = getDb()
    .prepare(`SELECT ${QUOTE_COLUMNS} FROM quote WHERE public_token = ? AND deleted_at IS NULL`)
    .get(token) as Row | undefined;
  if (!row) return { kind: 'notfound' };
  // Links stop working after the valid-until date, even for approved quotes.
  if (row.valid_until < Date.now()) return { kind: 'expired', row };
  return { kind: 'ok', row };
}

function stateOf(status: string): DocState {
  return status === 'approved' ? 'approved' : status === 'declined' ? 'declined' : 'open';
}

/** The limits every public request pays; `respond` adds a tighter one. */
function limitsFor(req: FastifyRequest, token: string, respond: boolean): Limit[] {
  const R = PUBLIC_LINK_RATE;
  const ip = req.ip;
  const list: Limit[] = [
    { key: `ip:${ip}`, windowMs: R.ipWindowMs, max: R.ipMaxRequests },
    // The key uses a prefix of the token only for well-formed ones, so junk
    // tokens cannot fill memory with unique keys: they share the IP bucket.
    { key: PUBLIC_TOKEN_RE.test(token) ? `tok:${token}` : `bad:${ip}`, windowMs: R.tokenWindowMs, max: R.tokenMaxRequests },
  ];
  if (respond) list.push({ key: `resp:${ip}`, windowMs: R.approveWindowMs, max: R.approveMaxRequests });
  return list;
}

function page(reply: FastifyReply, code: number, html: string) {
  return reply
    .code(code)
    .header('content-type', 'text/html; charset=utf-8')
    .header('cache-control', 'no-store')
    .header('x-robots-tag', 'noindex')
    .header('referrer-policy', 'no-referrer')
    .header(
      'content-security-policy',
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    )
    .send(html);
}

function problem(lang: Lang, kind: 'notfound' | 'expired' | 'busy', who?: string) {
  const s = DOC_STRINGS[lang];
  if (kind === 'expired') return messageHtml(lang, s.expiredTitle, fillDoc(s.expiredBody, { who: who ?? '' }), FONT_BASE);
  if (kind === 'busy') return messageHtml(lang, s.tooMany, '', FONT_BASE);
  return messageHtml(lang, s.notFoundTitle, s.notFoundBody, FONT_BASE);
}

function techContact(row: Row): string {
  const b = bundleFromRow(getDb(), row);
  return `${b.technician.businessName || b.technician.name} (${b.technician.phone})`;
}

export async function publicRoutes(app: FastifyInstance) {
  // ---- fonts ------------------------------------------------------------
  app.get<{ Params: { file: string } }>('/q-assets/fonts/:file', async (req, reply) => {
    if (!FONT_FILE_RE.test(req.params.file)) return reply.code(404).send();
    const file = path.join(fromRoot('apps/web/public/fonts'), req.params.file);
    return reply
      .header('content-type', 'font/woff2')
      .header('cache-control', 'public, max-age=31536000, immutable')
      .send(await readFile(file));
  });

  // ---- the quote page ---------------------------------------------------
  app.get<{ Params: { token: string }; Querystring: { lang?: string } }>('/q/:token', async (req, reply) => {
    const { token } = req.params;
    const lang0 = pickLang(req.query.lang, 'en');
    if (!enforce(req, reply, limitsFor(req, token, false), () => problem(lang0, 'busy'))) return;

    const found = lookup(token);
    if (found.kind === 'notfound') return page(reply, 404, problem(lang0, 'notfound'));
    const bundle = bundleFromRow(getDb(), found.row);
    const lang = pickLang(req.query.lang, bundle.quote.lang);
    if (found.kind === 'expired') return page(reply, 410, problem(lang, 'expired', techContact(found.row)));

    return page(reply, 200, webHtml(bundle, {
      lang, token, state: stateOf(bundle.quote.status), fontBase: FONT_BASE, locked: bundle.jobCompleted,
    }));
  });

  // ---- the PDF for the customer ----------------------------------------
  app.get<{ Params: { token: string }; Querystring: { lang?: string } }>('/q/:token/pdf', async (req, reply) => {
    const { token } = req.params;
    if (!enforce(req, reply, limitsFor(req, token, false), () => ({ error: 'too_many_requests' }))) return;
    const found = lookup(token);
    if (found.kind !== 'ok') return reply.code(found.kind === 'expired' ? 410 : 404).send({ error: found.kind });
    return sendPdf(reply, bundleFromRow(getDb(), found.row), req.query.lang);
  });

  // ---- Approve / Decline ------------------------------------------------
  const respondSchema = z.object({
    action: z.enum(['approve', 'decline']),
    name: z.string().trim().max(60).optional(),
    lang: z.enum(['en', 'si', 'ta']).optional(),
  });

  app.post<{ Params: { token: string } }>('/q/:token/respond', async (req, reply) => {
    const { token } = req.params;
    if (!enforce(req, reply, limitsFor(req, token, true), () => ({ error: 'too_many_requests' }))) return;

    const found = lookup(token);
    if (found.kind !== 'ok') return reply.code(found.kind === 'expired' ? 410 : 404).send({ error: found.kind });

    const parsed = respondSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' });
    const { action, name } = parsed.data;

    const db = getDb();
    const row = found.row;
    const want = action === 'approve' ? 'approved' : 'declined';

    // A customer may change their answer until the valid-until date (the
    // lookup above already refused expired links) - unless the technician
    // has marked the job completed, which makes an approval final.
    // Repeating the same answer is a harmless no-op (double tap, slow network).
    if (row.status === want) return reply.send({ status: row.status });
    if (row.status === 'approved' || row.status === 'declined') {
      const done = db
        .prepare('SELECT 1 FROM job WHERE quote_id = ? AND technician_id = ? AND deleted_at IS NULL')
        .get(row.id, row.technician_id);
      if (done) return reply.code(409).send({ status: row.status, locked: true });
    }

    const now = Date.now();
    // In one transaction so the quote change and its sync sequence number
    // can never be separated: the technician's phone pulls by sequence.
    db.transaction(() => {
      const seq = nextSeq(db, row.technician_id);
      db.prepare(
        // Changing the answer clears the other one's fields.
        `UPDATE quote SET status = ?, approved_at = ?, approved_name = ?, declined_at = ?,
                updated_at = ?, server_seq = ? WHERE id = ?`,
      ).run(
        want,
        action === 'approve' ? now : null,
        action === 'approve' ? name || null : null,
        action === 'decline' ? now : null,
        now, seq, row.id,
      );
    })();

    return reply.send({ status: want });
  });

  // ---- the technician's own PDF ----------------------------------------
  app.get<{ Params: { id: string }; Querystring: { lang?: string } }>('/api/quotes/:id/pdf', async (req, reply) => {
    const auth = await requireAuth(req);
    if (!auth) return reply.code(401).send({ error: 'unauthorized' });
    const row = getDb()
      .prepare(`SELECT ${QUOTE_COLUMNS} FROM quote WHERE id = ? AND technician_id = ? AND deleted_at IS NULL`)
      .get(req.params.id, auth.id) as Row | undefined;
    // 404 (not 403) for someone else's quote: do not reveal that it exists.
    if (!row) return reply.code(404).send({ error: 'not_found' });
    return sendPdf(reply, bundleFromRow(getDb(), row), req.query.lang);
  });
}

async function sendPdf(reply: FastifyReply, bundle: QuoteBundle, langQ: string | undefined) {
  const lang = pickLang(langQ, bundle.quote.lang);
  try {
    const pdf = await renderQuotePdf(bundle, lang);
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `inline; filename="quote-${bundle.quote.number}.pdf"`)
      .header('cache-control', 'no-store')
      .send(pdf);
  } catch (err) {
    reply.log.error(err, 'pdf render failed');
    return reply.code(503).send({ error: 'pdf_unavailable' });
  }
}
