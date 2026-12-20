import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { API_BASE } from '../storefront/lib/api'
import {
  MIN_RECORDED_WAKE_MS,
  recordWakeSample,
  readWakeSamples,
  summarizeWakeSamples,
} from './wakeEstimate'

/**
 * Render's free web services sleep after a quiet spell. The static storefront
 * stays up, so this provider knocks on the API until it wakes, then keeps a
 * light heartbeat while the tab is visible. Components use `status` to decide
 * whether to show cached public data or full, server-backed actions.
 */
const WAKE_DELAYS = [2500, 5000, 8000, 12000, 18000, 30000]
const HEARTBEAT_MS = 5 * 60 * 1000
const PING_TIMEOUT_MS = 8000

const ServerWakeContext = createContext({
  status: 'waking',
  attempts: 0,
  lastError: null,
  wakeStartedAt: 0,
  lastWakeMs: null,
  wakeEstimate: summarizeWakeSamples([]),
  wake: () => {},
})

function onlineEnvironment() {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false
}

export function ServerWakeProvider({ children }) {
  const [state, setState] = useState(() => ({
    status: onlineEnvironment() ? 'waking' : 'offline',
    attempts: 0,
    lastError: null,
    onlineAt: 0,
    wakeStartedAt: onlineEnvironment() ? Date.now() : 0,
    lastWakeMs: null,
    samples: onlineEnvironment() ? readWakeSamples(API_BASE) : [],
  }))
  const timerRef = useRef(null)
  const checkRef = useRef(null)
  const attemptsRef = useRef(0)
  // Measurement lives in refs: recording a sample is a side effect, so it must
  // not happen inside a state updater (React may run updaters twice in dev).
  const wakeStartedAtRef = useRef(0)
  const statusRef = useRef('waking')

  useEffect(() => {
    statusRef.current = state.status
    wakeStartedAtRef.current = state.wakeStartedAt
  }, [state.status, state.wakeStartedAt])

  const wake = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    attemptsRef.current = 0
    statusRef.current = 'waking'
    wakeStartedAtRef.current = Date.now()
    setState((current) => ({
      ...current,
      status: 'waking',
      attempts: 0,
      wakeStartedAt: wakeStartedAtRef.current,
    }))
    checkRef.current?.(true)
  }, [])

  useEffect(() => {
    let cancelled = false

    const schedule = (delay) => {
      if (cancelled) return
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => checkRef.current?.(false), delay)
    }

    const check = async (manual = false) => {
      if (cancelled) return
      if (!onlineEnvironment()) {
        statusRef.current = 'offline'
        setState((current) => ({ ...current, status: 'offline' }))
        schedule(6000)
        return
      }

      if (manual) {
        attemptsRef.current = 0
        statusRef.current = 'waking'
        wakeStartedAtRef.current = Date.now()
        setState((current) => ({
          ...current,
          status: 'waking',
          attempts: 0,
          lastError: null,
          wakeStartedAt: wakeStartedAtRef.current,
        }))
      }

      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), PING_TIMEOUT_MS)
      try {
        const response = await fetch(`${API_BASE}/health`, {
          cache: 'no-store',
          signal: controller.signal,
        })
        let payload = null
        try {
          payload = await response.json()
        } catch {
          payload = null
        }
        const ready = response.ok && payload?.data?.status === 'ok'
        if (cancelled) return

        if (ready) {
          attemptsRef.current = 0
          const now = Date.now()
          // Only a wake that took real time is worth remembering: an always-on
          // API answering in 40 ms says nothing about Render.
          const wasSleeping = statusRef.current !== 'online'
          const elapsed = wakeStartedAtRef.current ? now - wakeStartedAtRef.current : 0
          const measured = wasSleeping && elapsed >= MIN_RECORDED_WAKE_MS ? elapsed : null
          const samples = measured ? recordWakeSample(API_BASE, measured) : null
          statusRef.current = 'online'
          wakeStartedAtRef.current = 0
          setState((current) => ({
            ...current,
            status: 'online',
            attempts: 0,
            lastError: null,
            onlineAt: now,
            wakeStartedAt: 0,
            lastWakeMs: measured ?? current.lastWakeMs,
            samples: samples ?? current.samples,
          }))
          schedule(HEARTBEAT_MS)
          return
        }

        attemptsRef.current += 1
        // A heartbeat that suddenly finds the service gone starts a fresh
        // measurement, so later wakes are still timed.
        if (statusRef.current !== 'waking') {
          statusRef.current = 'waking'
          wakeStartedAtRef.current = Date.now()
        }
        setState((current) => ({
          ...current,
          status: 'waking',
          attempts: attemptsRef.current,
          lastError: payload?.error?.message || null,
          wakeStartedAt: wakeStartedAtRef.current || Date.now(),
        }))
        const delay = WAKE_DELAYS[Math.min(attemptsRef.current - 1, WAKE_DELAYS.length - 1)]
        schedule(delay)
      } catch (error) {
        if (cancelled) return
        attemptsRef.current += 1
        const online = onlineEnvironment()
        if (online && statusRef.current !== 'waking') {
          statusRef.current = 'waking'
          wakeStartedAtRef.current = Date.now()
        }
        if (!online) statusRef.current = 'offline'
        setState((current) => ({
          ...current,
          status: online ? 'waking' : 'offline',
          attempts: attemptsRef.current,
          lastError: error?.name === 'AbortError' ? 'Still waking the studio.' : null,
          wakeStartedAt: online ? wakeStartedAtRef.current || Date.now() : current.wakeStartedAt,
        }))
        const delay = onlineEnvironment()
          ? WAKE_DELAYS[Math.min(attemptsRef.current - 1, WAKE_DELAYS.length - 1)]
          : 6000
        schedule(delay)
      } finally {
        clearTimeout(timeout)
      }
    }

    checkRef.current = check
    check(true)

    const onOnline = () => {
      attemptsRef.current = 0
      check(true)
    }
    const onOffline = () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      statusRef.current = 'offline'
      setState((current) => ({ ...current, status: 'offline', lastError: null }))
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check(false)
    }

    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      cancelled = true
      if (timerRef.current) clearTimeout(timerRef.current)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisible)
      checkRef.current = null
    }
  }, [])

  const wakeEstimate = useMemo(() => summarizeWakeSamples(state.samples), [state.samples])

  return (
    <ServerWakeContext.Provider value={{ ...state, wakeEstimate, wake }}>
      {children}
    </ServerWakeContext.Provider>
  )
}

export function useServerWake() {
  return useContext(ServerWakeContext)
}
