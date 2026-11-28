import { Link, Route, Routes } from 'react-router-dom'
import { ReadingListProvider } from './context/ReadingListContext'
import HomePage from './pages/HomePage'
import BookDetail from './pages/BookDetail'

function App() {
  return (
    <ReadingListProvider>
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center px-6 py-4">
            <Link to="/" className="text-xl font-bold text-indigo-600">
              Library Catalog
            </Link>
          </div>
        </header>

        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/books/:id" element={<BookDetail />} />
          <Route
            path="*"
            element={
              <main className="mx-auto max-w-3xl p-6">
                <h1 className="text-2xl font-bold">Page not found</h1>
                <Link to="/" className="text-indigo-600 underline">
                  Back to the catalog
                </Link>
              </main>
            }
          />
        </Routes>
      </div>
    </ReadingListProvider>
  )
}

export default App