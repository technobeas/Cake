import { useEffect, useState } from 'react'
import { RefreshCw, WifiOff, X } from 'lucide-react'

/**
 * Registers the production app shell and surfaces a deliberate update prompt.
 * The banner is intentionally tiny and theme-neutral so it can live above the
 * storefront, studio desk or platform console.
 */
export function PwaUpdater() {
  const [waiting, setWaiting] = useState(null)
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine === false : false,
  )
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const onOnline = () => setOffline(false)
    const onOffline = () => setOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    if (!('serviceWorker' in navigator) || import.meta.env.DEV) {
      return () => {
        window.removeEventListener('online', onOnline)
        window.removeEventListener('offline', onOffline)
      }
    }

    let active = true
    const listenForWaiting = (registration) => {
      if (!active) return
      if (registration.waiting && navigator.serviceWorker.controller) {
        setWaiting(registration.waiting)
      }
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing
        if (!installing) return
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            setWaiting(installing)
          }
        })
      })
    }

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        listenForWaiting(registration)
        registration.update().catch(() => {})
      })
      .catch(() => {
        // Offline install or a non-secure origin: the app still runs normally.
      })

    let refreshing = false
    const onControllerChange = () => {
      if (refreshing) return
      refreshing = true
      window.location.reload()
    }
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    return () => {
      active = false
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
    }
  }, [])

  if (dismissed) return null

  if (offline) {
    return (
      <div className="fixed inset-x-3 bottom-3 z-[90] mx-auto flex max-w-md items-center gap-2 rounded-md border border-warning/30 bg-paper px-3 py-2 text-[0.72rem] text-ink shadow-lift sm:left-auto sm:right-4">
        <WifiOff className="size-3.5 shrink-0 text-warning" />
        <span className="flex-1">You’re offline. Saved pages still work.</span>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss offline notice"
          className="text-muted hover:text-ink"
        >
          <X className="size-3.5" />
        </button>
      </div>
    )
  }

  if (!waiting) return null

  return (
    <div className="fixed inset-x-3 bottom-3 z-[90] mx-auto flex max-w-md items-center gap-3 rounded-md border border-line/70 bg-paper px-3 py-2.5 shadow-lift sm:left-auto sm:right-4">
      <RefreshCw className="size-3.5 shrink-0 text-brand" />
      <span className="flex-1 text-[0.72rem] leading-snug text-ink">
        A new version of the atelier is ready.
      </span>
      <button
        type="button"
        onClick={() => {
          waiting.postMessage({ type: 'SKIP_WAITING' })
          setWaiting(null)
        }}
        className="shrink-0 text-[0.62rem] font-medium uppercase tracking-[0.12em] text-brand hover:text-ink"
      >
        Reload
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss update notice"
        className="shrink-0 text-muted hover:text-ink"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
