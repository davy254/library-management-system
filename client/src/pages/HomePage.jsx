import { useState } from 'react'
import BookGrid from '../components/BookGrid'
import GenreFilter from '../components/GenreFilter'
import SearchBar from '../components/SearchBar'

function HomePage() {
  const [search, setSearch] = useState('')
  const [genreId, setGenreId] = useState('')

  return (
    <main className="mx-auto max-w-6xl p-6">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">Browse the catalog</h1>
        <p className="mt-1 text-slate-600">
          Search by title or author, or filter by genre.
        </p>
      </div>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <SearchBar onSearch={setSearch} />
        </div>
        <GenreFilter value={genreId} onChange={setGenreId} />
      </div>

      <BookGrid genreId={genreId} search={search} />
    </main>
  )
}

export default HomePage