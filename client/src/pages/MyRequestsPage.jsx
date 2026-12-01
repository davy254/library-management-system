import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import api from '../api/client'
import { getApiErrorMessage } from '../utils/apiErrors'
import PayFine from '../components/PayFine'

const STATUS_LABELS = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RETURNED: 'Returned',
}

const STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-800',
  APPROVED: 'bg-green-50 text-green-800',
  REJECTED: 'bg-red-50 text-red-700',
  RETURNED: 'bg-slate-100 text-slate-700',
}

const formatDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

function MyRequestsPage() {
  const [requests, setRequests] = useState([])
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    setStatus('loading')

    api
      .get('/borrow-requests/mine', { signal: controller.signal })
      .then((res) => {
        setRequests(res.data)
        setStatus('ready')
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        setMessage(
          getApiErrorMessage(err, 'The server could not load your requests.'),
        )
        setStatus('error')
      })

    return () => controller.abort()
  }, [attempt])

    // Reloads the list without the "Loading…" screen, so the success message stays visible.
  const refreshRequests = () => {
    api
      .get('/borrow-requests/mine')
      .then((res) => setRequests(res.data))
      .catch(() => {})
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-3xl font-bold">My borrow requests</h1>
      <p className="mt-1 text-slate-600">
        Track what you have asked to borrow and what is due back.
      </p>

      <div className="mt-6">
        {status === 'loading' && (
          <p role="status" className="py-12 text-center text-slate-500">
            Loading your requests…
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

        {status === 'ready' && requests.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-12 text-center">
            <p className="font-medium text-slate-700">No borrow requests yet.</p>
            <Link
              to="/"
              className="mt-3 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-800"
            >
              Browse the catalog →
            </Link>
          </div>
        )}

        {status === 'ready' && requests.length > 0 && (
          <ul className="space-y-3">
            {requests.map((request) => (
              <li
                key={request.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/books/${request.book.id}`}
                      className="font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {request.book.title}
                    </Link>
                    <p className="text-sm text-slate-600">by {request.book.author}</p>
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
                    <dd className="inline">{formatDate(request.requestedAt)}</dd>
                  </div>
                  {request.dueDate && (
                    <div>
                      <dt className="inline text-slate-500">Due </dt>
                      <dd className="inline">{formatDate(request.dueDate)}</dd>
                    </div>
                  )}
                  {request.returnedAt && (
                    <div>
                      <dt className="inline text-slate-500">Returned </dt>
                      <dd className="inline">{formatDate(request.returnedAt)}</dd>
                    </div>
                  )}
                </dl>

                {request.fineAmount > 0 && (
                  <div className="mt-3 space-y-2">
                    <p
                      className={`rounded-lg px-3 py-2 text-sm ${
                        request.finePaidAt
                          ? 'bg-green-50 text-green-800'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      Fine: KES {request.fineAmount.toLocaleString()} ·{' '}
                      {request.finePaidAt ? 'Paid' : 'Unpaid'}
                    </p>
                    <PayFine request={request} onPaid={refreshRequests} />
                  </div>
                )}

                {request.decisionNote && (
                  <p className="mt-3 text-sm text-slate-600">
                    <span className="font-medium">Librarian’s note:</span>{' '}
                    {request.decisionNote}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}

export default MyRequestsPage