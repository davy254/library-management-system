import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { getAuthErrorMessage } from '../utils/apiErrors'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate({ name, email, password, confirmPassword }) {
  const errors = {}

  if (!name.trim()) {
    errors.name = 'Enter your name.'
  } else if (name.trim().length > 100) {
    errors.name = 'Use 100 characters or fewer.'
  }

  if (!email.trim()) {
    errors.email = 'Enter your email address.'
  } else if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address.'
  }

  if (!password) {
    errors.password = 'Choose a password.'
  } else if (password.length < 8) {
    errors.password = 'Use at least 8 characters.'
  } else if (password.length > 72) {
    errors.password = 'Use 72 characters or fewer.'
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Re-enter your password.'
  } else if (confirmPassword !== password) {
    errors.confirmPassword = 'Passwords do not match.'
  }

  return errors
}

function Field({ id, label, error, hint, ...inputProps }) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        id={id}
        name={id}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        className={`mt-1 w-full rounded-lg border px-4 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 ${
          error
            ? 'border-red-400 focus:border-red-500 focus:ring-red-200'
            : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-200'
        }`}
        {...inputProps}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

function RegisterPage() {
  const { isAuthenticated, login } = useAuth()
  const location = useLocation()
  const redirectTo = location.state?.from?.pathname ?? '/'

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />
  }

  const focusField = (id) => document.getElementById(id)?.focus()

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => ({ ...prev, [name]: undefined }))
    setFormError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return

    const found = validate(form)
    if (Object.keys(found).length > 0) {
      setErrors(found)
      focusField(Object.keys(found)[0])
      return
    }

    setSubmitting(true)
    setFormError('')

    try {
      const res = await api.post('/auth/register', {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      })
      login(res.data.accessToken, res.data.user)
    } catch (err) {
      if (err.response?.status === 409) {
        setErrors({ email: getAuthErrorMessage(err, '') })
        focusField('email')
      } else {
        setFormError(
          getAuthErrorMessage(err, 'Something went wrong. Please try again.'),
        )
      }
      setSubmitting(false)
    }
  }

  const passwordType = showPassword ? 'text' : 'password'

  return (
    <main className="mx-auto max-w-md p-6">
      <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold">Create an account</h1>

        {location.state?.from && (
          <p className="mt-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-700">
            Please create an account or log in to continue.
          </p>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          <Field
            id="name"
            label="Name"
            type="text"
            autoComplete="name"
            maxLength={100}
            value={form.name}
            onChange={handleChange}
            error={errors.name}
          />

          <Field
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={handleChange}
            error={errors.email}
          />

          <Field
            id="password"
            label="Password"
            type={passwordType}
            autoComplete="new-password"
            maxLength={72}
            value={form.password}
            onChange={handleChange}
            error={errors.password}
            hint="At least 8 characters."
          />

          <Field
            id="confirmPassword"
            label="Confirm password"
            type={passwordType}
            autoComplete="new-password"
            maxLength={72}
            value={form.confirmPassword}
            onChange={handleChange}
            error={errors.confirmPassword}
          />

          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={showPassword}
              onChange={(e) => setShowPassword(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Show passwords
          </label>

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
            {submitting ? 'Creating account…' : 'Register'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link
            to="/login"
            state={location.state}
            className="font-medium text-indigo-600 hover:text-indigo-800"
          >
            Log in
          </Link>
        </p>
      </div>
    </main>
  )
}

export default RegisterPage