import StarIcon from './StarIcon'

const STARS = [1, 2, 3, 4, 5]

function StarRating({ value = 0, size = 'h-4 w-4', className = '' }) {
  const safe = Math.min(5, Math.max(0, Number(value) || 0))

  return (
    <span
      role="img"
      aria-label={`Rated ${safe.toFixed(1)} out of 5`}
      className={`relative inline-flex ${className}`}
    >
      <span className="flex text-slate-300" aria-hidden="true">
        {STARS.map((n) => (
          <StarIcon key={n} className={size} />
        ))}
      </span>
      <span
        className="absolute inset-y-0 left-0 flex overflow-hidden text-amber-400"
        style={{ width: `${(safe / 5) * 100}%` }}
        aria-hidden="true"
      >
        {STARS.map((n) => (
          <StarIcon key={n} className={size} />
        ))}
      </span>
    </span>
  )
}

export default StarRating