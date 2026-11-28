import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
} from 'react'
import { useAuth } from './AuthContext'

const GUEST_KEY = 'readingList'
const USER_KEY_PREFIX = 'readingList:user:'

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
    case 'SET_LIST':
      return action.payload
    default:
      return state
  }
}

function loadList(key) {
  try {
    const raw = localStorage.getItem(key)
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

function saveList(key, books) {
  try {
    localStorage.setItem(key, JSON.stringify(books))
    return true
  } catch {
    // Storage can be full or blocked (private mode); the list still works in memory.
    return false
  }
}

function removeStored(key) {
  try {
    localStorage.removeItem(key)
  } catch {
    // Nothing to clean up if storage is unavailable.
  }
}

// Keeps the first copy of each book id, so the primary list's entries win and keep their order.
function mergeLists(primary, extra) {
  const seen = new Set()
  return [...primary, ...extra].filter((item) => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

function initialList(storageKey) {
  const own = loadList(storageKey)
  if (storageKey === GUEST_KEY) return own
  return mergeLists(own, loadList(GUEST_KEY))
}

export function ReadingListProvider({ children }) {
  const { user } = useAuth()
  const storageKey = user?.id ? `${USER_KEY_PREFIX}${user.id}` : GUEST_KEY

  const [books, dispatch] = useReducer(readingListReducer, storageKey, initialList)
  const [activeKey, setActiveKey] = useState(storageKey)

  if (activeKey !== storageKey) {
    setActiveKey(storageKey)
    dispatch({ type: 'SET_LIST', payload: initialList(storageKey) })
  }

  useEffect(() => {
    const saved = saveList(storageKey, books)
    if (saved && storageKey !== GUEST_KEY) {
      removeStored(GUEST_KEY)
    }
  }, [storageKey, books])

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