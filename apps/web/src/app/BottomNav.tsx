import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** Two tabs for now; quotes and customers join in later milestones. */
export function BottomNav() {
  const { t } = useTranslation();
  const cls = ({ isActive }: { isActive: boolean }) => 'nav-link' + (isActive ? ' is-active' : '');
  return (
    <nav className="bottom-nav" aria-label="Main">
      <NavLink to="/" end className={cls}>{t('nav.home')}</NavLink>
      <NavLink to="/prices" className={cls}>{t('nav.priceList')}</NavLink>
    </nav>
  );
}
