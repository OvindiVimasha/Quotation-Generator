import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, Navigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from './AppShell';
import { DueScreen } from '../features/due/DueScreen';
import { CustomerListScreen, CustomerDetailScreen } from '../features/customers/CustomerScreens';
import { ProfileCard } from '../features/settings/ProfileCard';
import { LanguagePicker } from './LanguagePicker';
import { AuthProvider, useAuth } from '../features/auth/AuthContext';
import { LoginScreen } from '../features/auth/LoginScreen';
import { PriceListScreen } from '../features/pricelist/PriceListScreen';
import { QuoteListScreen } from '../features/quotes/QuoteListScreen';
import { QuoteBuilder } from '../features/quotes/QuoteBuilder';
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
/**
 * One builder per quote. Without the key, moving from one quote straight to
 * another (e.g. after "Create revised copy") would reuse the old screen's
 * state - and editing the copy would overwrite the original.
 */
function BuilderRoute() {
  const { id } = useParams<{ id: string }>();
  return <QuoteBuilder key={id ?? 'new'} />;
}

function Routed() {
  const { technician, ready } = useAuth();
  const { t } = useTranslation();

  if (!ready) return <div className="boot">{t('common.loading')}</div>;
  if (!technician) return <LoginScreen />;
  return (
    <BrowserRouter>
      <SyncRunner />
      <AppShell withNav>
        <Routes>
          <Route path="/" element={<QuoteListScreen />} />
          <Route path="/quotes/new" element={<BuilderRoute />} />
          <Route path="/quotes/:id" element={<BuilderRoute />} />
          <Route path="/due" element={<DueScreen />} />
          <Route path="/customers" element={<CustomerListScreen />} />
          <Route path="/customers/:id" element={<CustomerDetailScreen />} />
          <Route path="/settings" element={<Home />} />
          <Route path="/prices" element={<PriceListScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}

/**
 * Keeps the phone and server in step for as long as someone is signed in,
 * on EVERY screen: on start, the moment a connection comes back, and every
 * two minutes. (It used to live on the settings screen, which meant a quote
 * made offline waited until someone happened to open settings.)
 */
function SyncRunner() {
  useEffect(() => startAutoSync(), []);
  return null;
}

function Home() {
  const { t } = useTranslation();
  const { technician, logout } = useAuth();
  const [sync, setSync] = useState<SyncState | null>(null);

  useEffect(() => subscribeSync(setSync), []);

  return (
    <>
      <h1>{t('settings.title')}</h1>
      <p>{t('home.greeting')}, {technician?.name}</p>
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

      <ProfileCard />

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
