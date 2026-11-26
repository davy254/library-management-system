import { SORT_OPTIONS } from '../utils/sorting'

function SortControl({ value, onChange }) {
  return (
    <div>
      <label htmlFor="sort-control" className="sr-only">
        Sort books
      </label>
      <select
        id="sort-control"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 sm:w-48"
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export default SortControl