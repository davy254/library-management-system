import { useEffect, useState } from 'react'
import axios from 'axios'
import api from '../api/client'
import AdminTabs from '../components/AdminTabs'
import FormField from '../components/FormField'
import Pagination from '../components/Pagination'
import { useAuth } from '../context/AuthContext'
import { getApiErrorMessage } from '../utils/apiErrors'
import { formatLibraryDate, formatLibraryTime } from '../utils/dates'

const PAGE_SIZE = 10
const DEFAULT_FILTERS = { spaceId: '', status: 'ALL', date: '', upcoming: true }

function buildParams(filters, page) {
  const params = { page, limit: PAGE_SIZE }
  if (filters.spaceId) params.spaceId = filters.spaceId
  if (filters.upcoming) {
    params.upcoming = 'true'
  } else if (filters.status !== 'ALL') {
    params.status = filters.status
  }
  if (filters.date) params.date = filters.date
  return params
}

function AdminBookingsPage() {
  const { logout } = useAuth()
  const [spaces, setSpaces] = useState([])
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [page, setPage] = useState(1)
  const [result, setResult] = useState({ data: [], meta: null })
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busyId, setBusyId] = useState(null)
  const [rowError, setRowError] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    api
      .get('/spaces', { signal: controller.signal })
      .then((res) => setSpaces(res.data))
      .catch(() => {})

    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    setStatus('loading')

    api
      .get('/admin/bookings', {
        params: buildParams(filters, page),
        signal: controller.signal,
      })
      .then((res) => {
        setResult(res.data)
        setStatus('ready')
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        setMessage(getApiErrorMessage(err, 'The server could not load the bookings.'))
        setStatus('error')
      })

    return () => controller.abort()
  }, [filters, page, attempt])

  useEffect(() => {
    if (status === 'ready' && result.data.length === 0 && page > 1) {
      setPage(page - 1)
    }
  }, [status, result, page])

  const changeFilter = (name, value) => {
    setFilters((prev) => ({ ...prev, [name]: value }))
    setPage(1)
    setNotice('')
    setRowError(null)
  }

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS)
    setPage(1)
    setNotice('')
  }

  const handleCancel = async (booking) => {
    if (busyId !== null) return
    const when = `${formatLibraryDate(booking.startsAt)}, ${formatLibraryTime(booking.startsAt)}`
    if (!window.confirm(`Cancel ${booking.user.name}’s booking of ${booking.space.name} on ${when}?`)) {
      return
    }

    setBusyId(booking.id)
    setRowError(null)
    setNotice('')

    try {
      await api.patch(`/bookings/${booking.id}/cancel`)
      setNotice(`Cancelled ${booking.user.name}’s booking of ${booking.space.name}.`)
      setAttempt((n) => n + 1)
    } catch (err) {
      if (err.response?.status === 401) {
        logout()
        return
      }
      setRowError({
        id: booking.id,
        message: getApiErrorMessage(err, 'Could not cancel this booking.'),
      })
      if (err.response?.status === 409) {
        setAttempt((n) => n + 1)
      }
    } finally {
      setBusyId(null)
    }
  }

  const now = Date.now()

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="text-3xl font-bold">Bookings</h1>
      <p className="mt-1 mb-6 text-slate-600">
        See who has reserved each space, and cancel bookings when needed.
      </p>

      <AdminTabs />

      <div className="mb-6 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2">
        <FormField
          as="select"
          id="spaceId"
          label="Space"
          value={filters.spaceId}
          onChange={(e) => changeFilter('spaceId', e.target.value)}
        >
          <option value="">All spaces</option>
          {spaces.map((space) => (
            <option key={space.id} value={space.id}>
              {space.name}
            </option>
          ))}
        </FormField>

        <FormField
          id="date"
          label="Date"
          type="date"
          value={filters.date}
          onChange={(e) => changeFilter('date', e.target.value)}
        />

        <FormField
          as="select"
          id="status"
          label="Status"
          value={filters.status}
          disabled={filters.upcoming}
          hint={filters.upcoming ? 'Upcoming bookings are always confirmed ones.' : undefined}
          onChange={(e) => changeFilter('status', e.target.value)}
        >
          <option value="ALL">All</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="CANCELLED">Cancelled</option>
        </FormField>

        <div className="flex flex-col justify-end gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={filters.upcoming}
              onChange={(e) => changeFilter('upcoming', e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Upcoming only (not yet finished)
          </label>
          <button
            type="button"
            onClick={resetFilters}
            className="self-start text-sm text-slate-500 underline hover:text-slate-700"
          >
            Reset filters
          </button>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
        >
          {notice}
        </p>
      )}

      {status === 'loading' && (
        <p role="status" className="py-12 text-center text-slate-500">
          Loading bookings…
        </p>
      )}

      {status === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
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

      {status === 'ready' && result.data.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 p-12 text-center">
          <p className="font-medium text-slate-700">No bookings match these filters.</p>
        </div>
      )}

      {status === 'ready' && result.data.length > 0 && (
        <>
          <p className="mb-3 text-sm text-slate-500">
            {result.meta.total} {result.meta.total === 1 ? 'booking' : 'bookings'}
          </p>

          <ul className="space-y-3">
            {result.data.map((booking) => {
              const ended = new Date(booking.endsAt).getTime() <= now
              const cancelled = booking.status === 'CANCELLED'

              return (
                <li
                  key={booking.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{booking.space.name}</p>
                      <p className="text-sm text-slate-600">
                        {formatLibraryDate(booking.startsAt)} ·{' '}
                        {formatLibraryTime(booking.startsAt)} –{' '}
                        {formatLibraryTime(booking.endsAt)}
                      </p>
                      <p className="mt-1 text-sm text-slate-600">
                        Booked by <span className="font-medium">{booking.user.name}</span>{' '}
                        ({booking.user.email})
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

                  {!cancelled && !ended && (
                    <div className="mt-4">
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleCancel(booking)}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50"
                      >
                        {busyId === booking.id ? 'Cancelling…' : 'Cancel booking'}
                      </button>
                    </div>
                  )}

                  {rowError?.id === booking.id && (
                    <p role="alert" className="mt-3 text-sm text-red-700">
                      {rowError.message}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>

          <Pagination
            page={result.meta.page}
            totalPages={result.meta.totalPages}
            onChange={setPage}
            disabled={status !== 'ready'}
          />
        </>
      )}
    </main>
  )
}

export default AdminBookingsPage