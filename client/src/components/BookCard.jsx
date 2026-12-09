import StarRating from './StarRating'
import { Link } from 'react-router-dom'
import { useReadingList } from '../context/ReadingListContext'

function BookCard({ book }) {
  const { isInList, addBook, removeBook } = useReadingList()
  const saved = isInList(book.id)

  return (
    <div className="group relative flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-indigo-500">
      <span className="mb-3 inline-block self-start rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
        {book.genre?.name ?? 'Uncategorized'}
      </span>

      <h2 className="text-lg font-semibold text-slate-900 group-hover:text-indigo-600">
        <Link
          to={`/books/${book.id}`}
          className="after:absolute after:inset-0 focus:outline-none"
        >
          {book.title}
        </Link>
      </h2>
      <p className="mt-1 text-sm text-slate-600">by {book.author}</p>


      <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
        {book.ratingCount > 0 ? (
          <>
            <StarRating value={book.ratingAverage} />
            <span>
              {book.ratingAverage.toFixed(1)} ({book.ratingCount})
            </span>
          </>
        ) : (
          <span>No reviews yet</span>
        )}
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        <p className="text-xs text-slate-500">
          {book.publishedYear ? `${book.publishedYear} · ` : ''}
          {book.totalCopies} {book.totalCopies === 1 ? 'copy' : 'copies'}
        </p>

        <button
          type="button"
          aria-pressed={saved}
          aria-label={
            saved
              ? `Remove ${book.title} from reading list`
              : `Add ${book.title} to reading list`
          }
          onClick={() => (saved ? removeBook(book.id) : addBook(book))}
          className={`relative z-10 rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            saved
              ? 'bg-indigo-600 text-white hover:bg-indigo-700'
              : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          {saved ? '✓ In list' : '+ Reading list'}
        </button>
      </div>
    </div>
  )
}

export default BookCard