import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useOnline } from '../lib/useOnline';
import { useInstallPrompt } from '../lib/useInstallPrompt';
import { BottomNav } from './BottomNav';

/**
 * The frame every screen sits in: title bar, offline banner, content area
 * and (from milestone 2) the bottom navigation.
 */
export function AppShell({ children, withNav = false }: { children: ReactNode; withNav?: boolean }) {
  const { t } = useTranslation();
  const online = useOnline();
  const { canInstall, promptInstall } = useInstallPrompt();
  // The quote builder is a focused flow with its own total bar and Back
  // button, so the tab bar steps aside there.
  const inBuilder = useLocation().pathname.startsWith('/quotes/');

  return (
    <div className="shell">
      <header className="shell-header">
        <span className="shell-title">{t('app.name')}</span>
        {canInstall && (
          <button className="btn-install" onClick={promptInstall}>
            {t('install.prompt')}
          </button>
        )}
      </header>

      {/* Offline is a normal state here, not an error: say what happened to
          the technician's data rather than warning them. */}
      {!online && (
        <div className="offline-banner" role="status">
          {t('sync.offline')}
        </div>
      )}

      <main className="shell-main">{children}</main>
      {withNav && !inBuilder && <BottomNav />}
    </div>
  );
}
