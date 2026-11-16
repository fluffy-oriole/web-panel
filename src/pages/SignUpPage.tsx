import { Link } from 'react-router-dom'
import type { FormEvent } from 'react';

function SingUpPage() {
    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    console.log('Попытка входа');
  };

  return (
    <div>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
        <h1>Зарегистрироваться</h1>

        <label htmlFor="email">Имя</label>
        <input
          id="name"
          type="text"
          name="text"
          placeholder="Введите имя аккаунта"
          autoComplete="email"
          required
        />

        <label htmlFor="email">Электронная почта</label>
        <input
          id="email"
          type="email"
          name="email"
          placeholder="Введите почту"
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

        <button type="submit">Зарегистрироваться</button>

        <div>
          Уже есть аккаунт? <Link to="/login">Войти</Link>
        </div>
      </form>
    </div>
  );
}

export default SingUpPage;