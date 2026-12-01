import { AuthProvider } from './context/AuthContext'
import { ReadingListProvider } from './context/ReadingListContext'
import Navbar from './components/Navbar'
import ProtectedRoute from './components/ProtectedRoute'
import HomePage from './pages/HomePage'
import BookDetail from './pages/BookDetail'
import ReadingListPage from './pages/ReadingListPage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import SpaceBookingPage from './pages/SpaceBookingPage'
import MyRequestsPage from './pages/MyRequestsPage'
import MyBookingsPage from './pages/MyBookingsPage'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import AdminRoute from './components/AdminRoute'
import AdminBorrowRequestsPage from './pages/AdminBorrowRequestsPage'
import AdminBookingsPage from './pages/AdminBookingsPage'
import AdminPaymentsPage from './pages/AdminPaymentsPage'


function App() {
  return (
    <AuthProvider>
      <ReadingListProvider>
        <div className="min-h-screen bg-slate-50 text-slate-900">
          <Navbar />

          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/books/:id" element={<BookDetail />} />
            <Route path="/reading-list" element={<ReadingListPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/book-space"
              element={
                <ProtectedRoute>
                  <SpaceBookingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-requests"
              element={
                <ProtectedRoute>
                  <MyRequestsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-bookings"
              element={
                <ProtectedRoute>
                  <MyBookingsPage />
                </ProtectedRoute>
              }
            />
            <Route path="/admin" element={<Navigate to="/admin/requests" replace />} />
            <Route
              path="/admin/requests"
              element={
                <AdminRoute>
                  <AdminBorrowRequestsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/bookings"
              element={
                <AdminRoute>
                  <AdminBookingsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/payments"
              element={
                <AdminRoute>
                  <AdminPaymentsPage />
                </AdminRoute>
              }
            />
            <Route
              path="*"
              element={
                <main className="mx-auto max-w-3xl p-6">
                  <h1 className="text-2xl font-bold">Page not found</h1>
                  <Link to="/" className="text-indigo-600 underline">
                    Back to the catalog
                  </Link>
                </main>
              }
            />
          </Routes>
        </div>
      </ReadingListProvider>
    </AuthProvider>
  )
}

export default App