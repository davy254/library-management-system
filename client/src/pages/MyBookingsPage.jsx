import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { getApiErrorMessage } from '../utils/apiErrors'

const LIBRARY_TIME_ZONE = 'Africa/Nairobi'

const formatDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, {
    timeZone: LIBRARY_TIME_ZONE,
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: LIBRARY_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  })

function BookingCard({ booking, cancellable, cancelling, error, onCancel }) {
  const ended = new Date(booking.endsAt).getTime() <= Date.now()
  const cancelled = booking.status === 'CANCELLED'

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-slate-900">{booking.space.name}</p>
          <p className="text-sm text-slate-600">
            {formatDate(booking.startsAt)} · {formatTime(booking.startsAt)} –{' '}
            {formatTime(booking.endsAt)}
          </p>
        </div>

        {cancelled ? (
          <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
            Cancelled
          </span>
        ) : ended ? (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            Completed
          </span>
        ) : (
          <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-800">
            Confirmed
          </span>
        )}
      </div>

      {cancellable && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => onCancel(booking)}
            disabled={cancelling}
            className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50"
          >
            {cancelling ? 'Cancelling…' : 'Cancel booking'}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </li>
  )
}

function MyBookingsPage() {
  const { logout } = useAuth()
  const [bookings, setBookings] = useState([])
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [cancellingId, setCancellingId] = useState(null)
  const [cancelError, setCancelError] = useState(null)

  useEffect(() => {
    const controller = new AbortController()

    setStatus('loading')

    api
      .get('/bookings/mine', { signal: controller.signal })
      .then((res) => {
        setBookings(res.data)
        setStatus('ready')
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        setMessage(getApiErrorMessage(err, 'The server could not load your bookings.'))
        setStatus('error')
      })

    return () => controller.abort()
  }, [attempt])

  const handleCancel = async (booking) => {
    if (cancellingId !== null) return
    if (!window.confirm(`Cancel your booking of ${booking.space.name}?`)) return

    setCancellingId(booking.id)
    setCancelError(null)

    try {
      const res = await api.patch(`/bookings/${booking.id}/cancel`)
      setBookings((prev) =>
        prev.map((item) => (item.id === booking.id ? res.data : item)),
      )
    } catch (err) {
      if (err.response?.status === 401) {
        logout()
        return
      }
      setCancelError({
        id: booking.id,
        message: getApiErrorMessage(err, 'Could not cancel this booking.'),
      })
    } finally {
      setCancellingId(null)
    }
  }

  const now = Date.now()
  const isUpcoming = (booking) =>
    booking.status === 'CONFIRMED' && new Date(booking.endsAt).getTime() > now

  const upcoming = bookings
    .filter(isUpcoming)
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
  const history = bookings.filter((booking) => !isUpcoming(booking))

  return (
    <main className="mx-auto max-w-3xl p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">My bookings</h1>
          <p className="mt-1 text-slate-600">Spaces you have reserved.</p>
        </div>
        <Link
          to="/book-space"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Book a space
        </Link>
      </div>

      <div className="mt-6">
        {status === 'loading' && (
          <p role="status" className="py-12 text-center text-slate-500">
            Loading your bookings…
          </p>
        )}

        {status === 'error' && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-6 text-center"
          >
            <p className="text-red-700">{message}</p>
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
            >
              Try again
            </button>
          </div>
        )}

        {status === 'ready' && bookings.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-12 text-center">
            <p className="font-medium text-slate-700">You have no bookings yet.</p>
            <Link
              to="/book-space"
              className="mt-3 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-800"
            >
              Book a space →
            </Link>
          </div>
        )}

        {status === 'ready' && bookings.length > 0 && (
          <div className="space-y-8">
            <section aria-labelledby="upcoming-heading">
              <h2 id="upcoming-heading" className="mb-3 text-lg font-semibold">
                Upcoming
              </h2>
              {upcoming.length === 0 ? (
                <p className="text-sm text-slate-500">Nothing coming up.</p>
              ) : (
                <ul className="space-y-3">
                  {upcoming.map((booking) => (
                    <BookingCard
                      key={booking.id}
                      booking={booking}
                      cancellable
                      cancelling={cancellingId === booking.id}
                      error={cancelError?.id === booking.id ? cancelError.message : ''}
                      onCancel={handleCancel}
                    />
                  ))}
                </ul>
              )}
            </section>

            {history.length > 0 && (
              <section aria-labelledby="history-heading">
                <h2 id="history-heading" className="mb-3 text-lg font-semibold">
                  Past and cancelled
                </h2>
                <ul className="space-y-3">
                  {history.map((booking) => (
                    <BookingCard key={booking.id} booking={booking} />
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  )
}

export default MyBookingsPage