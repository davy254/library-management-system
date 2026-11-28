import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  clearSession,
  getStoredToken,
  getStoredUser,
  getTokenExpiry,
  isTokenExpired,
  saveSession,
} from '../utils/authStorage'

const AuthContext = createContext(null)

// setTimeout cannot wait longer than about 24 days (a 32-bit limit).
const MAX_TIMEOUT = 2 ** 31 - 1

function loadSession() {
  const token = getStoredToken()
  if (!token || isTokenExpired(token)) {
    clearSession()
    return { token: null, user: null }
  }
  return { token, user: getStoredUser() }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(loadSession)

  const login = useCallback((token, user) => {
    saveSession(token, user)
    setSession({ token, user })
  }, [])

  const logout = useCallback(() => {
    clearSession()
    setSession({ token: null, user: null })
  }, [])

  useEffect(() => {
    if (!session.token) return undefined
    const expiry = getTokenExpiry(session.token)
    if (expiry === null) return undefined

    const delay = Math.min(Math.max(0, expiry - Date.now()), MAX_TIMEOUT)
    const timer = setTimeout(logout, delay)
    return () => clearTimeout(timer)
  }, [session.token, logout])

  const value = useMemo(
    () => ({
      token: session.token,
      user: session.user,
      isAuthenticated: Boolean(session.token),
      login,
      logout,
    }),
    [session, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider')
  }
  return context
}