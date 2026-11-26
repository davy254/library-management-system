import { useEffect, useState } from 'react'
import axios from 'axios'
import api from '../api/client'

function GenreFilter({ value, onChange }) {
  const [genres, setGenres] = useState([])
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    const controller = new AbortController()

    api
      .get('/genres', { signal: controller.signal })
      .then((res) => {
        setGenres(res.data)
        setStatus('ready')
      })
      .catch((err) => {
        if (axios.isCancel(err)) return
        setStatus('error')
      })

    return () => controller.abort()
  }, [])

  const placeholder =
    status === 'loading'
      ? 'Loading genres…'
      : status === 'error'
        ? 'Genres unavailable'
        : 'All genres'

  return (
    <div>
      <label htmlFor="genre-filter" className="sr-only">
        Filter by genre
      </label>
      <select
        id="genre-filter"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={status !== 'ready'}
        className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-100 disabled:text-slate-400 sm:w-56"
      >
        <option value="">{placeholder}</option>
        {genres.map((genre) => (
          <option key={genre.id} value={genre.id}>
            {genre.name}
          </option>
        ))}
      </select>
    </div>
  )
}

export default GenreFilter