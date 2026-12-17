import type { Lang, Trade } from '@qg/shared';
import { apiFetch } from '../../sync/api.js';
import { meta } from '../../db/meta.js';
import { clearLocalData } from '../../db/schema.js';

export interface TechnicianProfile {
  id: string;
  name: string;
  businessName: string | null;
  phone: string;
  plan: 'free' | 'pro';
  lang: Lang;
  trade: Trade;
}

interface AuthResponse {
  token: string;
  technician: TechnicianProfile;
}

export async function register(input: {
  phone: string; pin: string; name: string;
  businessName?: string; lang: Lang; trade: Trade;
}): Promise<TechnicianProfile> {
  const res = await apiFetch<AuthResponse>('/auth/register', {
    method: 'POST', body: input, auth: false,
  });
  await afterLogin(res);
  return res.technician;
}

export async function login(phone: string, pin: string): Promise<TechnicianProfile> {
  const res = await apiFetch<AuthResponse>('/auth/login', {
    method: 'POST', body: { phone, pin }, auth: false,
  });
  await afterLogin(res);
  return res.technician;
}

/**
 * If a DIFFERENT technician logs in on this phone, wipe the local database
 * first. Otherwise the previous person's price list and customers would be
 * visible, and their dirty rows would be pushed into the new account.
 */
async function afterLogin(res: AuthResponse): Promise<void> {
  const previous = await meta.getTechnician();
  if (previous && previous.id !== res.technician.id) {
    await clearLocalData();
  }
  await meta.setToken(res.token);
  await meta.setTechnician(res.technician as never);
}

export async function logout(): Promise<void> {
  await meta.clearAuth();
}

export async function fetchMe(): Promise<TechnicianProfile> {
  const res = await apiFetch<{ technician: TechnicianProfile }>('/auth/me');
  return res.technician;
}
