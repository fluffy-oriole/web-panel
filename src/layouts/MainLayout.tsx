import React from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import styles from './MainLayout.module.css';

const Layout = () => {
  const getLinkClass = ({ isActive }) => 
    isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink;

  return (
    <div className={styles.layoutWrapper}>
      {/* Боковая панель */}
      <aside className={styles.sidebar}>
        <Link to="/" className={styles.logoArea}>
          <div className={styles.logoIconWrapper}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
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