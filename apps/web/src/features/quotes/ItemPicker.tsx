import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatRupees, type ItemCategory, type PriceItem } from '@qg/shared';
import { formatQty } from './qty';

interface Props {
  items: PriceItem[];
  /** price item id -> current quantity on the quote */
  inQuote: Map<string, number>;
  onPick: (item: PriceItem) => void;
  onClose: () => void;
}

/**
 * Tap an item to add it; tap again to add one more. The sheet stays open so
 * several items go in without reopening it. Hidden items never appear.
 */
export function ItemPicker({ items, inQuote, onPick, onClose }: Props) {
  const { t } = useTranslation();
  const [category, setCategory] = useState<ItemCategory>('service');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const shown = items.filter(
    (i) => i.active && i.category === category && (!q || i.name.toLowerCase().includes(q)),
  );

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet sheet-tall" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{t('quotes.picker.title')}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={t('common.close')}>✕</button>
        </div>

        <div className="seg seg-2" style={{ marginBottom: 'var(--s-3)' }}>
          {(['service', 'part'] as ItemCategory[]).map((c) => (
            <button key={c} className={'seg-btn' + (category === c ? ' is-active' : '')}
              aria-pressed={category === c} onClick={() => setCategory(c)}>
              {t('prices.categories.' + c)}
            </button>
          ))}
        </div>
        <input className="field-input search" type="search" placeholder={t('common.search')}
          value={query} onChange={(e) => setQuery(e.target.value)} />

        <ul className="items">
          {shown.map((item) => {
            const qty = inQuote.get(item.id);
            return (
              <li key={item.id} className={'item' + (qty ? ' is-selected' : '')}>
                <button className="item-main" onClick={() => onPick(item)}>
                  <span className="item-name">{item.name}</span>
                  <span className="item-sub muted small">{item.unit || '—'}</span>
                </button>
                {qty && <span className="qty-badge tnum">×{formatQty(qty)}</span>}
                <span className="item-price tnum">{formatRupees(item.priceCents)}</span>
              </li>
            );
          })}
        </ul>
        {shown.length === 0 && <p className="muted center">{t('quotes.picker.empty')}</p>}

        <button className="btn-primary sheet-done" onClick={onClose}>
          {t('quotes.picker.done', { count: inQuote.size })}
        </button>
      </div>
    </div>
  );
}
