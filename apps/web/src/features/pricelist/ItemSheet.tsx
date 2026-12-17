import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatRupees, parseRupees, type ItemCategory, type PriceItem, type Trade } from '@qg/shared';
import type { ItemInput } from './store';

interface Props {
  /** null = adding a new item. */
  item: PriceItem | null;
  defaultTrade: Trade;
  defaultCategory: ItemCategory;
  onSave: (input: ItemInput) => Promise<void>;
  onToggleActive?: () => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}

/** Bottom sheet for adding or editing one item. Thumb-reachable controls. */
export function ItemSheet({
  item, defaultTrade, defaultCategory, onSave, onToggleActive, onDelete, onClose,
}: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState(item?.name ?? '');
  const [category, setCategory] = useState<ItemCategory>(item?.category ?? defaultCategory);
  const [trade, setTrade] = useState<Trade>(item?.trade ?? defaultTrade);
  const [unit, setUnit] = useState(item?.unit ?? '');
  const [price, setPrice] = useState(item ? formatRupees(item.priceCents) : '');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const priceCents = parseRupees(price);
    if (!name.trim()) return setError(t('prices.errors.nameRequired'));
    if (priceCents === null) return setError(t('prices.errors.priceInvalid'));

    setBusy(true);
    try {
      await onSave({ name: name.trim(), category, trade, unit: unit.trim(), priceCents });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function run(fn?: () => Promise<void>) {
    if (!fn) return;
    setBusy(true);
    try {
      await fn();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className="sheet" role="dialog" aria-modal="true"
        onClick={(e) => e.stopPropagation()} onSubmit={save} noValidate
      >
        <div className="sheet-head">
          <h2>{item ? t('prices.editItem') : t('prices.addItem')}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={t('common.close')}>
            ✕
          </button>
        </div>

        <label className="field">
          <span className="field-label">{t('prices.name')}</span>
          <input
            className="field-input" value={name} autoFocus={!item}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <div className="field">
          <span className="field-label">{t('prices.category')}</span>
          <div className="seg seg-2">
            {(['service', 'part'] as ItemCategory[]).map((c) => (
              <button key={c} type="button" aria-pressed={category === c}
                className={'seg-btn' + (category === c ? ' is-active' : '')}
                onClick={() => setCategory(c)}>
                {t('prices.categories.' + c)}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">{t('prices.trade')}</span>
          <div className="seg seg-3">
            {(['ac', 'plumbing', 'both'] as Trade[]).map((tr) => (
              <button key={tr} type="button" aria-pressed={trade === tr}
                className={'seg-btn' + (trade === tr ? ' is-active' : '')}
                onClick={() => setTrade(tr)}>
                {t('auth.trades.' + tr)}
              </button>
            ))}
          </div>
        </div>

        <div className="field-pair">
          <label className="field">
            <span className="field-label">{t('prices.price')} ({t('money.currency')})</span>
            <input
              className="field-input tnum" inputMode="decimal"
              placeholder="0.00" value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">{t('prices.unit')}</span>
            <input className="field-input" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </label>
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}

        <button className="btn-primary" type="submit" disabled={busy}>
          {t('common.save')}
        </button>

        {item && (
          <div className="sheet-actions">
            <button type="button" className="btn-secondary" disabled={busy}
              onClick={() => void run(onToggleActive)}>
              {item.active ? t('prices.hide') : t('prices.show')}
            </button>
            {confirmDelete ? (
              <button type="button" className="btn-danger" disabled={busy}
                onClick={() => void run(onDelete)}>
                {t('prices.confirmDelete')}
              </button>
            ) : (
              <button type="button" className="btn-secondary btn-danger-text"
                onClick={() => setConfirmDelete(true)}>
                {t('common.delete')}
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
