import { db } from './schema.js';
import { deviceCode as newDeviceCode, type Technician } from '@qg/shared';

/**
 * Typed access to the key/value store. The auth token lives here rather
 * than in localStorage so that everything the app needs is in one place
 * and clearing it is a single transaction.
 */
const KEYS = {
  token: 'auth.token',
  technician: 'auth.technician',
  cursor: 'sync.cursor',
  deviceCode: 'sync.deviceCode',
  lastSyncAt: 'sync.lastSyncAt',
  quota: 'plan.quota',
} as const;

async function get<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

async function set(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

export const meta = {
  getToken: () => get<string>(KEYS.token),
  setToken: (t: string) => set(KEYS.token, t),

  getTechnician: () => get<Technician>(KEYS.technician),
  setTechnician: (t: Technician) => set(KEYS.technician, t),

  getCursor: async () => (await get<number>(KEYS.cursor)) ?? 0,
  setCursor: (c: number) => set(KEYS.cursor, c),

  getLastSyncAt: () => get<number>(KEYS.lastSyncAt),
  setLastSyncAt: (t: number) => set(KEYS.lastSyncAt, t),

  getQuota: () => get<{ used: number; limit: number | null }>(KEYS.quota),
  setQuota: (q: { used: number; limit: number | null }) => set(KEYS.quota, q),

  /**
   * This install's device code, drawn once and kept forever. It is the
   * middle segment of every quote number this phone creates, which is what
   * stops two offline devices producing the same number.
   */
  async getDeviceCode(): Promise<string> {
    const existing = await get<string>(KEYS.deviceCode);
    if (existing) return existing;
    const code = newDeviceCode();
    await set(KEYS.deviceCode, code);
    return code;
  },

  /** The server reassigns the code if another device already holds it. */
  setDeviceCode: (c: string) => set(KEYS.deviceCode, c),

  async clearAuth(): Promise<void> {
    await db.meta.bulkDelete([KEYS.token, KEYS.technician]);
  },
};
