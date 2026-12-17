import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** Quotes, price list, settings. Customers join in a later milestone. */
export function BottomNav() {
  const { t } = useTranslation();
  const cls = ({ isActive }: { isActive: boolean }) => 'nav-link' + (isActive ? ' is-active' : '');
  return (
    <nav className="bottom-nav" aria-label="Main">
      <NavLink to="/" end className={cls}>{t('nav.quotes')}</NavLink>
      <NavLink to="/prices" className={cls}>{t('nav.priceList')}</NavLink>
      <NavLink to="/settings" className={cls}>{t('nav.settings')}</NavLink>
    </nav>
  );
}
