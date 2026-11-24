import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import styles from './SignUpPage.module.css';
import { signUp } from '../api/auth';
import { ApiError } from '../api/client';

type SignUpForm = {
  name: string;
  email: string;
  password: string;
};

const initialForm: SignUpForm = {
  name: '',
  email: '',
  password: '',
};

const Signup = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState<SignUpForm>(initialForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const validate = (): string | null => {
    if (!form.name.trim()) return 'Введите имя';
    if (!form.email.trim()) return 'Введите электронную почту';
    if (form.password.length < 6) return 'Пароль должен содержать не менее 6 символов';
    return null;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      await signUp({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      setSuccess('Аккаунт создан. Теперь вы можете войти.');
      setForm(initialForm);
      setTimeout(() => navigate('/login'), 800);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Не удалось выполнить регистрацию. Попробуйте позже.');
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
        <p>Создайте аккаунт, чтобы получить доступ к управлению квартирой и общению с соседями.</p>
      </div>

      <div className={styles.formSide}>
        <div className={styles.formContainer}>
          <div className={styles.header}>
            <h1 className={styles.title}>Регистрация</h1>
            <p className={styles.subtitle}>Создайте аккаунт для управления домом</p>
          </div>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className="input-group">
              <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              <input
                className="input-field"
                id="name"
                type="text"
                name="name"
                placeholder="Введите имя"
                autoComplete="name"
                required
                value={form.name}
                onChange={handleChange}
                disabled={isSubmitting}
              />
            </div>

            <div className="input-group">
              <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                <polyline points="22,6 12,13 2,6"></polyline>
              </svg>
              <input
                className="input-field"
                id="email"
                type="email"
                name="email"
                placeholder="Электронная почта"
                autoComplete="email"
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
                autoComplete="new-password"
                required
                minLength={6}
                value={form.password}
                onChange={handleChange}
                disabled={isSubmitting}
              />
            </div>

            {error && <p role="alert">{error}</p>}
            {success && <p>{success}</p>}

            <button className="btn-primary" type="submit" style={{ marginTop: '20px' }} disabled={isSubmitting}>
              {isSubmitting ? 'Регистрация...' : 'Зарегистрироваться'}
            </button>
          </form>

          <div className={styles.footer}>
            Уже есть аккаунт? <Link to="/login">Войти</Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Signup;