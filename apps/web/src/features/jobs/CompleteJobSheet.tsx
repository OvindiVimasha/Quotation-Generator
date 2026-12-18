import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addMonthsISO, todayISO, isISODate } from '@qg/shared';
import { completeJob } from './store';
import {
  suggestFollowUp, createFollowUp, monthsFor, FOLLOW_UP_KINDS, type FollowUpKind,
} from '../due/store';

interface Props {
  technicianId: string;
  trade: 'ac' | 'plumbing' | 'both';
  quoteId: string;
  customerId: string | null;
  onClose: () => void;
}

/**
 * Shown when the technician taps "Mark job completed". It suggests when the
 * customer is next due (AC service: 6 months, as a default), lets the
 * technician change the kind or the date, and creates the job and the
 * reminder together. The reminder can be switched off.
 */
export function CompleteJobSheet({ technicianId, trade, quoteId, customerId, onClose }: Props) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<FollowUpKind>('ac_service');
  const [date, setDate] = useState(addMonthsISO(todayISO(), 6));
  const [remind, setRemind] = useState(customerId !== null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Start from what the job actually was.
  useEffect(() => {
    void suggestFollowUp(quoteId, trade).then((s) => { setKind(s.kind); setDate(s.dueDate); });
  }, [quoteId, trade]);

  /** Changing the kind restarts the date from that kind's usual interval. */
  function pickKind(k: FollowUpKind) {
    setKind(k);
    setDate(addMonthsISO(todayISO(), monthsFor(k)));
  }

  async function confirm() {
    setError(null);
    if (remind && customerId && !isISODate(date)) return setError(t('due.errors.date'));
    if (remind && customerId && date < todayISO()) return setError(t('due.errors.past'));
    setBusy(true);
    try {
      const job = await completeJob(technicianId, quoteId, customerId);
      if (remind && customerId) await createFollowUp(technicianId, customerId, job.id, kind, date);
      onClose();
    } catch {
      setError(t('auth.errors.generic'));
      setBusy(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{t('due.completeTitle')}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={t('common.close')}>✕</button>
        </div>

        {customerId === null ? (
          <p className="muted">{t('due.noCustomer')}</p>
        ) : (
          <>
            <label className="check-row">
              <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} data-testid="remind-toggle" />
              <span>{t('due.remindMe')}</span>
            </label>

            {remind && (
              <>
                <div className="field-label">{t('due.kind')}</div>
                <div className="seg seg-3">
                  {FOLLOW_UP_KINDS.map((k) => (
                    <button key={k} type="button" aria-pressed={kind === k}
                      className={'seg-btn' + (kind === k ? ' is-active' : '')} onClick={() => pickKind(k)}>
                      {t('due.kinds.' + k)}
                    </button>
                  ))}
                </div>
                <label className="field" style={{ marginTop: 'var(--s-3)' }}>
                  <span className="field-label">{t('due.dueOn')}</span>
                  <input className="field-input" type="date" value={date} min={todayISO()}
                    onChange={(e) => setDate(e.target.value)} data-testid="due-date" />
                  <span className="muted small">{t('due.suggested', { months: monthsFor(kind) })}</span>
                </label>
              </>
            )}
          </>
        )}

        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="btn-primary" disabled={busy} onClick={() => void confirm()} data-testid="confirm-complete">
          {t('due.confirm')}
        </button>
      </div>
    </div>
  );
}
