import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import ProtectedRoute from './ProtectedRoute'

function AdminRoute({ children }) {
  const { user } = useAuth()

  return (
    <ProtectedRoute>
      {user?.role === 'LIBRARIAN' ? (
        children
      ) : (
        <main className="mx-auto max-w-xl p-6">
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-2xl font-bold">Librarians only</h1>
            <p className="mt-2 text-slate-600">
              You need a librarian account to manage borrow requests and bookings.
            </p>
            <Link
              to="/"
              className="mt-4 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-800"
            >
              Back to the catalog
            </Link>
          </div>
        </main>
      )}
    </ProtectedRoute>
  )
}

export default AdminRoute