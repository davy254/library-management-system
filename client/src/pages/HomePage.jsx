import { useState } from 'react'
import BookGrid from '../components/BookGrid'
import SearchBar from '../components/SearchBar'

function HomePage() {
  const [search, setSearch] = useState('')

  return (
    <main className="mx-auto max-w-6xl p-6">
      <h1 className="text-2xl font-bold">Home page</h1>
      <div className="mt-4">
        <SearchBar onSearch={setSearch} />
      </div>
      <div className="mt-6">
        <BookGrid search={search} />
      </div>
    </main>
  )
}

export default HomePage