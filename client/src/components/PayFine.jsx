import { useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { getApiErrorMessage } from '../utils/apiErrors'

const POLL_EVERY_MS = 4000
const POLL_LIMIT_MS = 2 * 60 * 1000
const PHONE_PATTERN = /^(?:\+?254|0)[17]\d{8}$/

function PayFine({ request, onPaid }) {
  const [phase, setPhase] = useState('idle')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [paymentId, setPaymentId] = useState(null)

  // Keeps the newest onPaid without restarting the polling effect.
  const onPaidRef = useRef(onPaid)
  useEffect(() => {
    onPaidRef.current = onPaid
  }, [onPaid])

  useEffect(() => {
    if (phase !== 'waiting') return

    let cancelled = false
    let timer
    const startedAt = Date.now()

    const poll = async () => {
      try {
        const { data } = await api.get(`/fine-payments/${paymentId}`)
        if (cancelled) return

        if (data.status === 'SUCCESS') {
          setPhase('success')
          onPaidRef.current()
          return
        }
        if (data.status === 'FAILED') {
          setError(data.resultDesc || 'The payment was not completed.')
          setPhase('failed')
          return
        }
      } catch {
        // A short network problem should not end the wait. Try again.
      }

      if (cancelled) return
      if (Date.now() - startedAt > POLL_LIMIT_MS) {
        setPhase('timeout')
        return
      }
      timer = setTimeout(poll, POLL_EVERY_MS)
    }

    timer = setTimeout(poll, POLL_EVERY_MS)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [phase, paymentId])

  const handleSubmit = async (event) => {
    event.preventDefault()
    const cleaned = phone.replace(/\s+/g, '')

    if (!PHONE_PATTERN.test(cleaned)) {
      setError('Enter a valid Safaricom number, for example 0712345678.')
      return
    }

    setError('')
    setPhase('starting')

    try {
      const { data } = await api.post('/fine-payments', {
        borrowRequestId: request.id,
        phone: cleaned,
      })
      setPaymentId(data.id)
      setPhase('waiting')
    } catch (err) {
      setError(getApiErrorMessage(err, 'The payment could not be started.'))
      setPhase('form')
    }
  }

  if (phase === 'success') {
    return (
      <p
        role="status"
        className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800"
      >
        Payment received. Thank you!
      </p>
    )
  }

  if (request.finePaidAt) return null

  if (phase === 'idle') {
    return (
      <button
        type="button"
        onClick={() => setPhase('form')}
        className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
      >
        Pay fine (KES {request.fineAmount.toLocaleString()})
      </button>
    )
  }

  if (phase === 'waiting') {
    return (
      <p
        role="status"
        className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"
      >
        Check your phone and enter your M-Pesa PIN. Waiting for confirmation…
      </p>
    )
  }

  if (phase === 'timeout') {
    return (
      <div
        role="alert"
        className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"
      >
        <p>
          We have not received a confirmation yet. If you already paid, wait a
          minute and check again.
        </p>
        <button
          type="button"
          onClick={() => setPhase('waiting')}
          className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
        >
          Check again
        </button>
      </div>
    )
  }

  // 'form', 'starting' and 'failed' all show the form.
  const busy = phase === 'starting'

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
    >
      {phase === 'failed' && (
        <p role="alert" className="text-sm text-red-700">
          {error} You can try again.
        </p>
      )}

      <label
        htmlFor={`phone-${request.id}`}
        className="block text-sm font-medium text-slate-700"
      >
        M-Pesa phone number
      </label>
      <input
        id={`phone-${request.id}`}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="0712345678"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        disabled={busy}
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
      />

      {phase !== 'failed' && error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
        >
          {busy ? 'Sending…' : `Send request (KES ${request.fineAmount.toLocaleString()})`}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setError('')
            setPhase('idle')
          }}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-white disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

export default PayFine