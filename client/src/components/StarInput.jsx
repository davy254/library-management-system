import { useState } from 'react'
import StarIcon from './StarIcon'

const STARS = [1, 2, 3, 4, 5]

function StarInput({ value, onChange, error, disabled }) {
  const [hover, setHover] = useState(0)
  const shown = hover || value

  return (
    <fieldset disabled={disabled}>
      <legend className="block text-sm font-medium text-slate-700">
        Your rating
      </legend>

      <div className="mt-1 flex" onMouseLeave={() => setHover(0)}>
        {STARS.map((n) => (
          <label
            key={n}
            className="cursor-pointer p-0.5"
            onMouseEnter={() => setHover(n)}
          >
            <input
              type="radio"
              name="rating"
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              className="peer sr-only"
            />
            <span className="sr-only">
              {n} {n === 1 ? 'star' : 'stars'}
            </span>
            <span className="block rounded peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500">
              <StarIcon
                className={`h-8 w-8 transition ${
                  n <= shown ? 'text-amber-400' : 'text-slate-300'
                }`}
              />
            </span>
          </label>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
    </fieldset>
  )
}

export default StarInput