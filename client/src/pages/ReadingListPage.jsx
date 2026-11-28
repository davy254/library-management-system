import { Link } from 'react-router-dom'
import { useReadingList } from '../context/ReadingListContext'

function ReadingListPage() {
  const { books, count, removeBook, clearList } = useReadingList()

  const handleClear = () => {
    const noun = count === 1 ? 'book' : 'books'
    if (window.confirm(`Remove all ${count} ${noun} from your reading list?`)) {
      clearList()
    }
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Your reading list</h1>
          <p className="mt-1 text-slate-600">
            {count} {count === 1 ? 'book' : 'books'} saved on this device.
          </p>
        </div>

        {count > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            Clear all
          </button>
        )}
      </div>

      {count === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-12 text-center">
          <p className="font-medium text-slate-700">Your reading list is empty.</p>
          <p className="mt-1 text-sm text-slate-500">
            Use the “+ Reading list” button on any book to save it here.
          </p>
          <Link
            to="/"
            className="mt-4 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-800"
          >
            Browse the catalog →
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {books.map((book) => (
            <li
              key={book.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="min-w-0">
                <Link
                  to={`/books/${book.id}`}
                  className="block truncate font-semibold text-slate-900 hover:text-indigo-600"
                >
                  {book.title}
                </Link>
                <p className="truncate text-sm text-slate-600">
                  by {book.author}
                  {book.genreName ? ` · ${book.genreName}` : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={() => removeBook(book.id)}
                aria-label={`Remove ${book.title} from reading list`}
                className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

export default ReadingListPage