import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  PLATFORM_UNAUTHORIZED_EVENT,
  platformApi,
  platformCanManage,
} from './lib/platformApi'

const PlatformAuthContext = createContext(null)

export function PlatformAuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let active = true

    const onUnauthorized = () => {
      if (!active) return
      setUser(null)
      setStatus('anonymous')
    }

    window.addEventListener(PLATFORM_UNAUTHORIZED_EVENT, onUnauthorized)

    platformApi
      .me()
      .then((nextUser) => {
        if (!active) return
        setUser(nextUser)
        setStatus(nextUser ? 'authenticated' : 'anonymous')
      })
      .catch(() => {
        if (!active) return
        setUser(null)
        setStatus('anonymous')
      })

    return () => {
      active = false
      window.removeEventListener(PLATFORM_UNAUTHORIZED_EVENT, onUnauthorized)
    }
  }, [])

  const login = useCallback(async (email, password, rememberMe = true) => {
    const nextUser = await platformApi.login(email, password, rememberMe)
    setUser(nextUser)
    setStatus('authenticated')
    return nextUser
  }, [])

  const logout = useCallback(async () => {
    await platformApi.logout()
    setUser(null)
    setStatus('anonymous')
  }, [])

  const value = useMemo(
    () => ({
      user,
      status,
      login,
      logout,
      canManage: platformCanManage(user),
      role: user?.platformRole ?? null,
    }),
    [user, status, login, logout],
  )

  return (
    <PlatformAuthContext.Provider value={value}>{children}</PlatformAuthContext.Provider>
  )
}

export function usePlatformAuth() {
  const value = useContext(PlatformAuthContext)
  if (!value) throw new Error('usePlatformAuth must be used within a PlatformAuthProvider')
  return value
}
