import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, House, Lock, User } from 'lucide-react';
import styles from './LoginPage.module.css';
import { login } from '../api/auth';
import { allowedRoles } from '../roles';

type LoginForm = {
  login: string;
  password: string;
};

const initialForm: LoginForm = {
  login: '',
  password: '',
};

const Login = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState<LoginForm>(initialForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setError(null);
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!form.login.trim() || !form.password) {
      setError('Введите логин и пароль');
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await login({
        login: form.login.trim(),
        password: form.password,
      });

      const role = data.user?.role;
      if (!allowedRoles.includes(role)) {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('user');
        setError('Ваша роль не имеет доступа к панели управляющей компании');
        return;
      }

      localStorage.setItem('access_token', data.access_token);
      localStorage.setItem('refresh_token', data.refresh_token);
      localStorage.setItem('user', JSON.stringify(data.user));

      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти. Попробуйте позже.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.pageWrapper}>
      <Link to="/" className={styles.backButton}>
        <ArrowLeft size={18} />
        На главную
      </Link>

      <div className={styles.brandSide}>
        <House size={100} strokeWidth={1.5} />
        <h2>Мой ЖК</h2>
        <p>Управляйте своим домом, вызывайте консьержа и оплачивайте счета в одном месте.</p>
      </div>

      <div className={styles.formSide}>
        <div className={styles.formContainer}>
          <div className={styles.logoContainer}>
            <House className={styles.logoIcon} size={40} />
          </div>

          <h1 className={styles.title}>Вход в аккаунт</h1>
          <p className={styles.subtitle}>Приложение жильца</p>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className="input-group">
              <User className="input-icon" size={20} />
              <input
                className="input-field"
                id="login"
                type="text"
                name="login"
                placeholder="Логин"
                autoComplete="username"
                required
                value={form.login}
                onChange={handleChange}
                disabled={isSubmitting}
              />
            </div>

            <div className="input-group">
              <Lock className="input-icon" size={20} />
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

            {error && <p className={styles.errorMessage} role="alert">{error}</p>}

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
