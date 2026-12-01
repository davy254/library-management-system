import { useEffect, useState } from 'react'
import axios from 'axios'
import api from '../api/client'
import AdminTabs from '../components/AdminTabs'
import Pagination from '../components/Pagination'
import { useAuth } from '../context/AuthContext'
import { getApiErrorMessage } from '../utils/apiErrors'
import { formatLibraryDate } from '../utils/dates'

const PAGE_SIZE = 10

const FILTERS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'On loan' },
  { value: 'OVERDUE', label: 'Overdue' },
  { value: 'RETURNED', label: 'Returned' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ALL', label: 'All' },
]

const STATUS_LABELS = {
  PENDING: 'Pending',
  APPROVED: 'On loan',
  REJECTED: 'Rejected',
  RETURNED: 'Returned',
}

const STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-800',
  APPROVED: 'bg-green-50 text-green-800',
  REJECTED: 'bg-red-50 text-red-700',
  RETURNED: 'bg-slate-100 text-slate-700',
}

function buildParams(filter, page) {
  const params = { page, limit: PAGE_SIZE }
  if (filter === 'OVERDUE') {
    params.overdue = 'true'
  } else if (filter !== 'ALL') {
    params.status = filter
  }
  return params
}

function describeOutcome(updated) {
  const title = `“${updated.book.title}”`
  if (updated.status === 'APPROVED') {
    return `Approved ${title} for ${updated.user.name}. Due ${formatLibraryDate(updated.dueDate)}.`
  }
  if (updated.status === 'REJECTED') {
    return `Rejected the request for ${title}.`
  }
  return updated.fineAmount > 0
    ? `Marked ${title} as returned. Fine charged: KES ${updated.fineAmount.toLocaleString()}.`
    : `Marked ${title} as returned. No fine.`
}

function AdminBorrowRequestsPage() {
  const { logout } = useAuth()
  const [filter, setFilter] = useState('PENDING')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState({ data: [], meta: null })
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busyId, setBusyId] = useState(null)
  const [rowError, setRowError] = useState(null)
  const [notice, setNotice] = useState('')
  const [rejectingId, setRejectingId] = useState(null)
  const [rejectNote, setRejectNote] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    setStatus('loading')

    api
      .get('/admin/borrow-requests', {
        params: buildParams(filter, page),
        signal: controller.signal,
      })
      .then((res) => {
        setResult(res.data)
        setStatus('ready')
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        setMessage(getApiErrorMessage(err, 'The server could not load the requests.'))
        setStatus('error')
      })

    return () => controller.abort()
  }, [filter, page, attempt])

  // If the last item on the last page was just handled, step back a page.
  useEffect(() => {
    if (status === 'ready' && result.data.length === 0 && page > 1) {
      setPage(page - 1)
    }
  }, [status, result, page])

  const changeFilter = (value) => {
    setFilter(value)
    setPage(1)
    setNotice('')
    setRowError(null)
    setRejectingId(null)
  }

  const decide = async (request, body) => {
    if (busyId !== null) return

    setBusyId(request.id)
    setRowError(null)
    setNotice('')

    try {
      const res = await api.patch(`/admin/borrow-requests/${request.id}`, body)
      setNotice(describeOutcome(res.data))
      setRejectingId(null)
      setRejectNote('')
      setAttempt((n) => n + 1)
    } catch (err) {
      if (err.response?.status === 401) {
        logout()
        return
      }
      setRowError({
        id: request.id,
        message: getApiErrorMessage(err, 'Could not update this request.'),
      })
      if (err.response?.status === 409) {
        setAttempt((n) => n + 1)
      }
    } finally {
      setBusyId(null)
    }
  }

  const handleReturn = (request) => {
    const warning = request.isOverdue ? ' It is overdue, so a fine will be charged.' : ''
    if (window.confirm(`Mark “${request.book.title}” as returned?${warning}`)) {
      decide(request, { status: 'RETURNED' })
    }
  }

  const handleReject = (request) => {
    const body = { status: 'REJECTED' }
    if (rejectNote.trim()) {
      body.decisionNote = rejectNote.trim()
    }
    decide(request, body)
  }

  const activeLabel = FILTERS.find((item) => item.value === filter)?.label.toLowerCase()

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="text-3xl font-bold">Borrow requests</h1>
      <p className="mt-1 mb-6 text-slate-600">
        Review requests, approve or reject them, and record returns.
      </p>

      <AdminTabs />

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={filter === item.value}
            onClick={() => changeFilter(item.value)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              filter === item.value
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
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
          Loading requests…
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
          <p className="font-medium text-slate-700">No {activeLabel} requests.</p>
        </div>
      )}

      {status === 'ready' && result.data.length > 0 && (
        <>
          <p className="mb-3 text-sm text-slate-500">
            {result.meta.total} {result.meta.total === 1 ? 'request' : 'requests'}
          </p>

          <ul className="space-y-3">
            {result.data.map((request) => (
              <li
                key={request.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{request.book.title}</p>
                    <p className="text-sm text-slate-600">by {request.book.author}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      Requested by <span className="font-medium">{request.user.name}</span>{' '}
                      ({request.user.email})
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {request.isOverdue && (
                      <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-semibold text-white">
                        Overdue
                      </span>
                    )}
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_STYLES[request.status]}`}
                    >
                      {STATUS_LABELS[request.status]}
                    </span>
                  </div>
                </div>

                <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
                  <div>
                    <dt className="inline text-slate-500">Requested </dt>
                    <dd className="inline">{formatLibraryDate(request.requestedAt)}</dd>
                  </div>
                  {request.dueDate && (
                    <div>
                      <dt className="inline text-slate-500">Due </dt>
                      <dd className="inline">{formatLibraryDate(request.dueDate)}</dd>
                    </div>
                  )}
                  {request.returnedAt && (
                    <div>
                      <dt className="inline text-slate-500">Returned </dt>
                      <dd className="inline">{formatLibraryDate(request.returnedAt)}</dd>
                    </div>
                  )}
                </dl>

                {request.note && (
                  <p className="mt-3 text-sm text-slate-600">
                    <span className="font-medium">Patron’s note:</span> {request.note}
                  </p>
                )}
                {request.decisionNote && (
                  <p className="mt-1 text-sm text-slate-600">
                    <span className="font-medium">Decision note:</span> {request.decisionNote}
                  </p>
                )}
                {request.fineAmount > 0 && (
                  <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                    Fine: KES {request.fineAmount.toLocaleString()} ·{' '}
                    {request.finePaidAt ? 'Paid' : 'Unpaid'}
                  </p>
                )}

                {request.status === 'PENDING' && rejectingId !== request.id && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => decide(request, { status: 'APPROVED' })}
                      className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2 disabled:opacity-50"
                    >
                      {busyId === request.id ? 'Working…' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => {
                        setRejectingId(request.id)
                        setRejectNote('')
                        setRowError(null)
                      }}
                      className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}

                {request.status === 'PENDING' && rejectingId === request.id && (
                  <div className="mt-4">
                    <label
                      htmlFor={`reject-${request.id}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Reason (optional, shown to the patron)
                    </label>
                    <input
                      id={`reject-${request.id}`}
                      type="text"
                      maxLength={300}
                      value={rejectNote}
                      onChange={(e) => setRejectNote(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                    />
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => handleReject(request)}
                        className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {busyId === request.id ? 'Working…' : 'Confirm rejection'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingId(null)}
                        className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {request.status === 'APPROVED' && (
                  <div className="mt-4">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => handleReturn(request)}
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-50"
                    >
                      {busyId === request.id ? 'Working…' : 'Mark returned'}
                    </button>
                  </div>
                )}

                {rowError?.id === request.id && (
                  <p role="alert" className="mt-3 text-sm text-red-700">
                    {rowError.message}
                  </p>
                )}
              </li>
            ))}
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

export default AdminBorrowRequestsPage