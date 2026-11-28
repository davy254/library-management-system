import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
} from 'react'

const STORAGE_KEY = 'readingList'

const ReadingListContext = createContext(null)

function readingListReducer(state, action) {
  switch (action.type) {
    case 'ADD_BOOK': {
      const book = action.payload
      if (state.some((item) => item.id === book.id)) {
        return state
      }
      return [
        ...state,
        {
          id: book.id,
          title: book.title,
          author: book.author,
          genreName: book.genre?.name ?? null,
        },
      ]
    }
    case 'REMOVE_BOOK':
      return state.filter((item) => item.id !== action.payload)
    case 'CLEAR_LIST':
      return []
    default:
      return state
  }
}

function loadList() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'number' &&
        typeof item.title === 'string' &&
        typeof item.author === 'string',
    )
  } catch {
    return []
  }
}

export function ReadingListProvider({ children }) {
  const [books, dispatch] = useReducer(readingListReducer, null, loadList)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(books))
    } catch {
      // Storage can be full or blocked (private mode); the list still works in memory.
    }
  }, [books])

  const value = useMemo(
    () => ({
      books,
      count: books.length,
      isInList: (id) => books.some((item) => item.id === id),
      addBook: (book) => dispatch({ type: 'ADD_BOOK', payload: book }),
      removeBook: (id) => dispatch({ type: 'REMOVE_BOOK', payload: id }),
      clearList: () => dispatch({ type: 'CLEAR_LIST' }),
    }),
    [books],
  )

  return (
    <ReadingListContext.Provider value={value}>
      {children}
    </ReadingListContext.Provider>
  )
}

export function useReadingList() {
  const context = useContext(ReadingListContext)
  if (!context) {
    throw new Error('useReadingList must be used inside a ReadingListProvider')
  }
  return context
}