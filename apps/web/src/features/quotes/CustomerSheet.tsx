import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatPhoneLocal, type Customer } from '@qg/shared';
import { addCustomer } from '../customers/store';

interface Props {
  technicianId: string;
  customers: Customer[];
  selectedId: string | null;
  onSelect: (c: Customer | null) => void;
  onClose: () => void;
}

/**
 * Pick an existing customer with one tap, or add a new one (name + phone)
 * and have them selected straight away.
 */
export function CustomerSheet({ technicianId, customers, selectedId, onSelect, onClose }: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  // With no customers yet, go straight to the add form.
  const [adding, setAdding] = useState(customers.length === 0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  // Phones are stored as +94771234567, so compare without a leading 0.
  const digits = q.replace(/\D/g, '').replace(/^0/, '');
  const shown = customers.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || (digits !== '' && (c.phone ?? '').includes(digits)),
  );

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const res = await addCustomer(technicianId, name, phone);
    if (!res.ok) return setError(t('customers.errors.' + res.error));
    onSelect(res.customer);
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{t('quotes.builder.customer')}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={t('common.close')}>✕</button>
        </div>

        {adding ? (
          <form onSubmit={create} noValidate>
            <label className="field">
              <span className="field-label">{t('customers.name')}</span>
              <input className="field-input" value={name} autoFocus
                autoComplete="off" onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">{t('customers.phone')}</span>
              <input className="field-input tnum" type="tel" inputMode="tel" placeholder="077 123 4567"
                autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="btn-primary" type="submit">{t('customers.save')}</button>
            {customers.length > 0 && (
              <button type="button" className="link-btn" onClick={() => setAdding(false)}>
                {t('common.back')}
              </button>
            )}
          </form>
        ) : (
          <>
            <button className="btn-primary" onClick={() => setAdding(true)}>
              + {t('customers.new')}
            </button>
            <input className="field-input search" type="search" placeholder={t('customers.search')}
              style={{ marginTop: 'var(--s-3)' }}
              value={query} onChange={(e) => setQuery(e.target.value)} />
            <ul className="items">
              {shown.map((c) => (
                <li key={c.id} className={'item' + (c.id === selectedId ? ' is-selected' : '')}>
                  <button className="item-main" onClick={() => onSelect(c)}>
                    <span className="item-name">{c.name}</span>
                    {c.phone && <span className="item-sub muted small tnum">{formatPhoneLocal(c.phone)}</span>}
                  </button>
                </li>
              ))}
            </ul>
            {shown.length === 0 && <p className="muted center">{t('customers.none')}</p>}
            {selectedId && (
              <button className="link-btn" onClick={() => onSelect(null)}>{t('customers.clear')}</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
