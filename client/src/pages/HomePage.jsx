import BookGrid from '../components/BookGrid'

function HomePage() {
  return (
    <main className="mx-auto max-w-6xl p-6">
      <h1 className="text-2xl font-bold">Home page</h1>
      <div className="mt-6">
        <BookGrid  />
      </div>
    </main>
  )
}

export default HomePage