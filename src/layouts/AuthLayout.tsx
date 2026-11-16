import { Outlet, Link } from 'react-router-dom'

function AuthLayout() {
    return (
        <>
            <nav>
                <Link to='/'>На главную</Link>
            </nav>
            <Outlet />
        </>

    )
}

export default AuthLayout;