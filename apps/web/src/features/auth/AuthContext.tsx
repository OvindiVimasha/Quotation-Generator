import {
  createContext, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { meta } from '../../db/meta.js';
import { setLang } from '../../i18n/index.js';
import * as authApi from './api.js';
import type { TechnicianProfile } from './api.js';

interface AuthValue {
  technician: TechnicianProfile | null;
  /** Undefined while we are still reading the local database on boot. */
  ready: boolean;
  login: (phone: string, pin: string) => Promise<void>;
  register: (input: Parameters<typeof authApi.register>[0]) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (input: Parameters<typeof authApi.saveProfile>[0]) => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [technician, setTechnician] = useState<TechnicianProfile | null>(null);
  const [ready, setReady] = useState(false);

  // The session is restored from IndexedDB, not the network, so the app
  // opens logged in with no signal at all.
  useEffect(() => {
    void (async () => {
      const saved = await meta.getTechnician();
      if (saved) {
        setTechnician(saved as unknown as TechnicianProfile);
        // Deliberately NOT calling setLang here: the language the person last
        // picked on this phone (kept in localStorage) must survive a restart.
        // The account's language is only applied at login / register.
      }
      setReady(true);
    })();
  }, []);

  // The sync engine fires this when the server rejects our token, which
  // happens after an admin PIN reset.
  useEffect(() => {
    const onUnauthorized = () => {
      void authApi.logout().then(() => setTechnician(null));
    };
    window.addEventListener('qg:unauthorized', onUnauthorized);
    return () => window.removeEventListener('qg:unauthorized', onUnauthorized);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      technician,
      ready,
      login: async (phone, pin) => {
        const t = await authApi.login(phone, pin);
        setTechnician(t);
        await setLang(t.lang);
      },
      register: async (input) => {
        const t = await authApi.register(input);
        setTechnician(t);
        await setLang(t.lang);
      },
      updateProfile: async (input) => {
        setTechnician(await authApi.saveProfile(input));
      },
      logout: async () => {
        await authApi.logout();
        setTechnician(null);
      },
    }),
    [technician, ready],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
