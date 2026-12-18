import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { dueState, todayISO, formatPhoneLocal, formatDateDMY, type Lang, type ServiceDue } from '@qg/shared';
import { db } from '../../db/schema';
import { useAuth } from '../auth/AuthContext';
import {
  loadOpenDue, markReminded, markDone, skipDue, reopenDue, rescheduleDue, reminderUrl, kindLabel,
} from './store';
import '../pricelist/pricelist.css';
import '../quotes/quotes.css';
import './due.css';

const LANGS: [Lang, string][] = [['en', 'English'], ['si', 'සිංහල'], ['ta', 'தமிழ்']];
const LANG_KEY = 'qg.reminderLang';

const isoToDMY = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return formatDateDMY(new Date(y, m - 1, d).getTime());
};

export function DueScreen() {
  const { t, i18n } = useTranslation();
  const { technician } = useAuth();
  const techId = technician!.id;

  const rows = useLiveQuery(() => loadOpenDue(techId), [techId]);
  const customers = useLiveQuery(() => db.customers.where('technicianId').equals(techId).toArray(), [techId]);

  // Which language the REMINDER is written in is the technician's choice,
  // remembered on this phone. It defaults to the language the app is in.
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return saved === 'en' || saved === 'si' || saved === 'ta' ? saved : (i18n.language as Lang);
  });
  const setLang = (l: Lang) => { setLangState(l); localStorage.setItem(LANG_KEY, l); };

  const [undo, setUndo] = useState<{ id: string; text: string; wasReminded: boolean } | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(undoTimer.current), []);
  const [editing, setEditing] = useState<string | null>(null);

  const byId = useMemo(() => new Map((customers ?? []).map((c) => [c.id, c])), [customers]);
  const today = todayISO();

  if (!rows || !customers) return <div className="boot">{t('common.loading')}</div>;

  const who = technician!.businessName || technician!.name;
  const groups = {
    overdue: rows.filter((r) => dueState(r.dueDate, today).kind === 'overdue'),
    soon: rows.filter((r) => dueState(r.dueDate, today).kind === 'soon'),
    later: rows.filter((r) => dueState(r.dueDate, today).kind === 'later'),
  };

  function remind(r: ServiceDue) {
    const c = byId.get(r.customerId);
    const url = reminderUrl({
      lang, phone: c?.phone ?? null, customerName: c?.name ?? '', who, kind: r.kind, dueDate: r.dueDate,
    });
    // Open WhatsApp straight from the tap, then record it.
    window.open(url, '_blank', 'noopener');
    void markReminded(r.id);
  }

  function finish(r: ServiceDue, action: 'done' | 'skip') {
    const wasReminded = r.status === 'reminded';
    void (action === 'done' ? markDone(r.id) : skipDue(r.id));
    setUndo({ id: r.id, wasReminded, text: t(action === 'done' ? 'due.markedDone' : 'due.markedSkipped') });
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), 8000);
  }

  function badge(r: ServiceDue) {
    const s = dueState(r.dueDate, today);
    if (s.kind === 'overdue') return <span className="due-badge is-overdue" data-testid="badge-overdue">⚠ {t('due.overdueBy', { count: -s.days })}</span>;
    if (s.kind === 'soon') {
      return <span className="due-badge is-soon" data-testid="badge-soon">{s.days === 0 ? t('due.today') : t('due.inDays', { count: s.days })}</span>;
    }
    return <span className="due-badge">{t('due.inDays', { count: s.days })}</span>;
  }

  function card(r: ServiceDue) {
    const c = byId.get(r.customerId);
    return (
      <li key={r.id} className={'due-card due-' + dueState(r.dueDate, today).kind} data-testid="due-card">
        <div className="due-top">
          <strong className="due-name">{c?.name ?? '—'}</strong>
          {badge(r)}
        </div>
        <div className="muted small">
          {kindLabel(r.kind, i18n.language as Lang)} · {isoToDMY(r.dueDate)}
          {c?.phone ? ` · ${formatPhoneLocal(c.phone)}` : ''}
        </div>
        {r.status === 'reminded' && r.lastRemindedAt && (
          <div className="due-reminded small" data-testid="reminded">✓ {t('due.remindedOn', { date: formatDateDMY(r.lastRemindedAt) })}</div>
        )}
        <button className="btn-primary" onClick={() => remind(r)} data-testid="remind">
          {r.status === 'reminded' ? t('due.remindAgain') : t('due.remind')}
        </button>
        {!c?.phone && <div className="muted small">{t('share.noPhone')}</div>}
        <div className="due-row-actions">
          <button className="btn-secondary" onClick={() => finish(r, 'done')} data-testid="done">{t('due.done')}</button>
          <button className="btn-secondary" onClick={() => setEditing(editing === r.id ? null : r.id)}>{t('due.changeDate')}</button>
          <button className="btn-secondary" onClick={() => finish(r, 'skip')}>{t('due.skip')}</button>
        </div>
        {editing === r.id && (
          <input className="field-input" type="date" defaultValue={r.dueDate} aria-label={t('due.dueOn')}
            data-testid="reschedule"
            // Closes once a date is chosen - NOT on blur: unmounting on blur shifts
            // the layout under a finger that is tapping another button.
            onChange={(e) => { if (e.target.value) { void rescheduleDue(r.id, e.target.value); setEditing(null); } }}
            autoFocus />
        )}
      </li>
    );
  }

  const section = (key: 'overdue' | 'soon' | 'later', list: ServiceDue[]) =>
    list.length > 0 && (
      <section aria-labelledby={'due-' + key} data-testid={'group-' + key}>
        <h2 id={'due-' + key} className={'due-h due-h-' + key}>{t('due.group.' + key)} ({list.length})</h2>
        <ul className="due-list">{list.map(card)}</ul>
      </section>
    );

  return (
    <>
      <h1>{t('nav.serviceDue')}</h1>

      <section className="card">
        <div className="field-label">{t('due.reminderLang')}</div>
        <div className="seg seg-3">
          {LANGS.map(([l, label]) => (
            <button key={l} type="button" aria-pressed={lang === l}
              className={'seg-btn' + (lang === l ? ' is-active' : '')} onClick={() => setLang(l)}>
              {label}
            </button>
          ))}
        </div>
      </section>

      {rows.length === 0 ? (
        <section className="card" data-testid="due-empty">
          <h2>{t('due.empty.title')}</h2>
          <p className="muted">{t('due.empty.body')}</p>
        </section>
      ) : (
        <>
          {section('overdue', groups.overdue)}
          {section('soon', groups.soon)}
          {section('later', groups.later)}
        </>
      )}

      {undo && (
        <div className="snackbar" role="status" data-testid="snackbar">
          <span>{undo.text}</span>
          <button onClick={() => { void reopenDue(undo.id, undo.wasReminded); setUndo(null); }}>{t('share.jobUndo')}</button>
        </div>
      )}
    </>
  );
}
