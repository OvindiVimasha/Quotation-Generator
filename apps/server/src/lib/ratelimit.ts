/**
 * A small in-memory sliding-window rate limiter for the PUBLIC quote links.
 *
 * Why not @fastify/rate-limit? That allows one key per route, and the public
 * links need several limits at once (per token, per IP across all tokens,
 * and a tighter one on approve/decline). In memory is fine for one process
 * on one small VPS; a restart simply forgets the counters.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';

const hits = new Map<string, number[]>();

export interface Limit {
  key: string;
  windowMs: number;
  max: number;
}

/** Records one hit. Returns 0 if allowed, else ms until a slot frees up. */
function hit(limit: Limit, now: number): number {
  const cutoff = now - limit.windowMs;
  const arr = (hits.get(limit.key) ?? []).filter((t) => t > cutoff);
  if (arr.length >= limit.max) {
    hits.set(limit.key, arr);
    return Math.max(1, arr[0]! + limit.windowMs - now);
  }
  arr.push(now);
  hits.set(limit.key, arr);
  return 0;
}

/**
 * Applies every limit. Returns true if the request may proceed; otherwise it
 * has already sent a 429 with Retry-After. All limits are charged even when
 * one fails, so a flood against one token still burns the IP budget.
 */
export function enforce(
  req: FastifyRequest,
  reply: FastifyReply,
  limits: Limit[],
  onBlocked: (retryAfterS: number) => unknown,
): boolean {
  const now = Date.now();
  let worst = 0;
  for (const l of limits) worst = Math.max(worst, hit(l, now));
  if (worst === 0) return true;
  const retry = Math.ceil(worst / 1000);
  void reply.code(429).header('Retry-After', String(retry)).send(onBlocked(retry));
  return false;
}

// Forget old keys so the map cannot grow without bound.
setInterval(() => {
  const cutoff = Date.now() - 3_600_000;
  for (const [k, arr] of hits) {
    if (!arr.length || arr[arr.length - 1]! < cutoff) hits.delete(k);
  }
}, 60_000).unref();

/** Test hook. */
export function resetRateLimits(): void {
  hits.clear();
}
