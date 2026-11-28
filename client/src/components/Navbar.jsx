import { Link, NavLink } from 'react-router-dom'
import { useReadingList } from '../context/ReadingListContext'

const linkClass = ({ isActive }) =>
  `inline-flex items-center rounded-md px-3 py-2 text-sm font-medium transition ${
    isActive
      ? 'bg-indigo-50 text-indigo-700'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`

function Navbar() {
  const { count } = useReadingList()

  return (
    <header className="border-b border-slate-200 bg-white">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-3"
      >
        <Link to="/" className="text-xl font-bold text-indigo-600">
          Library Catalog
        </Link>

        <div className="flex items-center gap-1">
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
        </div>
      </nav>
    </header>
  )
}

export default Navbar