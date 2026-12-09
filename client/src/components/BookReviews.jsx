import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import axios from 'axios'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { getApiErrorMessage } from '../utils/apiErrors'
import { formatLibraryDate } from '../utils/dates'
import ReviewForm from './ReviewForm'
import StarRating from './StarRating'

const PAGE_SIZE = 5
const BREAKDOWN_ROWS = [5, 4, 3, 2, 1]

function RatingBreakdown({ summary }) {
  return (
    <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
      <div className="text-center sm:w-40">
        <p className="text-4xl font-bold text-slate-900">
          {summary.count > 0 ? summary.average.toFixed(1) : '—'}
        </p>
        <StarRating value={summary.average ?? 0} size="h-5 w-5" className="mt-1" />
        <p className="mt-1 text-sm text-slate-500">
          {summary.count} {summary.count === 1 ? 'review' : 'reviews'}
        </p>
      </div>

      <ul className="flex-1 space-y-1.5" aria-label="Ratings breakdown">
        {BREAKDOWN_ROWS.map((star) => {
          const count = summary.distribution[star] ?? 0
          const percent = summary.count > 0 ? (count / summary.count) * 100 : 0
          return (
            <li key={star} className="flex items-center gap-2 text-xs text-slate-600">
              <span className="w-10 shrink-0">{star} star</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                <span
                  className="block h-full rounded-full bg-amber-400"
                  style={{ width: `${percent}%` }}
                />
              </span>
              <span className="w-6 shrink-0 text-right">{count}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function BookReviews({ bookId, onSummary }) {
  const { isAuthenticated, user, logout } = useAuth()
  const location = useLocation()

  const [reviews, setReviews] = useState([])
  const [summary, setSummary] = useState(null)
  const [meta, setMeta] = useState(null)
  const [status, setStatus] = useState('loading')
  const [mine, setMine] = useState({ eligible: false, review: null })
  const [editing, setEditing] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState('')

  const onSummaryRef = useRef(onSummary)
  useEffect(() => {
    onSummaryRef.current = onSummary
  }, [onSummary])

  useEffect(() => {
    const controller = new AbortController()

    setStatus((current) => (current === 'ready' ? 'ready' : 'loading'))

    api
      .get(`/books/${bookId}/reviews`, {
        params: { page: 1, limit: PAGE_SIZE },
        signal: controller.signal,
      })
      .then((res) => {
        setReviews(res.data.data)
        setSummary(res.data.summary)
        setMeta(res.data.meta)
        setStatus('ready')
        onSummaryRef.current?.(res.data.summary)
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        setStatus('error')
      })

    return () => controller.abort()
  }, [bookId, reloadKey])

  useEffect(() => {
    if (!isAuthenticated) {
      setMine({ eligible: false, review: null })
      return undefined
    }

    const controller = new AbortController()

    api
      .get(`/books/${bookId}/reviews/mine`, { signal: controller.signal })
      .then((res) => setMine(res.data))
      .catch((err) => {
        if (axios.isCancel(err)) return
        setMine({ eligible: false, review: null })
      })

    return () => controller.abort()
  }, [bookId, isAuthenticated, reloadKey])

  const reload = () => setReloadKey((n) => n + 1)

  const loadMore = async () => {
    if (loadingMore || !meta || meta.page >= meta.totalPages) return

    setLoadingMore(true)
    setActionError('')

    try {
      const res = await api.get(`/books/${bookId}/reviews`, {
        params: { page: meta.page + 1, limit: PAGE_SIZE },
      })
      setReviews((prev) => {
        const seen = new Set(prev.map((review) => review.id))
        return [...prev, ...res.data.data.filter((review) => !seen.has(review.id))]
      })
      setMeta(res.data.meta)
      setSummary(res.data.summary)
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'Could not load more reviews.'))
    } finally {
      setLoadingMore(false)
    }
  }

  const handleDelete = async (review, isOwn) => {
    if (busyId !== null) return

    const question = isOwn
      ? 'Delete your review?'
      : `Delete ${review.user.name}’s review?`
    if (!window.confirm(question)) return

    setBusyId(review.id)
    setActionError('')

    try {
      await api.delete(`/reviews/${review.id}`)
      setEditing(false)
      reload()
    } catch (err) {
      if (err.response?.status === 401) {
        logout()
        return
      }
      setActionError(getApiErrorMessage(err, 'Could not delete the review.'))
    } finally {
      setBusyId(null)
    }
  }

  const isLibrarian = user?.role === 'LIBRARIAN'

  let writeArea = null
  if (!isAuthenticated) {
    writeArea = (
      <p className="text-sm text-slate-600">
        <Link
          to="/login"
          state={{ from: location }}
          className="font-medium text-indigo-600 hover:text-indigo-800"
        >
          Log in
        </Link>{' '}
        to review this book once you have borrowed and returned it.
      </p>
    )
  } else if (mine.review) {
    writeArea = editing ? (
      <ReviewForm
        bookId={bookId}
        review={mine.review}
        onSaved={() => {
          setEditing(false)
          reload()
        }}
        onCancel={() => setEditing(false)}
      />
    ) : (
      <p className="text-sm text-slate-600">
        You reviewed this book. You can edit or delete your review below.
      </p>
    )
  } else if (mine.eligible) {
    writeArea = <ReviewForm bookId={bookId} onSaved={reload} />
  } else {
    writeArea = (
      <p className="text-sm text-slate-600">
        You can review this book after you have borrowed and returned it.
      </p>
    )
  }

  return (
    <section
      aria-labelledby="reviews-heading"
      className="mt-8 rounded-xl border border-slate-200 bg-white p-8 shadow-sm"
    >
      <h2 id="reviews-heading" className="text-xl font-bold text-slate-900">
        Reviews
      </h2>

      {status === 'loading' && (
        <div role="status" aria-busy="true" className="mt-6">
          <span className="sr-only">Loading reviews…</span>
          <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
            <div className="h-10 w-40 rounded bg-slate-200" />
            <div className="h-4 w-full rounded bg-slate-200" />
            <div className="h-4 w-3/4 rounded bg-slate-200" />
          </div>
        </div>
      )}

      {status === 'error' && (
        <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-red-700">Could not load the reviews.</p>
          <button
            type="button"
            onClick={reload}
            className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            Try again
          </button>
        </div>
      )}

      {status === 'ready' && summary && (
        <>
          <div className="mt-6">
            <RatingBreakdown summary={summary} />
          </div>

          <div className="mt-8 border-t border-slate-100 pt-6">{writeArea}</div>

          {actionError && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {actionError}
            </p>
          )}

          {reviews.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">
              No reviews yet. Be the first once you have returned this book.
            </p>
          ) : (
            <ul className="mt-6 divide-y divide-slate-100">
              {reviews.map((review) => {
                const isOwn = review.user.id === user?.id
                const edited =
                  new Date(review.updatedAt) - new Date(review.createdAt) > 1000

                return (
                  <li key={review.id} className="py-5 first:pt-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <StarRating value={review.rating} />
                      <span className="text-sm font-medium text-slate-900">
                        {review.user.name}
                      </span>
                      {isOwn && (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                          Your review
                        </span>
                      )}
                      <span className="text-xs text-slate-500">
                        {formatLibraryDate(review.createdAt)}
                        {edited ? ' · edited' : ''}
                      </span>
                    </div>

                    {review.comment && (
                      <p className="mt-2 whitespace-pre-line text-sm text-slate-700">
                        {review.comment}
                      </p>
                    )}

                    {(isOwn || isLibrarian) && (
                      <div className="mt-3 flex gap-3 text-sm">
                        {isOwn && !editing && (
                          <button
                            type="button"
                            onClick={() => setEditing(true)}
                            className="font-medium text-indigo-600 hover:text-indigo-800"
                          >
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => handleDelete(review, isOwn)}
                          className="font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                        >
                          {busyId === review.id
                            ? 'Deleting…'
                            : isOwn
                              ? 'Delete'
                              : 'Delete (moderator)'}
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {meta && meta.page < meta.totalPages && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {loadingMore ? 'Loading…' : 'Show more reviews'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export default BookReviews