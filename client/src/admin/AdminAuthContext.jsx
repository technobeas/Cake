import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  getShopSlug,
  UNAUTHORIZED_EVENT,
  adminApi,
  membershipCanAccessAdmin,
  membershipHasPermission,
  membershipPermissions,
} from './lib/adminApi'

const AdminAuthContext = createContext(null)

export function AdminAuthProvider({ children }) {
  const shopSlug = getShopSlug()
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')
  const [entitlements, setEntitlements] = useState(null)
  const [catalog, setCatalog] = useState(null)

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
        // A session that exists but has no membership on this bakery must stay
        // signed out here, otherwise /admin/login redirects to /admin and the
        // home redirect sends it straight back in a loop.
        const membership = nextUser?.memberships?.find((item) => item.shop?.slug === shopSlug)
        const allowed = Boolean(nextUser && membership && membershipCanAccessAdmin(membership))
        setUser(allowed ? nextUser : null)
        setStatus(allowed ? 'authenticated' : 'anonymous')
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

  useEffect(() => {
    if (status !== 'authenticated') {
      if (status === 'anonymous') {
        setEntitlements(null)
        setCatalog(null)
      }
      return undefined
    }

    let active = true
    adminApi
      .getShop()
      .then((result) => {
        if (!active) return
        setEntitlements(result.entitlements)
        setCatalog(result.catalog)
      })
      .catch(() => {
        if (!active) return
        setEntitlements(null)
        setCatalog(null)
      })

    return () => {
      active = false
    }
  }, [status, user])

  const login = useCallback(async (email, password, rememberMe = false) => {
    const { user: nextUser } = await adminApi.login(email, password, rememberMe)
    const membership = nextUser?.memberships?.find((item) => item.shop?.slug === shopSlug)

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
      user?.memberships?.find((item) => item.shop?.slug === shopSlug) ?? null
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
      entitlements,
      catalog,
      plan: entitlements?.plan ?? null,
      hasFeature: (feature) => Boolean(entitlements?.features?.[feature]),
    }
  }, [user, status, login, logout, entitlements, catalog, shopSlug])

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>
}

export function useAdminAuth() {
  const value = useContext(AdminAuthContext)
  if (!value) throw new Error('useAdminAuth must be used within an AdminAuthProvider')
  return value
}
