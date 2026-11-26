import BookCard from '../components/BookCard'

console.log('API URL:', import.meta.env.VITE_API_URL)

const sample = {
  id: 1,
  title: 'Dune',
  author: 'Frank Herbert',
  publishedYear: 1965,
  totalCopies: 3,
  genre: { name: 'Science Fiction' },
}

function HomePage() {
  return (
    <main className="mx-auto max-w-6xl p-6">
      <h1 className="text-2xl font-bold">Home page</h1>

      <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <BookCard book={sample} />
        <BookCard
          book={{
            ...sample,
            id: 2,
            title: 'A very long book title that has to wrap onto a second line',
            publishedYear: null,
            totalCopies: 1,
          }}
        />
        <BookCard book={{ ...sample, id: 3, genre: null }} />
      </div>
    </main>
  )
}

export default HomePage