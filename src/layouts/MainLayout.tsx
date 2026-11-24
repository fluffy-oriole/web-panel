import { House } from 'lucide-react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import styles from './MainLayout.module.css';

const Layout = () => {
  const getLinkClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink;

  return (
    <div className={styles.layoutWrapper}>
      {/* Боковая панель */}
      <aside className={styles.sidebar}>
        <Link to="/" className={styles.logoArea}>
          <div className={styles.logoIconWrapper}>
            <House size={24} />
          </div>
          Мой ЖК (УК)
        </Link>

        <nav className={styles.navMenu}>
          <NavLink to="/" className={getLinkClass}>Главная</NavLink>
          <NavLink to="/monitoring" className={getLinkClass}>Мониторинг</NavLink>
          <NavLink to="/incidents" className={getLinkClass}>Работа с проблемами</NavLink>
          <NavLink to="/support" className={getLinkClass}>Поддержка жильцов</NavLink>
          <NavLink to="/users" className={getLinkClass}>Жильцы и доступ</NavLink>
          <NavLink to="/billing" className={getLinkClass}>Начисления</NavLink>
          <NavLink to="/reports" className={getLinkClass}>Коммуникация и отчёты</NavLink>
          <NavLink to="/settings" className={getLinkClass}>Настройки</NavLink>
        </nav>
      </aside>

      <main className={styles.contentArea}>
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;