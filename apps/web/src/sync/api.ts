import { meta } from '../db/meta.js';

/** Thrown when the server rejects our token - the UI logs out on this. */
export class UnauthorizedError extends Error {
  constructor() {
    super('unauthorized');
    this.name = 'UnauthorizedError';
  }
}

/** Thrown when the request never reached the server (offline, DNS, etc). */
export class OfflineError extends Error {
  constructor(cause?: unknown) {
    super('offline');
    this.name = 'OfflineError';
    this.cause = cause;
  }
}

const BASE = '/api';

export async function apiFetch<T>(
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean; timeoutMs?: number } = {},
): Promise<T> {
  const { method = 'GET', body, auth = true, timeoutMs = 20_000 } = opts;

  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (auth) {
    const token = await meta.getToken();
    if (token) headers['authorization'] = `Bearer ${token}`;
  }

  // A phone on a dying signal can hang a fetch indefinitely; a timeout
  // turns that into a normal "still offline" state instead of a stuck UI.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    throw new OfflineError(err);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 401) throw new UnauthorizedError();

  const json = (await res.json().catch(() => null)) as T | null;

  if (!res.ok) {
    const detail = (json as { error?: string } | null)?.error ?? `http_${res.status}`;
    throw Object.assign(new Error(detail), { status: res.status, body: json });
  }

  return json as T;
}
