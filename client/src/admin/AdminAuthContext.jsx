import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  SHOP_SLUG,
  UNAUTHORIZED_EVENT,
  adminApi,
  membershipCanAccessAdmin,
  membershipHasPermission,
  membershipPermissions,
} from './lib/adminApi'

const AdminAuthContext = createContext(null)

export function AdminAuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let active = true

    const onUnauthorized = () => {
      if (!active) return
      setUser(null)
      setStatus('anonymous')
    }

    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)

    adminApi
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
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    }
  }, [])

  const login = useCallback(async (email, password) => {
    const { user: nextUser } = await adminApi.login(email, password)
    const membership = nextUser?.memberships?.find((item) => item.shop?.slug === SHOP_SLUG)

    if (!membership || !membershipCanAccessAdmin(membership)) {
      await adminApi.logout()
      throw new Error('This account does not have access to this bakery\u2019s studio desk.')
    }

    setUser(nextUser)
    setStatus('authenticated')
    return nextUser
  }, [])

  const logout = useCallback(async () => {
    try {
      await adminApi.logout()
    } catch {
      // The local session is cleared even if the API is unreachable.
    } finally {
      setUser(null)
      setStatus('anonymous')
    }
  }, [])

  const value = useMemo(() => {
    const shopMembership =
      user?.memberships?.find((item) => item.shop?.slug === SHOP_SLUG) ?? null
    const permissions = membershipPermissions(shopMembership)
    const can = (permission) => membershipHasPermission(shopMembership, permission)

    return {
      user,
      status,
      login,
      logout,
      shopMembership,
      permissions,
      can,
    }
  }, [user, status, login, logout])

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>
}

export function useAdminAuth() {
  const value = useContext(AdminAuthContext)
  if (!value) throw new Error('useAdminAuth must be used within an AdminAuthProvider')
  return value
}
