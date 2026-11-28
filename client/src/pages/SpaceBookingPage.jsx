// Controlled form: every value lives in the `form` state object.
// Fields (rendered through FormField): space (<select> dropdown),
// date (<input type="date">), startTime and endTime (<input type="time">).

import { useState } from 'react'
import FormField from '../components/FormField'
import { useAuth } from '../context/AuthContext'

const SPACES = [
  { id: 'study-room-a', name: 'Study Room A (4 people)' },
  { id: 'study-room-b', name: 'Study Room B (6 people)' },
  { id: 'meeting-room', name: 'Meeting Room (10 people)' },
  { id: 'computer-lab', name: 'Computer Lab (20 seats)' },
  { id: 'quiet-zone', name: 'Quiet Reading Zone' },
]

const OPENING = '08:00'
const CLOSING = '20:00'
const MIN_MINUTES = 30
const MAX_MINUTES = 240
const MAX_DAYS_AHEAD = 30

const EMPTY_FORM = { space: '', date: '', startTime: '', endTime: '' }

const RELATED_FIELDS = {
  date: ['startTime', 'endTime'],
  startTime: ['endTime'],
}

const pad = (n) => String(n).padStart(2, '0')

function toDateString(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function toTimeString(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function lastBookableDay(now) {
  return toDateString(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + MAX_DAYS_AHEAD),
  )
}

function validate(form, now = new Date()) {
  const errors = {}
  const today = toDateString(now)

  if (!form.space) {
    errors.space = 'Choose a space.'
  }

  if (!form.date) {
    errors.date = 'Choose a date.'
  } else if (form.date < today) {
    errors.date = 'Choose today or a future date.'
  } else if (form.date > lastBookableDay(now)) {
    errors.date = `Bookings open up to ${MAX_DAYS_AHEAD} days ahead.`
  }

  if (!form.startTime) {
    errors.startTime = 'Choose a start time.'
  } else if (form.startTime < OPENING || form.startTime >= CLOSING) {
    errors.startTime = `Start between ${OPENING} and ${CLOSING}.`
  } else if (form.date === today && form.startTime <= toTimeString(now)) {
    errors.startTime = 'That time has already passed.'
  }

  if (!form.endTime) {
    errors.endTime = 'Choose an end time.'
  } else if (form.endTime > CLOSING) {
    errors.endTime = `We close at ${CLOSING}.`
  } else if (form.startTime && !errors.startTime) {
    const duration = toMinutes(form.endTime) - toMinutes(form.startTime)
    if (duration <= 0) {
      errors.endTime = 'End time must be after the start time.'
    } else if (duration < MIN_MINUTES) {
      errors.endTime = `Book at least ${MIN_MINUTES} minutes.`
    } else if (duration > MAX_MINUTES) {
      errors.endTime = `Book at most ${MAX_MINUTES / 60} hours.`
    }
  }

  return errors
}

// Stand-in for the real API call. When the backend has a bookings endpoint,
// replace the body with: return (await api.post('/bookings', payload)).data
function submitBooking(payload) {
  return new Promise((resolve) => {
    setTimeout(() => resolve(payload), 700)
  })
}

function formatDate(dateString) {
  return new Date(`${dateString}T00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

function SpaceBookingPage() {
  const { user } = useAuth()
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirmation, setConfirmation] = useState(null)

  const now = new Date()

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))

    const cleared = Object.fromEntries(
      [name, ...(RELATED_FIELDS[name] ?? [])].map((key) => [key, undefined]),
    )
    setErrors((prev) => ({ ...prev, ...cleared }))
    setFormError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return

    const found = validate(form)
    if (Object.keys(found).length > 0) {
      setErrors(found)
      document.getElementById(Object.keys(found)[0])?.focus()
      return
    }

    setSubmitting(true)
    setFormError('')

    try {
      const booking = await submitBooking({ ...form })
      const space = SPACES.find((item) => item.id === booking.space)
      setConfirmation({ ...booking, spaceName: space?.name ?? booking.space })
      setForm(EMPTY_FORM)
      setErrors({})
    } catch {
      setFormError('Could not complete the booking. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (confirmation) {
    return (
      <main className="mx-auto max-w-2xl p-6">
        <div
          role="status"
          className="rounded-xl border border-green-200 bg-green-50 p-8"
        >
          <h1 className="text-2xl font-bold text-green-900">Booking request received</h1>
          <dl className="mt-6 space-y-3 text-sm text-green-900">
            <div className="flex justify-between gap-4">
              <dt className="font-medium">Name</dt>
              <dd>{user?.name ?? 'Member'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">Space</dt>
              <dd>{confirmation.spaceName}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">Date</dt>
              <dd>{formatDate(confirmation.date)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="font-medium">Time</dt>
              <dd>
                {confirmation.startTime} – {confirmation.endTime}
              </dd>
            </div>
          </dl>
          <p className="mt-6 rounded-lg bg-white/70 px-3 py-2 text-xs text-green-800">
            Demo only: there is no bookings endpoint yet, so this request was
            not saved on the server.
          </p>
          <button
            type="button"
            onClick={() => setConfirmation(null)}
            className="mt-6 rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2"
          >
            Book another space
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">Book a space</h1>
        <p className="mt-1 text-slate-600">
          Reserve a study room, meeting room or computer lab
          {user?.name ? `, ${user.name}` : ''}.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-8 shadow-sm"
      >
        <FormField
          as="select"
          id="space"
          label="Space"
          value={form.space}
          onChange={handleChange}
          error={errors.space}
        >
          <option value="">Choose a space…</option>
          {SPACES.map((space) => (
            <option key={space.id} value={space.id}>
              {space.name}
            </option>
          ))}
        </FormField>

        <FormField
          id="date"
          label="Date"
          type="date"
          min={toDateString(now)}
          max={lastBookableDay(now)}
          value={form.date}
          onChange={handleChange}
          error={errors.date}
        />

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <FormField
            id="startTime"
            label="Start time"
            type="time"
            min={OPENING}
            max={CLOSING}
            step={900}
            value={form.startTime}
            onChange={handleChange}
            error={errors.startTime}
          />
          <FormField
            id="endTime"
            label="End time"
            type="time"
            min={OPENING}
            max={CLOSING}
            step={900}
            value={form.endTime}
            onChange={handleChange}
            error={errors.endTime}
          />
        </div>

        <p className="text-xs text-slate-500">
          Open {OPENING}–{CLOSING}. Bookings last {MIN_MINUTES} minutes to{' '}
          {MAX_MINUTES / 60} hours.
        </p>

        {formError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-indigo-300"
        >
          {submitting ? 'Booking…' : 'Request booking'}
        </button>
      </form>
    </main>
  )
}

export default SpaceBookingPage