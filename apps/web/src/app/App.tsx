import { useTranslation } from 'react-i18next';
import { AppShell } from './AppShell';
import { LanguagePicker } from './LanguagePicker';
import { formatRs } from '@qg/shared';
import './app.css';

/**
 * Milestone 1 placeholder screen. It exists to prove the shell works end to
 * end: fonts, tokens, language switching, offline state and installability.
 * Milestone 2 replaces this with the real routes.
 */
export function App() {
  const { t } = useTranslation();

  return (
    <AppShell>
      <h1>{t('home.greeting')}</h1>
      <p className="muted">{t('app.tagline')}</p>

      <section className="card">
        <h2>{t('settings.language')}</h2>
        <p className="muted small">{t('settings.languageHint')}</p>
        <LanguagePicker />
      </section>

      <section className="card">
        <h2>{t('money.total')}</h2>
        {/* Shows the money formatter and tabular figures working. */}
        <div className="total tnum">{formatRs(1910000)}</div>
        <div className="row muted small">
          <span>{t('money.subtotal')}</span>
          <span className="tnum">{formatRs(2010000)}</span>
        </div>
        <div className="row muted small">
          <span>{t('money.discount')}</span>
          <span className="tnum">-{formatRs(100000)}</span>
        </div>
      </section>

      <section className="card">
        <span className="badge-due">{t('nav.serviceDue')}</span>
        <p className="muted small" style={{ marginTop: 'var(--s-3)' }}>
          {t('home.setupNote')}
        </p>
      </section>
    </AppShell>
  );
}
