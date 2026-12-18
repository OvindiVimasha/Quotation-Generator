import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { env, isProd } from './lib/env.js';
import { getDb, closeDb } from './db/index.js';
import { authRoutes } from './routes/auth.js';
import { syncRoutes } from './routes/sync.js';
import { profileRoutes } from './routes/profile.js';
import { publicRoutes } from './routes/public.js';
import { closePdfBrowser } from './pdf/render.js';

const app = Fastify({
  logger: isProd
    ? { level: 'info' }
    : { level: 'info', transport: undefined },
  // Logos arrive as data URLs inside a sync push.
  bodyLimit: 8 * 1024 * 1024,
  // Behind Caddy: believe the last N proxy hops only, so rate limits see the real client IP
  // and a caller cannot invent one with their own X-Forwarded-For header.
  trustProxy: (_address: string, hop: number) => hop < env.trustProxyHops,
});

await app.register(cors, {
  origin: isProd ? [env.publicOrigin] : true,
  credentials: true,
});

/**
 * A global backstop. Individual routes tighten this: login and register set
 * their own much lower limits, and the public quote links (milestone 5) get
 * their own from PUBLIC_LINK_RATE in @qg/shared.
 */
await app.register(rateLimit, {
  global: true,
  max: 300,
  timeWindow: '1 minute',
});

app.get('/api/health', async () => ({
  ok: true,
  version: '0.1.0',
  time: new Date().toISOString(),
}));

await app.register(authRoutes);
await app.register(syncRoutes);
await app.register(profileRoutes);
await app.register(publicRoutes);

// Open (and migrate) the database before accepting traffic, so a schema
// problem is a startup failure rather than a 500 on the first request.
getDb();

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  await app.close();
  await closePdfBrowser();
  closeDb();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: env.port, host: env.host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
