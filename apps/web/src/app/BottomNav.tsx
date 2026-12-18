import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { useAuth } from '../features/auth/AuthContext';
import { countNeedingAttention } from '../features/due/store';

/** Simple outline icons: they let each label stay short and tell tabs apart at a glance. */
const ICONS: Record<string, string> = {
  quotes: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  customers: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-5 6-5s6 1.7 6 5M17 11a2.5 2.5 0 1 0 0-5M21 19c0-2.4-1.6-4-4-4.4',
  due: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 14h2',
  prices: 'M3 12l9-9h8v8l-9 9zM15.5 8.5h.01',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-2-4-2 1-2-2 1-2-4-1-1 2h-3l-1-2-4 1 1 2-2 2-2-1-2 4 2 1v2l-2 1 2 4 2-1 2 2-1 2 4 1 1-2h3l1 2 4-1-1-2 2-2 2 1 2-4-2-1z',
};

function Icon({ name }: { name: string }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

/**
 * Quotes, customers, service due, price list, settings. The amber count on
 * "Due" is how many are overdue or due within the "soon" window.
 */
export function BottomNav() {
  const { t } = useTranslation();
  const { technician } = useAuth();
  const attention = useLiveQuery(() => countNeedingAttention(technician!.id), [technician?.id]) ?? 0;
  const cls = ({ isActive }: { isActive: boolean }) => 'nav-link' + (isActive ? ' is-active' : '');
  return (
    <nav className="bottom-nav" aria-label="Main">
      <NavLink to="/" end className={cls}><Icon name="quotes" /><span>{t('nav.short.quotes')}</span></NavLink>
      <NavLink to="/customers" className={cls}><Icon name="customers" /><span>{t('nav.short.customers')}</span></NavLink>
      <NavLink to="/due" className={cls} aria-label={attention > 0 ? `${t('nav.serviceDue')} (${attention})` : t('nav.serviceDue')}>
        <span className="nav-icon-wrap">
          <Icon name="due" />
          {attention > 0 && <span className="nav-badge" data-testid="due-count">{attention}</span>}
        </span>
        <span>{t('nav.short.due')}</span>
      </NavLink>
      <NavLink to="/prices" className={cls}><Icon name="prices" /><span>{t('nav.short.prices')}</span></NavLink>
      <NavLink to="/settings" className={cls}><Icon name="settings" /><span>{t('nav.short.settings')}</span></NavLink>
    </nav>
  );
}
