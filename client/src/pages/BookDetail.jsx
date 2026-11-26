import { useParams } from 'react-router-dom'

function BookDetail() {
  const { id } = useParams()

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-bold">Book detail page</h1>
      <p className="text-slate-600">Showing book number: {id}</p>
    </main>
  )
}

export default BookDetail