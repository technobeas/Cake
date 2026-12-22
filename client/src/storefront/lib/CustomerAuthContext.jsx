import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { getShopSlug, tenantStorageKey } from '../../lib/tenant'
import { subscribeCatalogueChanges } from '../../lib/catalogSync'
import { UNAUTHORIZED_EVENT, customerApi, getCustomerToken } from './customerApi'
import { subscribeShopCatalogue } from './catalogueRealtime'
import { firebaseConfigured, handleGoogleRedirectResult, observeGoogleAuth, signInWithGoogle, signOutGoogle } from './firebase'
import {
  captureReferralCodeFromUrl,
  clearPendingReferralCode,
  pendingReferralCode,
} from './referral'

const KNOWN_KEY = 'atelier.customerKnown'
const knownKey = () => tenantStorageKey(KNOWN_KEY)

const CustomerAuthContext = createContext(null)

export function CustomerAuthProvider({ children }) {
  const [status, setStatus] = useState('loading')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const hydrate = useCallback(async () => {
    try {
      const profile = await customerApi.me()
      setData(profile)
      setStatus(profile ? 'authenticated' : 'anonymous')
      setError(null)
    } catch (loadError) {
      setData(null)
      setStatus('anonymous')
      setError(loadError)
      try {
        localStorage.removeItem(knownKey())
      } catch {
        // ignore storage failures
      }
    }
  }, [])

  useEffect(() => {
    captureReferralCodeFromUrl()

    let active = true
    let known = false
    try {
      known = localStorage.getItem(knownKey()) === '1'
    } catch {
      known = false
    }

    if (getCustomerToken() || known) {
      hydrate().finally(() => {
        if (!active) return
      })
    } else {
      setStatus('anonymous')
    }

    const onUnauthorized = () => {
      setData(null)
      setStatus('anonymous')
      try {
        localStorage.removeItem(knownKey())
      } catch {
        // ignore storage failures
      }
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)

    return () => {
      active = false
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    }
  }, [hydrate])

  // Admin changes to loyalty or shop rules reach open customer sessions.
  useEffect(() => {
    let lastRefresh = 0
    const refreshAccount = (payload) => {
      if (payload?.shopSlug && payload.shopSlug !== getShopSlug()) return
      if (!getCustomerToken()) return
      const reason = String(payload?.reason ?? '')
      if (reason && !/(loyalty|shop|reconnect|focus)/i.test(reason)) return
      const now = Date.now()
      if (now - lastRefresh < 1500) return
      lastRefresh = now
      customerApi
        .me()
        .then((profile) => {
          if (profile) {
            setData(profile)
            setStatus('authenticated')
            setError(null)
          }
        })
        .catch(() => {})
    }

    const unsubscribeLocal = subscribeCatalogueChanges(refreshAccount)
    const unsubscribeLive = subscribeShopCatalogue(getShopSlug(), refreshAccount)
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      refreshAccount({ reason: 'focus' })
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      unsubscribeLocal()
      unsubscribeLive()
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const completeGoogleLogin = useCallback(async (idToken, referralCode) => {
    const result = await customerApi.loginWithGoogle(
      idToken,
      referralCode || pendingReferralCode() || undefined,
    )
    clearPendingReferralCode()
    try {
      localStorage.setItem(knownKey(), '1')
    } catch {
      // ignore storage failures
    }
    await hydrate()
    return result
  }, [hydrate])

  // Some mobile browsers do not return a redirect result. Try once from the
  // Firebase auth state, guarded so login is not attempted twice.
  const redirectAttempted = useRef(false)
  useEffect(() => {
    if (!firebaseConfigured) return undefined
    const unsubscribe = observeGoogleAuth((user) => {
      if (!user || getCustomerToken() || redirectAttempted.current) return
      redirectAttempted.current = true
      user
        .getIdToken()
        .then((idToken) => completeGoogleLogin(idToken))
        .catch(() => {
          redirectAttempted.current = false
        })
    })
    return unsubscribe
  }, [completeGoogleLogin])

  const loginWithGoogle = useCallback(async (referralCode) => {
    const result = await signInWithGoogle()
    if (!result?.idToken) return null
    return completeGoogleLogin(result.idToken, referralCode)
  }, [completeGoogleLogin])

  // Finish a Google sign-in that used a redirect on mobile browsers.
  useEffect(() => {
    let active = true
    handleGoogleRedirectResult()
      .then((result) => {
        if (!result?.idToken) return
        return completeGoogleLogin(result.idToken)
      })
      .catch((redirectError) => {
        if (active) setError(redirectError)
      })
    return () => {
      active = false
    }
  }, [completeGoogleLogin])

  const logout = useCallback(async () => {
    try {
      await customerApi.logout()
    } catch {
      // Local sign-out still completes if the API cannot be reached.
    }
    await signOutGoogle()
    try {
      localStorage.removeItem(knownKey())
    } catch {
      // ignore storage failures
    }
    setData(null)
    setStatus('anonymous')
  }, [])

  const value = useMemo(
    () => ({
      status,
      customer: data?.customer ?? null,
      loyalty: data?.loyalty ?? null,
      consents: data?.consents ?? [],
      addresses: data?.addresses ?? [],
      referral: data?.referral ?? null,
      stats: data?.stats ?? { orders: 0 },
      error,
      loginWithGoogle,
      logout,
      refresh: hydrate,
      api: customerApi,
    }),
    [status, data, error, loginWithGoogle, logout, hydrate],
  )

  return <CustomerAuthContext.Provider value={value}>{children}</CustomerAuthContext.Provider>
}

export function useCustomerAuth() {
  const context = useContext(CustomerAuthContext)
  if (!context) throw new Error('useCustomerAuth must be used inside CustomerAuthProvider')
  return context
}
