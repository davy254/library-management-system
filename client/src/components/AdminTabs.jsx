import { NavLink } from 'react-router-dom'

const tabClass = ({ isActive }) =>
  `rounded-lg px-4 py-2 text-sm font-medium transition ${
    isActive
      ? 'bg-indigo-600 text-white'
      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
  }`

function AdminTabs() {
  return (
    <nav aria-label="Admin sections" className="mb-6 flex gap-2">
      <NavLink to="/admin/requests" className={tabClass}>
        Borrow requests
      </NavLink>
      <NavLink to="/admin/bookings" className={tabClass}>
        Bookings
      </NavLink>
      <NavLink to="/admin/payments" className={tabClass}>
        Fine payments
      </NavLink>
    </nav>
  )
}

export default AdminTabs