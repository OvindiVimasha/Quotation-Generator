import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { formatRs } from '@qg/shared';
import { useAuth } from '../auth/AuthContext';
import { loadCustomers } from '../customers/store';
import { loadQuotes, getQuota } from './store';
import './quotes.css';
import '../pricelist/pricelist.css';

/**
 * "31/12/2026". Numeric on purpose: month names depend on the device having
 * Sinhala/Tamil date data (many cheap phones do not), and day/month/year
 * reads the same to everyone here.
 */
export function formatDate(ms: number, _lang?: string): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function QuoteListScreen() {
  const { t, i18n } = useTranslation();
  const { technician } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const techId = technician!.id;

  const quotes = useLiveQuery(() => loadQuotes(techId), [techId]);
  const customers = useLiveQuery(() => loadCustomers(techId), [techId]);
  const quota = useLiveQuery(() => getQuota(techId, technician!.plan), [techId, technician!.plan]);

  const savedNumber = (location.state as { saved?: string } | null)?.saved;
  const [showSaved, setShowSaved] = useState(true);

  if (!quotes || !customers || !quota) return <div className="boot">{t('common.loading')}</div>;

  const nameOf = new Map(customers.map((c) => [c.id, c.name]));
  const now = Date.now();

  return (
    <>
      <h1>{t('nav.quotes')}</h1>

      {quota.limit !== null && (
        <div className={'usage' + (quota.blocked ? ' is-full' : '')}>
          <span>{t('quotes.usage', { used: quota.used, limit: quota.limit })}</span>
          <div className="usage-bar" aria-hidden>
            <div style={{ width: `${Math.min(100, (quota.used / quota.limit) * 100)}%` }} />
          </div>
        </div>
      )}

      {savedNumber && showSaved && (
        <div className="notice" role="status" onClick={() => setShowSaved(false)}>
          {t('quotes.builder.saved', { number: savedNumber })}
        </div>
      )}

      {quotes.length === 0 ? (
        <section className="card">
          <h2>{t('quotes.empty.title')}</h2>
          <p className="muted">{t('quotes.empty.body')}</p>
        </section>
      ) : (
        <ul className="quote-list">
          {quotes.map((q) => {
            // Expiry is DERIVED from the date, never written: a quote that
            // nobody opens again must still read as expired.
            const expired = (q.status === 'draft' || q.status === 'sent') && q.validUntil < now;
            const status = expired ? 'expired' : q.status;
            return (
              <li key={q.id}>
                <button className="quote-row" onClick={() => navigate(`/quotes/${q.id}`)}>
                  <div className="quote-row-top">
                    <span className="quote-number tnum">{q.number}</span>
                    <span className={'status status-' + status}>{t('quotes.status.' + status)}</span>
                  </div>
                  <div className="quote-row-mid">
                    <span className="quote-customer">
                      {q.customerId ? nameOf.get(q.customerId) ?? '—' : t('quotes.noCustomer')}
                    </span>
                    <strong className="tnum">{formatRs(q.totalCents)}</strong>
                  </div>
                  <div className="quote-row-bot muted small">
                    <span>{t('quotes.validUntil', { date: formatDate(q.validUntil, i18n.language) })}</span>
                    {q._rejected === 'plan_limit' ? (
                      <span className="sync-flag is-bad">{t('quotes.rejectedShort')}</span>
                    ) : q._dirty === 1 ? (
                      <span className="sync-flag">{t('quotes.waitingSync')}</span>
                    ) : null}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <button className="fab fab-wide" onClick={() => navigate('/quotes/new')}>
        + {t('quotes.new')}
      </button>
    </>
  );
}
