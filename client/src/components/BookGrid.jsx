import BookCardSkeleton from './BookCardSkeleton'
import { useEffect, useState } from 'react'
import axios from 'axios'
import api from '../api/client'
import BookCard from './BookCard'
import { sortBooks } from '../utils/sorting'

const PAGE_LIMIT = 100

function BookGrid({ genreId, search, sortBy = 'title-asc' }) {
  const [books, setBooks] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    setLoading(true)
    setError(null)

    api
      .get('/books', {
        params: {
          genreId: genreId || undefined,
          search: search || undefined,
          limit: PAGE_LIMIT,
        },
        signal: controller.signal,
      })
      .then((res) => {
        setBooks(res.data.data)
        setTotal(res.data.meta.total)
        setLoading(false)
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        setError(
          err.response
            ? 'The server could not load the books. Please try again.'
            : 'Could not reach the server. Check that the API is running.',
        )
        setLoading(false)
      })

    return () => controller.abort()
  }, [genreId, search, attempt])

  if (loading) {
    return (
      <div role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">Loading books…</span>
        <div className="mb-4 h-4 w-20 rounded bg-slate-200 motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 gap-6 motion-safe:animate-pulse sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <BookCardSkeleton key={index} />
          ))}
        </div>
      </div>
    )
  }
  if (error) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-6 text-center"
      >
        <p className="text-red-700">{error}</p>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          Try again
        </button>
      </div>
    )
  }

  if (books.length === 0) {
    const filtered = Boolean(genreId || search)
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-12 text-center">
        <p className="font-medium text-slate-700">
          {filtered ? 'No books match your search.' : 'The catalog is empty.'}
        </p>
        {filtered && (
          <p className="mt-1 text-sm text-slate-500">
            Try a different title, author or genre.
          </p>
        )}
      </div>
    )
  }

  const sortedBooks = sortBooks(books, sortBy)

  return (
    <>
      <p className="mb-4 text-sm text-slate-500">
        {total} {total === 1 ? 'book' : 'books'}
      </p>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {sortedBooks.map((book) => (
          <BookCard key={book.id} book={book} />
        ))}
      </div>
    </>
  )
}

export default BookGrid