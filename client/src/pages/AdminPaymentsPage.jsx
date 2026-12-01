import { useEffect, useState } from 'react'
import axios from 'axios'
import api from '../api/client'
import AdminTabs from '../components/AdminTabs'
import Pagination from '../components/Pagination'
import { getApiErrorMessage } from '../utils/apiErrors'
import { formatLibraryDate, formatLibraryTime } from '../utils/dates'

const PAGE_SIZE = 10

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'SUCCESS', label: 'Paid' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'PENDING', label: 'Pending' },
]

const STATUS_LABELS = { SUCCESS: 'Paid', FAILED: 'Failed', PENDING: 'Pending' }

const STATUS_STYLES = {
  SUCCESS: 'bg-green-50 text-green-800',
  FAILED: 'bg-red-50 text-red-700',
  PENDING: 'bg-amber-50 text-amber-800',
}

function AdminPaymentsPage() {
  const [filter, setFilter] = useState('ALL')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState({
    data: [],
    meta: { total: 0, page: 1, totalPages: 1, collected: 0 },
  })
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    setStatus('loading')

    const params = { page, limit: PAGE_SIZE }
    if (filter !== 'ALL') params.status = filter

    api
      .get('/admin/fine-payments', { params, signal: controller.signal })
      .then((res) => {
        setResult(res.data)
        setStatus('ready')
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        setMessage(getApiErrorMessage(err, 'The server could not load the payments.'))
        setStatus('error')
      })

    return () => controller.abort()
  }, [filter, page, attempt])

  const changeFilter = (value) => {
    setFilter(value)
    setPage(1)
  }

  return (
    <main className="mx-auto max-w-5xl p-6">
      <h1 className="text-3xl font-bold">Admin</h1>
      <p className="mt-1 mb-4 text-slate-600">
        Fine payments made through M-Pesa.
      </p>

      <AdminTabs />

      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <label htmlFor="payment-filter" className="block text-sm font-medium text-slate-700">
            Status
          </label>
          <select
            id="payment-filter"
            value={filter}
            onChange={(e) => changeFilter(e.target.value)}
            className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        {status === 'ready' && (
          <p className="rounded-lg bg-green-50 px-4 py-2 text-sm font-medium text-green-800">
            Total collected: KES {result.meta.collected.toLocaleString()}
          </p>
        )}
      </div>

      {status === 'loading' && (
        <p role="status" className="py-12 text-center text-slate-500">
          Loading payments…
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
        <p className="rounded-xl border border-dashed border-slate-300 p-12 text-center text-slate-600">
          No payments match this filter.
        </p>
      )}

      {status === 'ready' && result.data.length > 0 && (
        <>
          <ul className="space-y-3">
            {result.data.map((payment) => (
              <li
                key={payment.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      KES {payment.amount.toLocaleString()} · {payment.book.title}
                    </p>
                    <p className="text-sm text-slate-600">
                      {payment.user.name} ({payment.user.email})
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_STYLES[payment.status]}`}
                  >
                    {STATUS_LABELS[payment.status]}
                  </span>
                </div>

                <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
                  <div>
                    <dt className="inline text-slate-500">Started </dt>
                    <dd className="inline">
                      {formatLibraryDate(payment.createdAt)} {formatLibraryTime(payment.createdAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline text-slate-500">Phone </dt>
                    <dd className="inline">{payment.phoneMasked}</dd>
                  </div>
                  {payment.mpesaReceipt && (
                    <div>
                      <dt className="inline text-slate-500">Receipt </dt>
                      <dd className="inline font-mono">{payment.mpesaReceipt}</dd>
                    </div>
                  )}
                </dl>

                {payment.status === 'FAILED' && payment.resultDesc && (
                  <p className="mt-3 text-sm text-red-700">{payment.resultDesc}</p>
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

export default AdminPaymentsPage