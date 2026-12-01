import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useReadingList } from '../context/ReadingListContext'

const linkClass = ({ isActive }) =>
  `inline-flex items-center rounded-md px-3 py-2 text-sm font-medium transition ${
    isActive
      ? 'bg-indigo-50 text-indigo-700'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`

function Navbar() {
  const { count } = useReadingList()
  const { isAuthenticated, user, logout } = useAuth()

  return (
    <header className="border-b border-slate-200 bg-white">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-3"
      >
        <Link to="/" className="text-xl font-bold text-indigo-600">
          Library Catalog
        </Link>

        <div className="flex flex-wrap items-center gap-1">
          <NavLink to="/" end className={linkClass}>
            Catalog
          </NavLink>

          <NavLink to="/reading-list" className={linkClass}>
            Reading list
            <span
              aria-hidden="true"
              className="ml-2 inline-flex min-w-6 items-center justify-center rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white"
            >
              {count}
            </span>
            <span className="sr-only">
              , {count} {count === 1 ? 'book' : 'books'} saved
            </span>
          </NavLink>

          <NavLink to="/book-space" className={linkClass}>
            Book a space
          </NavLink>

          {isAuthenticated ? (
            <>
              <NavLink to="/my-requests" className={linkClass}>
                My requests
              </NavLink>
              <NavLink to="/my-bookings" className={linkClass}>
                My bookings
              </NavLink>

              {user?.role === 'LIBRARIAN' && (
                <NavLink to="/admin" className={linkClass}>
                  Admin
                </NavLink>
              )}

              <span className="hidden px-2 text-sm text-slate-500 lg:inline">
                {user?.name ?? 'Account'}
              </span>
              <button
                type="button"
                onClick={logout}
                className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={linkClass}>
                Log in
              </NavLink>
              <NavLink to="/register" className={linkClass}>
                Register
              </NavLink>
            </>
          )}
        </div>
      </nav>
    </header>
  )
}

export default Navbar