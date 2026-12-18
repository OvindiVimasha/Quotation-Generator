import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  DOC_STRINGS, formatDateDMY, formatQtyMilli, formatRupees, formatRs,
  type Customer, type Lang,
} from '@qg/shared';
import { db } from '../../db/schema';
import { patchLocal } from '../../db/repo';
import { meta } from '../../db/meta';
import { useAuth } from '../auth/AuthContext';
import { getPublicOrigin } from '../auth/api';
import { trySync } from '../../sync/engine';
import { publicLink, whatsappUrl } from './share';
import { createRevisedCopy, reopenQuote, loadRevisionLinks, PlanLimitError } from './store';
import { loadJobForQuote, undoJob } from '../jobs/store';
import { CompleteJobSheet } from '../jobs/CompleteJobSheet';
import { kindLabel } from '../due/store';

const LANGS: [Lang, string][] = [['en', 'English'], ['si', 'සිංහල'], ['ta', 'தமிழ்']];

interface Props {
  quoteId: string;
  customer: Customer | undefined;
  /** True while an autosave is pending or running. */
  busy: boolean;
}

/**
 * Everything that happens after the quote is built: language, PDF, print,
 * WhatsApp, and the customer's answer.
 */
export function SharePanel({ quoteId, customer, busy }: Props) {
  const { t, i18n } = useTranslation();
  const { technician } = useAuth();
  const navigate = useNavigate();
  const quote = useLiveQuery(() => db.quotes.get(quoteId), [quoteId]);
  const lines = useLiveQuery(
    () => db.quoteLines.where('quoteId').equals(quoteId).filter((l) => l.deletedAt === null).sortBy('sortIndex'),
    [quoteId],
  );
  const job = useLiveQuery(() => loadJobForQuote(quoteId), [quoteId]);
  const links = useLiveQuery(() => loadRevisionLinks(technician?.id ?? '', quoteId), [quoteId, technician?.id]);
  const dueForJob = useLiveQuery(
    async () => (job ? (await db.serviceDues.filter((d) => d.jobId === job.id && d.deletedAt == null).toArray())[0] : undefined),
    [job?.id],
  );
  const [completing, setCompleting] = useState(false);
  const [lang, setLang] = useState<Lang | null>(null);
  const [origin, setOrigin] = useState(() => localStorage.getItem('qg.publicOrigin') ?? window.location.origin);
  const [note, setNote] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => { void getPublicOrigin().then(setOrigin); }, []);
  if (!quote || !lines || !technician) return null;

  const msgLang: Lang = lang ?? quote.lang;
  const synced = quote._dirty === 0 && !quote._rejected;
  const rejected = !!quote._rejected;
  const expired = quote.validUntil < Date.now();
  const link = publicLink(origin, quote.publicToken, msgLang);
  const who = technician.businessName || technician.name;
  const flash = (text: string) => { setNote(text); setTimeout(() => setNote(null), 2500); };

  async function syncNow() {
    setSyncing(true);
    try { await trySync(); } finally { setSyncing(false); }
  }

  async function downloadPdf() {
    setPdfBusy(true);
    setNote(null);
    try {
      const token = await meta.getToken();
      const res = await fetch(`/api/quotes/${quoteId}/pdf?lang=${msgLang}`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `quote-${quote!.number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setNote(t('share.pdfFailed'));
    } finally {
      setPdfBusy(false);
    }
  }

  async function send() {
    const url = whatsappUrl({
      phone: customer?.phone ?? quote!.customerPhone ?? null, lang: msgLang,
      customerName: quote!.customerName ?? customer?.name ?? null,
      number: quote!.number, who, totalCents: quote!.totalCents, link,
    });
    // Open WhatsApp straight from the tap (browsers block it otherwise),
    // THEN record that it was sent.
    window.open(url, '_blank', 'noopener');
    if (quote!.status === 'draft') {
      await patchLocal('quotes', quoteId, { status: 'sent', sentAt: Date.now(), lang: msgLang });
      void trySync();
    }
  }

  async function revise() {
    try {
      const copy = await createRevisedCopy(technician!.id, technician!.plan, quoteId);
      navigate(`/quotes/${copy.id}`);
    } catch (e) {
      setNote(e instanceof PlanLimitError ? t('quotes.limit.title') + '. ' + t('quotes.limit.body', { limit: 5 }) : t('auth.errors.generic'));
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      flash(t('share.copied'));
    } catch {
      window.prompt(t('share.copyLink'), link);
    }
  }

  const answered =
    quote.status === 'approved'
      ? quote.approvedName
        ? t('share.approvedBy', { name: quote.approvedName, date: formatDateDMY(quote.approvedAt ?? Date.now()) })
        : t('share.approvedOn', { date: formatDateDMY(quote.approvedAt ?? Date.now()) })
      : quote.status === 'declined'
        ? t('share.declinedOn', { date: formatDateDMY(quote.declinedAt ?? Date.now()) })
        : null;

  return (
    <section className="card share" aria-labelledby="share-h">
      <h2 id="share-h">{t('share.title')}</h2>

      {answered && (
        <div className={'result-note ' + (quote.status === 'approved' ? 'is-ok' : 'is-no')} role="status">
          {answered}
        </div>
      )}
      {!answered && quote.status === 'sent' && quote.sentAt && (
        <div className="muted small">{t('share.sentOn', { date: formatDateDMY(quote.sentAt) })}</div>
      )}
      {expired && quote.status !== 'approved' && <div className="form-error">{t('share.expired')}</div>}

      {(links?.from || (links?.copies.length ?? 0) > 0) && (
        <div className="muted small revision-links">
          {links?.from && <div>{t('share.revisedFrom')} <Link to={`/quotes/${links.from.id}`}>{links.from.number}</Link></div>}
          {links?.copies.map((c) => (
            <div key={c.id}>{t('share.revisedAs')} <Link to={`/quotes/${c.id}`}>{c.number}</Link></div>
          ))}
        </div>
      )}

      <div className="field-label" style={{ marginTop: 'var(--s-3)' }}>{t('share.language')}</div>
      <div className="seg seg-3">
        {LANGS.map(([l, label]) => (
          <button key={l} type="button" aria-pressed={msgLang === l}
            className={'seg-btn' + (msgLang === l ? ' is-active' : '')} onClick={() => setLang(l)}>
            {label}
          </button>
        ))}
      </div>

      {/* ---- not synced yet ---- */}
      {!synced && (
        <div className="notice notice-amber" role="status" data-testid="not-synced">
          <strong>{rejected ? t('quotes.rejectedShort') : t('share.notSynced')}</strong>
          <p>{rejected ? t('share.rejectedBody') : t('share.notSyncedBody')}</p>
          {!rejected && (
            <button className="btn-secondary" disabled={syncing || busy} onClick={() => void syncNow()}>
              {syncing ? t('share.syncing') : t('share.syncNow')}
            </button>
          )}
        </div>
      )}

      <div className="share-actions">
        <button className="btn-primary" disabled={busy || rejected} onClick={() => void send()} data-testid="send">
          {quote.status === 'draft' ? t('share.send') : t('share.sendAgain')}
        </button>
        {!customer?.phone && <div className="muted small">{t('share.noPhone')}</div>}
        {!synced && !rejected && <div className="muted small">{t('share.linkWarn')}</div>}

        <button className="btn-secondary" disabled={!synced || pdfBusy} onClick={() => void downloadPdf()} data-testid="pdf">
          {pdfBusy ? t('share.pdfBusy') : t('share.pdf')}
        </button>
        <button className="btn-secondary" disabled={busy} onClick={() => window.print()} data-testid="print">
          {t('share.print')}
        </button>
        <div className="muted small">{t('share.printHint')}</div>
        <button className="btn-secondary" disabled={rejected} onClick={() => void copy()}>{t('share.copyLink')}</button>
      </div>

      {/* ---- follow-ups on a quote that has gone out ---- */}
      {quote.status !== 'draft' && (
        <div className="share-actions share-more">
          {quote.status === 'declined' && (
            <>
              <button className="btn-secondary" disabled={expired} onClick={() => void reopenQuote(quoteId)} data-testid="reopen">
                {t('share.reopen')}
              </button>
              <div className="muted small">{expired ? t('share.reopenExpired') : t('share.reopenHint')}</div>
            </>
          )}
          {quote.status === 'approved' && (
            job ? (
              <div className="result-note is-ok" data-testid="job-done">
                {t('share.jobDone', { date: formatDateDMY(job.completedAt) })}
                {dueForJob && (
                  <div className="small" data-testid="job-next">
                    {t('share.nextService', {
                      kind: kindLabel(dueForJob.kind, i18n.language as Lang),
                      date: dueForJob.dueDate.split('-').reverse().join('/'),
                    })}
                  </div>
                )}
                <button className="link-btn" onClick={() => void undoJob(job.id)}>{t('share.jobUndo')}</button>
              </div>
            ) : (
              <button className="btn-primary" onClick={() => setCompleting(true)} data-testid="complete">
                {t('share.completeJob')}
              </button>
            )
          )}
          <button className="btn-secondary" onClick={() => void revise()} data-testid="revise">{t('share.revise')}</button>
          <div className="muted small">{t('share.reviseHint')}</div>
        </div>
      )}
      {note && <div className="notice" role="status">{note}</div>}
      {completing && (
        <CompleteJobSheet technicianId={technician.id} trade={technician.trade} quoteId={quoteId}
          customerId={quote.customerId} onClose={() => setCompleting(false)} />
      )}

      {/* Rendered only for the phone's print dialog (see quotes.css). */}
      {createPortal(
        <PrintSheet
          lang={msgLang}
          number={quote.number}
          createdAt={quote.createdAt}
          validUntil={quote.validUntil}
          customerName={quote.customerName ?? customer?.name ?? null}
          note={quote.note}
          discountKind={quote.discountKind}
          discountValue={quote.discountValue}
          subtotalCents={quote.subtotalCents}
          discountCents={quote.discountCents}
          totalCents={quote.totalCents}
          lines={lines}
          name={technician.name}
          businessName={technician.businessName}
          phone={technician.publicPhone ?? technician.phone}
          logo={technician.logoDataUrl}
        />,
        document.body,
      )}
    </section>
  );
}

/**
 * The quote as plain print markup, built from the data on the phone, so it
 * works with no signal. Same strings and layout as the server's PDF.
 */
function PrintSheet(p: {
  lang: Lang; number: string; createdAt: number; validUntil: number; customerName: string | null;
  note: string | null; discountKind: 'pct' | 'flat'; discountValue: number;
  subtotalCents: number; discountCents: number; totalCents: number;
  lines: { id: string; name: string; unit: string; unitPriceCents: number; qtyMilli: number; lineTotalCents: number }[];
  name: string; businessName: string | null; phone: string; logo: string | null;
}) {
  const s = DOC_STRINGS[p.lang];
  return (
    <div className={`print-sheet lang-${p.lang}`} lang={p.lang} aria-hidden>
      <div className="ps-head">
        {p.logo && <img className="ps-logo" src={p.logo} alt="" />}
        <div>
          <div className="ps-biz">{p.businessName || p.name}</div>
          <div className="ps-sub">{p.businessName ? `${p.name} · ` : ''}{s.call} {p.phone}</div>
        </div>
      </div>
      <div className="ps-title"><h1>{s.quote}</h1><span>{s.number} {p.number}</span></div>
      <dl className="ps-meta">
        <div><dt>{s.customer}</dt><dd>{p.customerName ?? '—'}</dd></div>
        <div><dt>{s.date}</dt><dd>{formatDateDMY(p.createdAt)}</dd></div>
      </dl>
      <table>
        <thead><tr><th>{s.item}</th><th className="r">{s.qty}</th><th className="r">{s.amount} (Rs.)</th></tr></thead>
        <tbody>
          {p.lines.map((l) => (
            <tr key={l.id}>
              <td>{l.name}<div className="ps-unit">{formatRupees(l.unitPriceCents)} / {l.unit}</div></td>
              <td className="r">{formatQtyMilli(l.qtyMilli)}</td>
              <td className="r">{formatRupees(l.lineTotalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ps-sum">
        {p.discountCents > 0 && <div><span>{s.subtotal}</span><span>{formatRupees(p.subtotalCents)}</span></div>}
        {p.discountCents > 0 && (
          <div>
            <span>{p.discountKind === 'pct' ? `${s.discount} (${p.discountValue / 100}%)` : s.discount}</span>
            <span>− {formatRupees(p.discountCents)}</span>
          </div>
        )}
        <div className="ps-tot"><span>{s.total}</span><span>{formatRs(p.totalCents)}</span></div>
      </div>
      {p.note && <div className="ps-note"><b>{s.note}</b>{p.note}</div>}
      <div className="ps-valid">{s.validUntil}: {formatDateDMY(p.validUntil)}</div>
    </div>
  );
}
