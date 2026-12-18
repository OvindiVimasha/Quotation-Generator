import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  computeTotals, formatRs, formatRupees, parseRupees, lineTotalCents, uuidv7,
  QUOTE_VALID_DAYS, formatPhoneLocal,
  type Customer, type DiscountKind, type Lang, type PriceItem,
} from '@qg/shared';
import { useAuth } from '../auth/AuthContext';
import { loadItems } from '../pricelist/store';
import { loadCustomers } from '../customers/store';
import {
  loadQuote, saveQuote, deleteQuote, getQuota, PlanLimitError, type DraftLine,
} from './store';
import { parseQtyMilli, formatQty, qtyPlus, qtyMinus } from './qty';
import { CustomerSheet } from './CustomerSheet';
import { ItemPicker } from './ItemPicker';
import { SharePanel } from './SharePanel';
import '../pricelist/pricelist.css'; // shared sheet / segmented / button styles
import './quotes.css';

const DAY = 86_400_000;

/** <input type=date> value for a timestamp, in local time. */
function toDateValue(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The link stays valid through the END of the chosen day, local time. */
function endOfDay(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  return new Date(+m[1]!, +m[2]! - 1, +m[3]!, 23, 59, 59, 999).getTime();
}

/** A quantity box that lets you type "1.5" without fighting the cursor. */
function QtyBox({ milli, onChange }: { milli: number; onChange: (m: number) => void }) {
  const [text, setText] = useState(formatQty(milli));
  useEffect(() => setText(formatQty(milli)), [milli]);
  return (
    <input
      className="qty-input tnum" inputMode="decimal" value={text}
      aria-label="Quantity"
      onChange={(e) => {
        setText(e.target.value);
        const m = parseQtyMilli(e.target.value);
        if (m !== null) onChange(m);
      }}
      onBlur={() => setText(formatQty(milli))} // snap back if left invalid
    />
  );
}

export function QuoteBuilder() {
  const { id: routeId } = useParams<{ id: string }>();
  // A new quote has no id until its first (auto)save creates it. After that
  // the builder keeps editing that same quote without changing the URL.
  const [quoteId, setQuoteId] = useState<string | null>(!routeId || routeId === 'new' ? null : routeId);
  const quoteIdRef = useRef<string | null>(quoteId);
  const isNew = quoteId === null;
  const { t, i18n } = useTranslation();
  const { technician } = useAuth();
  const navigate = useNavigate();
  const techId = technician!.id;
  const plan = technician!.plan;

  const priceItems = useLiveQuery(() => loadItems(techId), [techId]);
  const customers = useLiveQuery(() => loadCustomers(techId), [techId]);
  const quota = useLiveQuery(() => getQuota(techId, plan), [techId, plan]);

  // ---- form state -------------------------------------------------------
  const [loaded, setLoaded] = useState(isNew);
  const [number, setNumber] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [discKind, setDiscKind] = useState<DiscountKind>('pct');
  const [discText, setDiscText] = useState('');
  const [note, setNote] = useState('');
  const [validDate, setValidDate] = useState(toDateValue(Date.now() + QUOTE_VALID_DAYS * DAY));
  // Edits bump `rev`; a save records which rev it covered. dirty = rev ahead
  // of savedRev, so an edit made DURING a save is never mistaken for saved.
  const [rev, setRev] = useState(0);
  const [savedRev, setSavedRev] = useState(0);
  const dirty = rev !== savedRev;
  const touch = () => setRev((r) => r + 1);
  const [saveState, setSaveState] = useState<'idle' | 'saving'>('idle');

  const [sheet, setSheet] = useState<'customer' | 'items' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limitHit, setLimitHit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // True while a save is in flight. Saving the 5th quote makes the quota read
  // "blocked" a moment before we navigate away; without this the limit card
  // would flash up even though the save succeeded.
  const saving = useRef(false);

  // Load an existing quote once.
  useEffect(() => {
    if (!routeId || routeId === 'new') return;
    void (async () => {
      const found = await loadQuote(routeId);
      if (!found) return navigate('/', { replace: true });
      const { quote, lines: ls } = found;
      setNumber(quote.number);
      setRejected(quote._rejected === 'plan_limit');
      setCustomerId(quote.customerId);
      setLines(ls.map((l) => ({
        id: l.id, priceItemId: l.priceItemId, name: l.name, unit: l.unit,
        unitPriceCents: l.unitPriceCents, qtyMilli: l.qtyMilli,
      })));
      setDiscKind(quote.discountKind);
      setDiscText(
        quote.discountValue === 0 ? ''
          : quote.discountKind === 'pct' ? String(quote.discountValue / 100)
          : formatRupees(quote.discountValue),
      );
      setNote(quote.note ?? '');
      setValidDate(toDateValue(quote.validUntil));
      setLoaded(true);
    })();
  }, [routeId, navigate]);

  // The saved row, live: status changes (sent, approved, declined) appear
  // here as soon as the phone writes them or a sync brings them in.
  const savedRow = useLiveQuery(() => (quoteId ? db.quotes.get(quoteId) : undefined), [quoteId]);
  const status = savedRow?.status ?? 'draft';

  const edit = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); touch(); };

  // ---- live totals ------------------------------------------------------
  /** Discount value in storage units, or null if the box holds junk. */
  const discount = useMemo(() => {
    if (discText.trim() === '') return 0;
    if (discKind === 'flat') return parseRupees(discText);
    const t2 = discText.trim().replace(',', '.');
    if (!/^\d*\.?\d{0,2}$/.test(t2) || t2 === '.') return null;
    const pct = Number(t2);
    return pct >= 0 && pct <= 100 ? Math.round(pct * 100) : null;
  }, [discText, discKind]);

  const totals = useMemo(
    () => computeTotals(lines, discKind, discount ?? 0),
    [lines, discKind, discount],
  );

  const customer: Customer | undefined = customers?.find((c) => c.id === customerId);
  const readOnly = status !== 'draft';

  // ---- line editing -----------------------------------------------------
  function addFromPicker(item: PriceItem) {
    setLines((prev) => {
      const existing = prev.find((l) => l.priceItemId === item.id);
      if (existing) {
        return prev.map((l) => (l === existing ? { ...l, qtyMilli: qtyPlus(l.qtyMilli) } : l));
      }
      // SNAPSHOT: name, unit and price are copied now. Editing the price
      // list later never reaches back into this quote.
      return [...prev, {
        id: uuidv7(), priceItemId: item.id, name: item.name, unit: item.unit,
        unitPriceCents: item.priceCents, qtyMilli: 1000,
      }];
    });
    touch();
  }

  const setQty = (lineId: string, qtyMilli: number) => {
    setLines((prev) => prev.map((l) => (l.id === lineId ? { ...l, qtyMilli } : l)));
    touch();
  };
  const removeLine = (lineId: string) => {
    setLines((prev) => prev.filter((l) => l.id !== lineId));
    touch();
  };

  const inQuote = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) if (l.priceItemId) m.set(l.priceItemId, l.qtyMilli);
    return m;
  }, [lines]);

  // ---- saving -----------------------------------------------------------
  // The latest form values, readable from timers and queued saves.
  const latest = useRef({ customerId, lines, discKind, discount, note, validDate, lang: i18n.language, rev });
  latest.current = { customerId, lines, discKind, discount, note, validDate, lang: i18n.language, rev };

  // Saves run strictly one after another, each reading the newest values
  // when it starts. This is what stops the debounce timer and the Save
  // button from creating the same new quote twice.
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  function persist(): Promise<{ id: string; number: string } | null> {
    const run = async () => {
      const v = latest.current;
      const validUntil = endOfDay(v.validDate);
      // Nothing worth saving yet (no items) or a box holds junk: wait.
      if (v.lines.length === 0 || v.discount === null || validUntil === null) return null;
      saving.current = true;
      try {
        const q = await saveQuote(techId, plan, {
          id: quoteIdRef.current ?? undefined,
          customerId: v.customerId, lines: v.lines, discountKind: v.discKind, discountValue: v.discount,
          note: v.note, validUntil, lang: v.lang as Lang,
        });
        quoteIdRef.current = q.id;
        setQuoteId(q.id);
        setNumber(q.number);
        setSavedRev((r) => Math.max(r, v.rev));
        return { id: q.id, number: q.number };
      } finally {
        saving.current = false;
      }
    };
    const p = chain.current.then(run, run);
    chain.current = p.catch(() => {});
    return p;
  }

  async function autosave() {
    setSaveState('saving');
    try {
      await persist();
    } catch (e) {
      if (e instanceof PlanLimitError) setLimitHit(true);
      // Any other failure stays quiet: dirty remains true, so it retries on
      // the next edit, and the Save button still reports errors.
    } finally {
      setSaveState('idle');
    }
  }

  // Autosave 1.2 s after the last edit.
  useEffect(() => {
    if (!loaded || !dirty || status !== 'draft') return;
    const timer = setTimeout(() => void autosave(), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev, loaded, status]);

  // Leaving the app (switching apps, locking the screen) saves at once, so a
  // phone that dies a moment later loses nothing.
  useEffect(() => {
    const flush = () => { if (document.visibilityState === 'hidden' && dirty && status === 'draft') void autosave(); };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, status]);

  // ---- actions ----------------------------------------------------------
  /** The Save draft button: validates with messages, saves, returns to the list. */
  async function save() {
    setError(null);
    if (lines.length === 0) return setError(t('quotes.errors.noItems'));
    if (discount === null) return setError(t('quotes.errors.discountInvalid'));
    if (endOfDay(validDate) === null) return setError(t('quotes.errors.dateInvalid'));

    setBusy(true);
    try {
      const q = await persist();
      if (q) navigate('/', { replace: true, state: { saved: q.number } });
    } catch (e) {
      if (e instanceof PlanLimitError) setLimitHit(true);
      else setError(t('auth.errors.generic'));
    } finally {
      setBusy(false);
    }
  }

  async function back() {
    // Already saved by autosave in the normal case; flush any last edit.
    if (dirty && status === 'draft') await autosave();
    navigate('/');
  }

  async function remove() {
    await deleteQuote(quoteId!);
    navigate('/', { replace: true });
  }

  if (!loaded || priceItems === undefined || customers === undefined || quota === undefined) {
    return <div className="boot">{t('common.loading')}</div>;
  }

  // New quote while at the free limit: a clear message, never a silent no-op.
  if ((isNew && quota.blocked && !saving.current) || limitHit) {
    return (
      <section className="card limit-card">
        <h1>{t('quotes.limit.title')}</h1>
        <p>{t('quotes.limit.body', { limit: quota.limit })}</p>
        <button className="btn-primary" onClick={() => navigate('/')}>{t('quotes.limit.back')}</button>
      </section>
    );
  }

  return (
    <div className="builder">
      <div className="builder-top">
        <button className="back-btn" onClick={() => void back()}>← {t('common.back')}</button>
        <h1>{number ?? t('quotes.builder.newTitle')}</h1>
      </div>
      <div className="autosave muted small" role="status" aria-live="polite">
        {saveState === 'saving' ? t('quotes.builder.saving')
          : quoteId && !dirty && status === 'draft' ? '✓ ' + t('quotes.builder.autosaved') : ''}
      </div>

      {rejected && (
        <div className="form-error" role="alert">
          {t('quotes.rejectedPlanLimit')}
        </div>
      )}
      {readOnly && <div className="notice">{t('quotes.builder.readOnly')}</div>}

      <fieldset disabled={readOnly} className="plain-fieldset">
        {/* ---- customer ---- */}
        <section className="card">
          <h2>{t('quotes.builder.customer')}</h2>
          <button className="pick-field" onClick={() => setSheet('customer')}>
            {customer ? (
              <span>
                {/* A sent quote shows the name it was sent with. */}
                <strong>{readOnly ? savedRow?.customerName ?? customer.name : customer.name}</strong>
                {customer.phone && <span className="muted small tnum"> · {formatPhoneLocal(customer.phone)}</span>}
              </span>
            ) : (
              <span className="muted">{t('quotes.builder.chooseCustomer')}</span>
            )}
            <span aria-hidden>›</span>
          </button>
        </section>

        {/* ---- items ---- */}
        <section className="card">
          <h2>{t('quotes.builder.items')}</h2>
          {lines.length === 0 && <p className="muted">{t('quotes.builder.noItems')}</p>}
          <ul className="lines">
            {lines.map((l) => (
              <li key={l.id} className="line">
                <div className="line-head">
                  <span className="line-name">{l.name}</span>
                  <button className="line-remove" aria-label={t('quotes.builder.remove')}
                    onClick={() => removeLine(l.id)}>✕</button>
                </div>
                <div className="line-body">
                  <div className="stepper">
                    <button type="button" aria-label="−" onClick={() => setQty(l.id, qtyMinus(l.qtyMilli))}>−</button>
                    <QtyBox milli={l.qtyMilli} onChange={(m) => setQty(l.id, m)} />
                    <button type="button" aria-label="+" onClick={() => setQty(l.id, qtyPlus(l.qtyMilli))}>+</button>
                  </div>
                  <div className="line-money tnum">
                    <span className="muted small">
                      {formatRupees(l.unitPriceCents)}{l.unit ? ` / ${l.unit}` : ''}
                    </span>
                    <strong>{formatRupees(lineTotalCents(l))}</strong>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <button className="btn-secondary" onClick={() => setSheet('items')}>
            + {t('quotes.builder.addItems')}
          </button>
        </section>

        {/* ---- discount ---- */}
        <section className="card">
          <h2>{t('money.discount')}</h2>
          <div className="seg seg-2">
            {(['pct', 'flat'] as DiscountKind[]).map((k) => (
              <button key={k} type="button" aria-pressed={discKind === k}
                className={'seg-btn' + (discKind === k ? ' is-active' : '')}
                onClick={() => { setDiscKind(k); setDiscText(''); touch(); }}>
                {k === 'pct' ? '%' : t('money.currency')}
              </button>
            ))}
          </div>
          <input className="field-input tnum" inputMode="decimal" style={{ marginTop: 'var(--s-3)' }}
            placeholder={discKind === 'pct' ? '0 %' : '0.00'} value={discText}
            aria-invalid={discount === null}
            onChange={(e) => edit(setDiscText)(e.target.value)} />
          {discount === null && <div className="form-error" style={{ marginTop: 'var(--s-2)' }}>
            {t('quotes.errors.discountInvalid')}</div>}
        </section>

        {/* ---- note + validity ---- */}
        <section className="card">
          <label className="field">
            <span className="field-label">{t('quotes.builder.note')}</span>
            <textarea className="field-input note-input" rows={3} value={note}
              onChange={(e) => edit(setNote)(e.target.value)} />
          </label>
          <label className="field" style={{ marginBottom: 0 }}>
            <span className="field-label">{t('quotes.builder.validUntil')}</span>
            <input className="field-input" type="date" value={validDate}
              min={toDateValue(Date.now())}
              onChange={(e) => edit(setValidDate)(e.target.value)} />
          </label>
        </section>
      </fieldset>

      {error && <div className="form-error" role="alert">{error}</div>}

      {quoteId && number && (
        <SharePanel quoteId={quoteId} customer={customer} busy={dirty || saveState === 'saving'} />
      )}

      {!isNew && !readOnly && (
        <div className="danger-zone">
          {confirmDelete ? (
            <button className="btn-danger" onClick={() => void remove()}>{t('prices.confirmDelete')}</button>
          ) : (
            <button className="btn-secondary btn-danger-text" onClick={() => setConfirmDelete(true)}>
              {t('quotes.builder.deleteDraft')}
            </button>
          )}
        </div>
      )}

      {/* Always-visible total + save, at the thumb. */}
      <div className="totalbar">
        <div className="totalbar-sums tnum">
          {totals.discountCents > 0 && (
            <span className="muted small">
              {t('money.subtotal')} {formatRupees(totals.subtotalCents)} · −{formatRupees(totals.discountCents)}
            </span>
          )}
          <span className="totalbar-total" data-testid="total">{formatRs(totals.totalCents)}</span>
        </div>
        {!readOnly && (
          <button className="btn-primary totalbar-save" disabled={busy} onClick={() => void save()}>
            {t('quotes.builder.saveDraft')}
          </button>
        )}
      </div>

      {sheet === 'customer' && (
        <CustomerSheet technicianId={techId} customers={customers} selectedId={customerId}
          onSelect={(c) => { setCustomerId(c?.id ?? null); touch(); setSheet(null); }}
          onClose={() => setSheet(null)} />
      )}
      {sheet === 'items' && (
        <ItemPicker items={priceItems} inQuote={inQuote} onPick={addFromPicker}
          onClose={() => setSheet(null)} />
      )}
    </div>
  );
}
