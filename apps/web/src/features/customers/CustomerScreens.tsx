/**
 * The Customers tab: a searchable list, and one screen per customer with
 * their details and every quote and job.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { formatPhoneLocal, formatRs, formatDateDMY, toWaMe } from '@qg/shared';
import { db } from '../../db/schema';
import { useAuth } from '../auth/AuthContext';
import { loadCustomers, addCustomer, updateCustomer } from './store';
import '../pricelist/pricelist.css';
import '../quotes/quotes.css';
import './customers.css';

export function CustomerListScreen() {
  const { t } = useTranslation();
  const { technician } = useAuth();
  const navigate = useNavigate();
  const techId = technician!.id;
  const [q, setQ] = useState('');

  const customers = useLiveQuery(() => loadCustomers(techId), [techId]);
  const quotes = useLiveQuery(() => db.quotes.where('technicianId').equals(techId).filter((x) => x.deletedAt == null).toArray(), [techId]);
  const jobs = useLiveQuery(() => db.jobs.where('technicianId').equals(techId).filter((x) => x.deletedAt == null).toArray(), [techId]);

  const shown = useMemo(() => {
    if (!customers) return [];
    const s = q.trim().toLowerCase();
    const digits = s.replace(/\D/g, '').replace(/^0/, '');
    return customers.filter(
      (c) => !s || c.name.toLowerCase().includes(s) || (digits.length > 1 && (c.phone ?? '').includes(digits)),
    );
  }, [customers, q]);

  if (!customers || !quotes || !jobs) return <div className="boot">{t('common.loading')}</div>;

  const count = (rows: { customerId: string | null }[], id: string) => rows.filter((r) => r.customerId === id).length;

  return (
    <>
      <h1>{t('nav.customers')}</h1>
      {customers.length > 0 && (
        <input className="field-input" type="search" placeholder={t('customers.search')} value={q}
          onChange={(e) => setQ(e.target.value)} aria-label={t('customers.search')} />
      )}
      {customers.length === 0 ? (
        <section className="card">
          <p className="muted">{t('customers.none')}</p>
        </section>
      ) : (
        <ul className="cust-list">
          {shown.map((c) => (
            <li key={c.id}>
              <button className="cust-row" onClick={() => navigate(`/customers/${c.id}`)}>
                <span className="cust-name">{c.name}</span>
                <span className="muted small tnum">{c.phone ? formatPhoneLocal(c.phone) : t('customers.noPhone')}</span>
                <span className="muted small">
                  {t('customers.counts', { quotes: count(quotes, c.id), jobs: count(jobs, c.id) })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="fab fab-wide" onClick={() => navigate('/customers/new')}>+ {t('customers.new')}</button>
    </>
  );
}

export function CustomerDetailScreen() {
  const { id = 'new' } = useParams<{ id: string }>();
  const isNew = id === 'new';
  const { t } = useTranslation();
  const { technician } = useAuth();
  const navigate = useNavigate();
  const techId = technician!.id;

  const customer = useLiveQuery(() => (isNew ? undefined : db.customers.get(id)), [id, isNew]);
  const quotes = useLiveQuery(
    () => db.quotes.where('customerId').equals(id).filter((x) => x.deletedAt == null).toArray(),
    [id],
  );
  const jobs = useLiveQuery(
    () => db.jobs.where('customerId').equals(id).filter((x) => x.deletedAt == null).toArray(),
    [id],
  );

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [loaded, setLoaded] = useState(isNew);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Fill the form once, from the stored customer. (Not on every change: a
  // sync arriving mid-edit must not wipe what is being typed.)
  useEffect(() => {
    if (loaded || !customer) return;
    setName(customer.name);
    setPhone(customer.phone ? formatPhoneLocal(customer.phone) : '');
    setAddress(customer.address ?? '');
    setNotes(customer.notes ?? '');
    setLoaded(true);
  }, [customer, loaded]);

  async function save() {
    setMsg(null);
    let res;
    if (isNew) {
      res = await addCustomer(techId, name, phone);
      if (res.ok && (address.trim() || notes.trim())) {
        res = await updateCustomer(res.customer.id, { name, phone, address, notes });
      }
    } else {
      res = await updateCustomer(id, { name, phone, address, notes });
    }
    if (!res.ok) return setMsg({ kind: 'err', text: t('customers.errors.' + res.error) });
    if (isNew) return navigate(`/customers/${res.customer.id}`, { replace: true });
    setMsg({ kind: 'ok', text: t('customers.savedNote') });
  }

  if (!isNew && customer === undefined) return <div className="boot">{t('common.loading')}</div>;

  const sortedQuotes = [...(quotes ?? [])].sort((a, b) => b.createdAt - a.createdAt);
  const sortedJobs = [...(jobs ?? [])].sort((a, b) => b.completedAt - a.completedAt);
  const quoteById = new Map((quotes ?? []).map((q) => [q.id, q]));
  const wa = customer?.phone ? `https://wa.me/${toWaMe(customer.phone)}` : null;

  return (
    <div className="builder">
      <div className="builder-top">
        <button className="back-btn" onClick={() => navigate('/customers')}>← {t('common.back')}</button>
        <h1>{isNew ? t('customers.new') : customer?.name}</h1>
      </div>

      <section className="card">
        <label className="field">
          <span className="field-label">{t('customers.name')}</span>
          <input className="field-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>
        <label className="field">
          <span className="field-label">{t('customers.phone')}</span>
          <input className="field-input" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">{t('customers.address')}</span>
          <textarea className="field-input note-input" rows={2} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} />
        </label>
        <label className="field">
          <span className="field-label">{t('customers.notes')}</span>
          <textarea className="field-input note-input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
        </label>
        {msg && <div className={msg.kind === 'ok' ? 'notice' : 'form-error'} role="status">{msg.text}</div>}
        <button className="btn-primary" onClick={() => void save()} data-testid="save-customer">{t('common.save')}</button>
        {wa && <a className="btn-secondary cust-wa" href={wa} target="_blank" rel="noopener noreferrer">{t('customers.whatsapp')}</a>}
      </section>

      {!isNew && (
        <>
          <section className="card">
            <h2>{t('customers.quotesTitle')}</h2>
            {sortedQuotes.length === 0 ? <p className="muted">{t('customers.noQuotes')}</p> : (
              <ul className="hist-list">
                {sortedQuotes.map((q) => (
                  <li key={q.id}>
                    <Link className="hist-row" to={`/quotes/${q.id}`}>
                      <span className="tnum">{q.number}</span>
                      <span className={'status status-' + q.status}>{t('quotes.status.' + q.status)}</span>
                      <span className="muted small">{formatDateDMY(q.createdAt)}</span>
                      <strong className="tnum">{formatRs(q.totalCents)}</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h2>{t('customers.jobsTitle')}</h2>
            {sortedJobs.length === 0 ? <p className="muted">{t('customers.noJobs')}</p> : (
              <ul className="hist-list" data-testid="jobs">
                {sortedJobs.map((j) => {
                  const q = quoteById.get(j.quoteId);
                  return (
                    <li key={j.id}>
                      <Link className="hist-row" to={`/quotes/${j.quoteId}`}>
                        <span>{t('customers.jobDone', { date: formatDateDMY(j.completedAt) })}</span>
                        <span className="tnum muted small">{q?.number}</span>
                        <strong className="tnum">{q ? formatRs(q.totalCents) : ''}</strong>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
