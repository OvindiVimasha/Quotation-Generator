/**
 * Tiny .env loader - no dependency needed to read six values.
 * Real environment variables always win over the file.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fromRoot } from './paths.js';

// Always the repo root's .env, whatever directory the command was run from.
const envFile = fromRoot('.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    // Strip optional surrounding quotes.
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

function required(name: string, devDefault?: string): string {
  const v = process.env[name];
  if (v) return v;
  if (devDefault !== undefined && process.env['NODE_ENV'] !== 'production') {
    return devDefault;
  }
  throw new Error(
    `Missing required environment variable ${name}. ` +
      `Copy .env.example to .env and fill it in.`,
  );
}

export const env = {
  nodeEnv: process.env['NODE_ENV'] ?? 'development',
  port: Number(process.env['PORT'] ?? 8080),
  host: process.env['HOST'] ?? '0.0.0.0',
  dbPath: process.env['DB_PATH'] ?? 'data/app.db',
  /** Signs access tokens. In production this MUST be set and kept secret. */
  jwtSecret: required('JWT_SECRET', 'dev-only-insecure-secret-change-me'),
  /** Public origin, used to build the customer's quote link. */
  publicOrigin: process.env['PUBLIC_ORIGIN'] ?? 'http://localhost:5173',
  /**
   * New accounts allowed per hour from one IP. Leave at 5 in production; the
   * automated tests make dozens of accounts and set REGISTER_RATE_MAX=1000.
   */
  /**
   * How many reverse proxies sit in front of Node (Caddy = 1). The client's
   * IP is taken from X-Forwarded-For counting from the RIGHT by this many
   * hops, so a caller cannot dodge the per-IP limits on the public quote
   * links by sending their own X-Forwarded-For. Keep Node's port closed to
   * the internet so nothing can reach it except through the proxy.
   */
  trustProxyHops: Number(process.env['TRUST_PROXY_HOPS'] ?? 1),
  registerRateMax: Number(process.env['REGISTER_RATE_MAX'] ?? 5),
} as const;

export const isProd = env.nodeEnv === 'production';
