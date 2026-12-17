import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatRs } from '@qg/shared';
import { AppShell } from './AppShell';
import { LanguagePicker } from './LanguagePicker';
import { AuthProvider, useAuth } from '../features/auth/AuthContext';
import { LoginScreen } from '../features/auth/LoginScreen';
import { PriceListScreen } from '../features/pricelist/PriceListScreen';
import { startAutoSync, subscribeSync, trySync, type SyncState } from '../sync/engine';
import './app.css';

export function App() {
  return (
    <AuthProvider>
      <Routed />
    </AuthProvider>
  );
}

/**
 * Milestone 2 has two screens: logged out and logged in. Real routing
 * arrives with the quote builder in milestone 4.
 */
function Routed() {
  const { technician, ready } = useAuth();
  const { t } = useTranslation();

  if (!ready) return <div className="boot">{t('common.loading')}</div>;
  if (!technician) return <LoginScreen />;
  return (
    <BrowserRouter>
      <AppShell withNav>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/prices" element={<PriceListScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}

function Home() {
  const { t } = useTranslation();
  const { technician, logout } = useAuth();
  const [sync, setSync] = useState<SyncState | null>(null);

  // Auto-sync only runs while signed in: on start, when the connection
  // comes back, and every two minutes.
  useEffect(() => subscribeSync(setSync), []);
  useEffect(() => startAutoSync(), []);

  const quota = sync?.quota;
  const planLimited = technician?.plan === 'free' && quota?.limit != null;

  return (
    <>
      <h1>{t('home.greeting')}, {technician?.name}</h1>
      <p className="muted small">{technician?.businessName ?? t('app.tagline')}</p>

      <section className="card">
        <h2>{t('sync.synced')}</h2>
        <div className="row">
          <span className="muted small">
            {sync?.status === 'syncing' && t('sync.syncing')}
            {sync?.status === 'offline' && t('sync.offline')}
            {sync?.status === 'idle' && (
              sync.pendingCount > 0
                ? t('sync.pending', { count: sync.pendingCount })
                : t('sync.synced')
            )}
            {sync?.status === 'error' && t('auth.errors.generic')}
          </span>
          <button className="lang-btn" onClick={() => void trySync()}>
            {t('sync.pushNow')}
          </button>
        </div>
        {sync?.lastSyncAt && (
          <p className="muted small" style={{ marginTop: 'var(--s-2)' }}>
            {new Date(sync.lastSyncAt).toLocaleTimeString()}
          </p>
        )}
      </section>

      {planLimited && (
        <section className="card">
          <h2>{t('money.total')}</h2>
          <div className="total tnum">{formatRs(0)}</div>
          <p className="muted small">
            {t('sync.quota', { used: quota?.used ?? 0, limit: quota?.limit ?? 5 })}
          </p>
          {(quota?.used ?? 0) >= (quota?.limit ?? 5) && (
            <span className="badge-due">{t('sync.rejectedPlanLimit')}</span>
          )}
        </section>
      )}

      <section className="card">
        <h2>{t('settings.language')}</h2>
        <LanguagePicker />
      </section>

      <section className="card">
        <p className="muted small">{t('home.loggedInAs')} {technician?.phone}</p>
        <button className="lang-btn" onClick={() => void logout()}>
          {t('home.logout')}
        </button>
      </section>
    </>
  );
}
