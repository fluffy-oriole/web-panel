import { House, LogOut } from 'lucide-react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import { allowedRoles } from '../roles';
import styles from './MainLayout.module.css';

const Layout = () => {
  const navigate = useNavigate();
  const isLoggedIn = Boolean(localStorage.getItem('access_token'));

  const rawUser = localStorage.getItem('user');
  const user = rawUser ? JSON.parse(rawUser) : null;
  const role = user?.role;
  const hasAccess = isLoggedIn && allowedRoles.includes(role);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    navigate('/login');
  };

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

        {hasAccess && (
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
        )}

        {isLoggedIn && (
          <div className={styles.userBlock}>
            <div>
              <div className={styles.userName}>{user?.name || user?.login || 'Пользователь'}</div>
              <div className={styles.userRole}>{user?.role || ''}</div>
            </div>
            <button type="button" className={styles.logoutButton} onClick={handleLogout}>
              <LogOut size={18} />
              Выйти
            </button>
          </div>
        )}
      </aside>

      <main className={styles.contentArea}>
        {hasAccess ? (
          <Outlet />
        ) : (
          <div className={styles.authRequired}>
            <h1>{isLoggedIn ? 'Нет доступа' : 'Требуется авторизация'}</h1>
            <p>
              {isLoggedIn
                ? 'Ваша роль не имеет доступа к панели управляющей компании.'
                : 'Войдите в аккаунт, чтобы просматривать этот раздел.'}
            </p>
            <Link to="/login" className={styles.loginButton}>
              {isLoggedIn ? 'Войти под другой ролью' : 'Войти'}
            </Link>
          </div>
        )}
      </main>
    </div>
  );
};

export default Layout;