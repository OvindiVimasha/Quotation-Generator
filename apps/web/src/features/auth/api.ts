import type { Lang, Trade } from '@qg/shared';
import { apiFetch } from '../../sync/api.js';
import { meta } from '../../db/meta.js';
import { clearLocalData } from '../../db/schema.js';

export interface TechnicianProfile {
  id: string;
  name: string;
  businessName: string | null;
  phone: string;
  publicPhone: string | null;
  logoDataUrl: string | null;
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

/**
 * Saves the business details. Needs a connection: the server is the source
 * of truth for the profile because the customer-facing PDF is rendered
 * there. The local copy is updated only after the server accepts it.
 */
export async function saveProfile(input: {
  name: string; businessName: string | null; publicPhone: string | null; logoDataUrl: string | null;
}): Promise<TechnicianProfile> {
  const res = await apiFetch<{ ok: boolean; publicPhone: string | null }>('/profile', {
    method: 'PUT', body: input,
  });
  const current = (await meta.getTechnician()) as unknown as TechnicianProfile;
  const next: TechnicianProfile = {
    ...current, name: input.name.trim(), businessName: input.businessName?.trim() || null,
    publicPhone: res.publicPhone, logoDataUrl: input.logoDataUrl,
  };
  await meta.setTechnician(next as never);
  return next;
}

/** Where customers' links point. Cached so a link can be made offline. */
export async function getPublicOrigin(): Promise<string> {
  try {
    const res = await apiFetch<{ publicOrigin: string }>('/config', { auth: false, timeoutMs: 5000 });
    localStorage.setItem('qg.publicOrigin', res.publicOrigin);
    return res.publicOrigin;
  } catch {
    return localStorage.getItem('qg.publicOrigin') ?? window.location.origin;
  }
}
