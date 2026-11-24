import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import styles from './LoginPage.module.css';
import { login } from '../api/auth';
import { ApiError } from '../api/client';

type LoginForm = {
  email: string;
  password: string;
};

const initialForm: LoginForm = {
  email: '',
  password: '',
};

const Login = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState<LoginForm>(initialForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!form.email.trim() || !form.password) {
      setError('Введите логин/email и пароль');
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await login({
        login: form.email.trim(),
        password: form.password,
      });

      const accessToken = data.access_token ?? data.access ?? data.token;
      const refreshToken = data.refresh_token ?? data.refresh;
      if (accessToken) localStorage.setItem('access_token', String(accessToken));
      if (refreshToken) localStorage.setItem('refresh_token', String(refreshToken));

      navigate('/');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Не удалось войти. Попробуйте позже.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.pageWrapper}>
      <div className={styles.brandSide}>
        <svg width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
          <polyline points="9 22 9 12 15 12 15 22"></polyline>
        </svg>
        <h2>Мой ЖК</h2>
        <p>Управляйте своим домом, вызывайте консьержа и оплачивайте счета в одном месте.</p>
      </div>

      <div className={styles.formSide}>
        <div className={styles.formContainer}>
          <div className={styles.logoContainer}>
            <svg className={styles.logoIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
          </div>
          
          <h1 className={styles.title}>Вход в аккаунт</h1>
          <p className={styles.subtitle}>Приложение жильца</p>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className="input-group">
              <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              <input
                className="input-field"
                id="email"
                type="text"
                name="email"
                placeholder="Телефон или email"
                autoComplete="username"
                required
                value={form.email}
                onChange={handleChange}
                disabled={isSubmitting}
              />
            </div>

            <div className="input-group">
              <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
              </svg>
              <input
                className="input-field"
                id="password"
                type="password"
                name="password"
                placeholder="Пароль"
                autoComplete="current-password"
                required
                value={form.password}
                onChange={handleChange}
                disabled={isSubmitting}
              />
            </div>

            {error && <p role="alert">{error}</p>}

            <button className="btn-primary" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Вход...' : 'Войти'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Login;