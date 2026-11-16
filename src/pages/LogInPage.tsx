import { Link } from 'react-router-dom';
import type { FormEvent } from 'react';

function LogInPage() {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    console.log('Попытка входа');
  };

  return (
    <div>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
        <h1>Вход в аккаунт</h1>

        <label htmlFor="email">Электронная почта</label>
        <input
          id="email"
          type="email"
          name="email"
          placeholder="example@mail.com"
          autoComplete="email"
          required
        />

        <label htmlFor="password">Пароль</label>
        <input 
          id="password"
          type="password"
          name="password"
          placeholder="Введите пароль"
          autoComplete="current-password"
          required
        />

        <button type="submit">Войти</button>

        <div>
          Нет аккаунта? <Link to="/signup">Зарегистрироваться</Link>
        </div>
      </form>
    </div>
  );
}

export default LogInPage;