import { useReadingList } from '../context/ReadingListContext'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axios from 'axios'
import api from '../api/client'
import BookReviews from '../components/BookReviews'
import StarRating from '../components/StarRating'

function Detail({ label, children }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 text-slate-900">{children}</dd>
    </div>
  )
}

function BookDetail() {
  const { id } = useParams()
  const [book, setBook] = useState(null)
  const [summary, setSummary] = useState(null)
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const { isInList, addBook, removeBook } = useReadingList()
  const saved = book ? isInList(book.id) : false

  const rating = summary ?? {
    average: book?.ratingAverage ?? null,
    count: book?.ratingCount ?? 0,
  }

  useEffect(() => {
    const controller = new AbortController()

    setStatus('loading')
    setSummary(null)

    api
      .get(`/books/${id}`, { signal: controller.signal })
      .then((res) => {
        setBook(res.data)
        setStatus('ready')
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        const code = err.response?.status
        if (code === 404 || code === 400) {
          setStatus('notfound')
        } else {
          setMessage(
            err.response
              ? 'The server could not load this book. Please try again.'
              : 'Could not reach the server. Check that the API is running.',
          )
          setStatus('error')
        }
      })

    return () => controller.abort()
  }, [id, attempt])

  return (
    <main className="mx-auto max-w-3xl p-6">
      <Link
        to="/"
        className="mb-6 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-800"
      >
        ← Back to catalog
      </Link>

      {status === 'loading' && (
        <div role="status" aria-live="polite" aria-busy="true">
          <span className="sr-only">Loading book…</span>
          <div
            aria-hidden="true"
            className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm motion-safe:animate-pulse"
          >
            <div className="h-6 w-28 rounded-full bg-slate-200" />
            <div className="mt-4 h-8 w-2/3 rounded bg-slate-200" />
            <div className="mt-3 h-5 w-1/3 rounded bg-slate-200" />
            <div className="mt-8 grid grid-cols-1 gap-6 border-t border-slate-100 pt-6 sm:grid-cols-2">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index}>
                  <div className="h-3 w-16 rounded bg-slate-200" />
                  <div className="mt-2 h-5 w-32 rounded bg-slate-200" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {status === 'notfound' && (
        <div className="rounded-xl border border-dashed border-slate-300 p-12 text-center">
          <p className="font-medium text-slate-700">Book not found</p>
          <p className="mt-1 text-sm text-slate-500">
            There is no book with the id “{id}”.
          </p>
        </div>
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

      {status === 'ready' && book && (
        <>
          <article className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
            <span className="inline-block rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
              {book.genre?.name ?? 'Uncategorized'}
            </span>

            <h1 className="mt-4 text-3xl font-bold text-slate-900">
              {book.title}
            </h1>
            <p className="mt-1 text-lg text-slate-600">by {book.author}</p>

            <div className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              {rating.count > 0 ? (
                <>
                  <StarRating value={rating.average} size="h-5 w-5" />
                  <span>
                    {rating.average.toFixed(1)} · {rating.count}{' '}
                    {rating.count === 1 ? 'review' : 'reviews'}
                  </span>
                </>
              ) : (
                <span>No reviews yet</span>
              )}
            </div>

            <button
              type="button"
              aria-pressed={saved}
              onClick={() => (saved ? removeBook(book.id) : addBook(book))}
              className={`mt-6 rounded-lg px-4 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                saved
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {saved ? '✓ In your reading list (click to remove)' : '+ Add to reading list'}
            </button>

            <dl className="mt-8 grid grid-cols-1 gap-6 border-t border-slate-100 pt-6 sm:grid-cols-2">
              <Detail label="Published">{book.publishedYear ?? '—'}</Detail>
              <Detail label="ISBN">{book.isbn ?? '—'}</Detail>
              <Detail label="Copies">
                {book.totalCopies} {book.totalCopies === 1 ? 'copy' : 'copies'}
              </Detail>
              <Detail label="Added to catalog">
                {new Date(book.createdAt).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </Detail>
            </dl>
          </article>

          <BookReviews key={book.id} bookId={book.id} onSummary={setSummary} />
        </>
      )}
    </main>
  )
}

export default BookDetail