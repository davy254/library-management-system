import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useReadingList } from '../context/ReadingListContext'
import { getApiErrorMessage } from '../utils/apiErrors'

async function sendBorrowRequests(books) {
  const settled = await Promise.allSettled(
    books.map((book) => api.post('/borrow-requests', { bookId: book.id })),
  )

  return books.map((book, index) => {
    const result = settled[index]
    if (result.status === 'fulfilled') {
      return { book, ok: true }
    }

    const status = result.reason?.response?.status
    return {
      book,
      ok: false,
      status,
      message:
        status === 401
          ? 'Your session has expired. Please log in again.'
          : getApiErrorMessage(
              result.reason,
              'Could not send this request. Please try again.',
            ),
    }
  })
}

function ReadingListPage() {
  const { books, count, removeBook, clearList } = useReadingList()
  const { isAuthenticated, logout } = useAuth()
  const location = useLocation()
  const [submitting, setSubmitting] = useState(false)
  const [outcomes, setOutcomes] = useState(null)

  const sent = outcomes?.filter((outcome) => outcome.ok) ?? []
  const failed = outcomes?.filter((outcome) => !outcome.ok) ?? []

  const handleClear = () => {
    const noun = count === 1 ? 'book' : 'books'
    if (window.confirm(`Remove all ${count} ${noun} from your reading list?`)) {
      clearList()
    }
  }

  const handleRequest = async () => {
    if (submitting || count === 0) return

    setSubmitting(true)
    setOutcomes(null)

    const results = await sendBorrowRequests(books)

    results
      .filter((result) => result.ok)
      .forEach((result) => removeBook(result.book.id))

    if (results.some((result) => result.status === 401)) {
      logout()
    }

    setOutcomes(results)
    setSubmitting(false)
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Your reading list</h1>
          <p className="mt-1 text-slate-600">
            {count} {count === 1 ? 'book' : 'books'} saved on this device.
          </p>
        </div>

        {count > 0 && (
          <button
            type="button"
            onClick={handleClear}
            disabled={submitting}
            className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50"
          >
            Clear all
          </button>
        )}
      </div>

      {outcomes && (
        <div
          role="status"
          className="mb-6 space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          {sent.length > 0 && (
            <p className="text-sm text-green-800">
              <span className="font-semibold">
                {sent.length} {sent.length === 1 ? 'request' : 'requests'} sent.
              </span>{' '}
              A librarian will review {sent.length === 1 ? 'it' : 'them'}.{' '}
              <Link to="/my-requests" className="font-medium underline">
                View my requests
              </Link>
            </p>
          )}

          {failed.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-red-700">
                {failed.length} could not be sent (still on your list):
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-red-700">
                {failed.map((outcome) => (
                  <li key={outcome.book.id}>
                    <span className="font-medium">{outcome.book.title}</span>:{' '}
                    {outcome.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            onClick={() => setOutcomes(null)}
            className="text-sm text-slate-500 underline hover:text-slate-700"
          >
            Dismiss
          </button>
        </div>
      )}

      {count > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
          <p className="text-sm text-indigo-900">
            Ready to borrow? Send a request for every book on this list.
          </p>

          {isAuthenticated ? (
            <button
              type="button"
              onClick={handleRequest}
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-indigo-300"
            >
              {submitting
                ? 'Sending…'
                : `Request ${count} ${count === 1 ? 'book' : 'books'}`}
            </button>
          ) : (
            <Link
              to="/login"
              state={{ from: location }}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Log in to request
            </Link>
          )}
        </div>
      )}

      {count === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-12 text-center">
          <p className="font-medium text-slate-700">Your reading list is empty.</p>
          <p className="mt-1 text-sm text-slate-500">
            Use the “+ Reading list” button on any book to save it here.
          </p>
          <Link
            to="/"
            className="mt-4 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-800"
          >
            Browse the catalog →
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {books.map((book) => (
            <li
              key={book.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="min-w-0">
                <Link
                  to={`/books/${book.id}`}
                  className="block truncate font-semibold text-slate-900 hover:text-indigo-600"
                >
                  {book.title}
                </Link>
                <p className="truncate text-sm text-slate-600">
                  by {book.author}
                  {book.genreName ? ` · ${book.genreName}` : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={() => removeBook(book.id)}
                disabled={submitting}
                aria-label={`Remove ${book.title} from reading list`}
                className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

export default ReadingListPage