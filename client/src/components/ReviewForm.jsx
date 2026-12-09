import { useState } from 'react'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { getApiErrorMessage } from '../utils/apiErrors'
import FormField from './FormField'
import StarInput from './StarInput'

function ReviewForm({ bookId, review, onSaved, onCancel }) {
  const { logout } = useAuth()
  const editing = Boolean(review)
  const [rating, setRating] = useState(review?.rating ?? 0)
  const [comment, setComment] = useState(review?.comment ?? '')
  const [ratingError, setRatingError] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return

    if (rating < 1) {
      setRatingError('Choose a rating from 1 to 5 stars.')
      return
    }

    setSubmitting(true)
    setError('')

    try {
      if (editing) {
        await api.patch(`/reviews/${review.id}`, { rating, comment })
      } else {
        await api.post(`/books/${bookId}/reviews`, { rating, comment })
      }
      onSaved()
    } catch (err) {
      if (err.response?.status === 401) {
        logout()
        return
      }
      setError(
        getApiErrorMessage(err, 'Could not save your review. Please try again.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <h3 className="font-semibold text-slate-900">
        {editing ? 'Edit your review' : 'Write a review'}
      </h3>

      <StarInput
        value={rating}
        onChange={(n) => {
          setRating(n)
          setRatingError('')
        }}
        error={ratingError}
        disabled={submitting}
      />

      <FormField
        as="textarea"
        id="review-comment"
        label="Your review (optional)"
        rows={4}
        maxLength={1000}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        disabled={submitting}
        hint={`${comment.length}/1000`}
      />

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-indigo-300"
        >
          {submitting ? 'Saving…' : editing ? 'Save changes' : 'Post review'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

export default ReviewForm