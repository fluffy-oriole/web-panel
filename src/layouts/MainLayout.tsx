import { Outlet, Link } from 'react-router-dom'

function MainLayout() {
    return (
        <>
            <nav style={{display: 'flex', flexDirection: 'row', gap: '16px'}}>
                <Link to='/'>Главная</Link>
                <Link to='/login'>Войти</Link>
                <Link to='/signup'>Зарегистрироваться</Link>
                <Link to='/profile'>Профиль</Link>
            </nav>
            <Outlet />
        </>
    )
}

export default MainLayout;