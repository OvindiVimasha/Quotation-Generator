/**
 * The phone stores camelCase (matching the shared TypeScript types); the
 * server stores snake_case (matching SQL convention). One generic
 * conversion keeps both sides idiomatic without 90 lines of field mapping.
 *
 * Safe here because every field name is plain words - no acronyms or
 * digits that could convert ambiguously.
 */

export function snakeKey(camel: string): string {
  return camel.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
}

export function camelKey(snake: string): string {
  return snake.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

/** Local row -> wire row. Drops local-only fields (those starting with _). */
export function toWire(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith('_')) continue;
    out[snakeKey(k)] = typeof v === 'boolean' ? (v ? 1 : 0) : v;
  }
  return out;
}

/**
 * Wire row -> local row. `technician_id` and `server_seq` are server
 * bookkeeping; technicianId is kept because rows are scoped by it locally,
 * server_seq is not needed once the cursor is stored.
 */
export function fromWire(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'server_seq') continue;
    out[camelKey(k)] = v;
  }
  // Fields the local type declares as boolean.
  if ('active' in out) out['active'] = Boolean(out['active']);
  return out;
}
