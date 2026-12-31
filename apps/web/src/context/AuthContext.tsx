import { createContext, useContext, useEffect, useMemo, useState, useCallback, type ReactNode } from 'react'
import type { UserDTO } from '@dojo/shared'
import { api } from '../lib/api'
import { getToken, clearToken } from '../lib/auth-token'

interface AuthContextValue {
  user: UserDTO | null
  loading: boolean
  logout: () => Promise<void>
}

const ZONE_SAVE_WAIT_MS = 2000

// Saved before the first page asks for data, so "today" is already the learner's own; a slow save never holds the app.
async function withBrowserTimeZone(user: UserDTO): Promise<UserDTO> {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
  if (!timeZone || user.timeZone === timeZone) return user
  const saved = api.updatePreferences({ timeZone }).then(() => ({ ...user, timeZone }), () => user)
  const waited = new Promise<UserDTO>((resolve) => { setTimeout(() => resolve(user), ZONE_SAVE_WAIT_MS) })
  return Promise.race([saved, waited])
}

const AuthContext = createContext<AuthContextValue>({ user: null, loading: true, logout: async () => {} })

export function AuthProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [user, setUser] = useState<UserDTO | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!getToken()) {
      setLoading(false)
      return
    }
    api
      .getMe()
      .then(withBrowserTimeZone)
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  const logout = useCallback(async () => {
    await api.logout().catch((err) => { console.error('Logout request failed:', err) })
    clearToken()
    setUser(null)
  }, [])

  const value = useMemo(() => ({ user, loading, logout }), [user, loading, logout])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
