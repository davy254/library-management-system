import { Link } from 'react-router-dom'

function BookCard({ book }) {
  return (
    <Link
      to={`/books/${book.id}`}
      className="group flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <span className="mb-3 inline-block self-start rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
        {book.genre?.name ?? 'Uncategorized'}
      </span>

      <h2 className="text-lg font-semibold text-slate-900 group-hover:text-indigo-600">
        {book.title}
      </h2>
      <p className="mt-1 text-sm text-slate-600">by {book.author}</p>

      <p className="mt-auto pt-4 text-xs text-slate-500">
        {book.publishedYear ? `${book.publishedYear} · ` : ''}
        {book.totalCopies} {book.totalCopies === 1 ? 'copy' : 'copies'}
      </p>
    </Link>
  )
}

export default BookCard