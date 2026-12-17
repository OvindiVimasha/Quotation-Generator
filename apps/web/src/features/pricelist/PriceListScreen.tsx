import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { formatRupees, type ItemCategory, type Lang, type PriceItem, type Trade } from '@qg/shared';
import { useAuth } from '../auth/AuthContext';
import { ItemSheet } from './ItemSheet';
import {
  loadItems, addItem, updateItem, setItemActive, removeItem, seedTemplates,
} from './store';
import './pricelist.css';

type TradeFilter = 'all' | 'ac' | 'plumbing';

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}

export function PriceListScreen() {
  const { t, i18n } = useTranslation();
  const { technician } = useAuth();
  const techId = technician!.id;
  const techTrade: Trade = technician!.trade;

  const items = useLiveQuery(() => loadItems(techId), [techId]);

  const [category, setCategory] = useState<ItemCategory>('service');
  const [tradeFilter, setTradeFilter] = useState<TradeFilter>('all');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<PriceItem | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items ?? []).filter((i) =>
      i.category === category &&
      (tradeFilter === 'all' || i.trade === 'both' || i.trade === tradeFilter) &&
      (!q || i.name.toLowerCase().includes(q)),
    );
  }, [items, category, tradeFilter, query]);

  async function loadTemplates(trade: Trade) {
    const added = await seedTemplates(techId, trade, i18n.language as Lang);
    setNotice(added ? t('prices.templatesAdded', { count: added }) : t('prices.nothingToAdd'));
  }

  if (items === undefined) return <div className="boot">{t('common.loading')}</div>;

  // ---- Empty state: offer the templates --------------------------------
  if (items.length === 0) {
    return (
      <>
        <h1>{t('prices.title')}</h1>
        <section className="card empty">
          <h2>{t('prices.empty.title')}</h2>
          <p className="muted">{t('prices.empty.body')}</p>
          <div className="empty-actions">
            {techTrade !== 'plumbing' && (
              <button className="btn-primary" onClick={() => void loadTemplates('ac')}>
                {t('prices.templatesFor', { trade: t('auth.trades.ac') })}
              </button>
            )}
            {techTrade !== 'ac' && (
              <button className="btn-primary" onClick={() => void loadTemplates('plumbing')}>
                {t('prices.templatesFor', { trade: t('auth.trades.plumbing') })}
              </button>
            )}
            <button className="btn-secondary" onClick={() => setEditing('new')}>
              {t('prices.startBlank')}
            </button>
          </div>
        </section>
        {editing === 'new' && (
          <ItemSheet item={null} defaultTrade={techTrade} defaultCategory="service"
            onSave={(v) => addItem(techId, v)} onClose={() => setEditing(null)} />
        )}
      </>
    );
  }

  return (
    <>
      <h1>{t('prices.title')}</h1>

      <div className="seg seg-2 sticky-seg">
        {(['service', 'part'] as ItemCategory[]).map((c) => (
          <button key={c} className={'seg-btn' + (category === c ? ' is-active' : '')}
            aria-pressed={category === c} onClick={() => setCategory(c)}>
            {t('prices.categories.' + c)}
          </button>
        ))}
      </div>

      {techTrade === 'both' && (
        <div className="chips" role="group">
          {(['all', 'ac', 'plumbing'] as TradeFilter[]).map((f) => (
            <button key={f} className={'chip' + (tradeFilter === f ? ' is-active' : '')}
              aria-pressed={tradeFilter === f} onClick={() => setTradeFilter(f)}>
              {f === 'all' ? t('prices.filterAll') : t('auth.trades.' + f)}
            </button>
          ))}
        </div>
      )}

      <input className="field-input search" type="search" placeholder={t('common.search')}
        value={query} onChange={(e) => setQuery(e.target.value)} />

      {notice && (
        <div className="notice" role="status" onClick={() => setNotice(null)}>{notice}</div>
      )}

      <ul className="items">
        {visible.map((item) => (
          <li key={item.id} className={'item' + (item.active ? '' : ' is-hidden')}>
            <button className="item-main" onClick={() => setEditing(item)}>
              <span className="item-name">{item.name}</span>
              <span className="item-sub muted small">
                {item.unit || '—'}
                {!item.active && <span className="tag-hidden">{t('prices.hidden')}</span>}
              </span>
            </button>
            <span className="item-price tnum">{formatRupees(item.priceCents)}</span>
            <button className="item-eye"
              aria-label={item.active ? t('prices.hide') : t('prices.show')}
              onClick={() => void setItemActive(item.id, !item.active)}>
              <EyeIcon off={!item.active} />
            </button>
          </li>
        ))}
      </ul>

      {visible.length === 0 && <p className="muted center">{t('prices.noMatch')}</p>}

      <button className="link-btn" onClick={() => void loadTemplates(techTrade)}>
        {t('prices.addMissingTemplates')}
      </button>

      <button className="fab" aria-label={t('prices.addItem')} onClick={() => setEditing('new')}>
        +
      </button>

      {editing && (
        <ItemSheet
          item={editing === 'new' ? null : editing}
          defaultTrade={techTrade} defaultCategory={category}
          onSave={(v) => editing === 'new' ? addItem(techId, v) : updateItem(editing.id, v)}
          onToggleActive={editing !== 'new'
            ? () => setItemActive(editing.id, !editing.active) : undefined}
          onDelete={editing !== 'new' ? () => removeItem(editing.id) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
