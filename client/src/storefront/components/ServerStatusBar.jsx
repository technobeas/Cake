import { useEffect, useState } from 'react'
import { CloudOff, Cloud, RefreshCw, WifiOff } from 'lucide-react'
import { useServerWake } from '../../lib/ServerWakeContext'
import { describeWakeEstimate, describeWakeEstimateLong } from '../../lib/wakeEstimate'
import { relativeTime } from '../../design-system/utilities/dates'
import { useCatalog } from '../lib/CatalogContext'

/**
 * A quiet, persistent explanation of which mode the storefront is in. It keeps
 * a saved menu from ever looking broken: browsing is real, checkout waits for
 * the API, and the retry is always one tap away.
 */
export function ServerStatusBar() {
  const { status, attempts, wake, wakeStartedAt, wakeEstimate } = useServerWake()
  const { shop, source, syncing, stale, cachedAt, syncError, reload } = useCatalog()
  const [clock, setClock] = useState(() => Date.now())
  const waking = status === 'waking'

  // A live elapsed counter keeps the estimate honest: the customer can see
  // whether the wait is still inside the usual window or running long.
  useEffect(() => {
    if (!waking) return undefined
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [waking])

  if (!shop) return null

  const saving = source === 'cache' || stale
  const offline = status === 'offline'
  const elapsedMs = waking && wakeStartedAt ? Math.max(0, clock - wakeStartedAt) : 0
  const estimate = waking ? describeWakeEstimate(wakeEstimate, { elapsedMs }) : ''
  const estimateTitle = waking ? describeWakeEstimateLong(wakeEstimate) : undefined

  // A healthy, freshly-fetched storefront stays quiet; only a snapshot, a
  // sleeping API or an offline browser needs explaining.
  if (!saving && !waking && !offline) return null

  const Icon = offline ? WifiOff : saving ? Cloud : CloudOff
  const label = offline
    ? 'Offline · saved collection'
    : saving && waking
      ? 'Showing your saved collection · studio waking'
      : saving
        ? 'Showing your saved collection'
        : 'Studio waking'

  const detail = offline
    ? 'Browsing still works. Reconnect to check out.'
    : saving && cachedAt
      ? `Saved ${relativeTime(cachedAt)}${syncError ? ' · retrying' : ''}${waking ? ` · ${estimate}` : ''}`
      : `${estimate || 'Retrying automatically'}${attempts > 1 ? ` · attempt ${attempts}` : ''}`

  return (
    <div className="no-print border-b border-brand/15 bg-brand/[0.055]">
      <div className="container-editorial flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
        <p className="flex min-w-0 items-center gap-2 text-[0.61rem] font-medium uppercase tracking-[0.16em] text-ink/80">
          <Icon className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
          <span className="truncate">{label}</span>
          <span
            title={estimateTitle}
            className="hidden truncate text-[0.61rem] font-normal normal-case tracking-normal text-muted sm:inline"
          >
            {detail}
          </span>
        </p>
        <div className="flex items-center gap-3">
          {!offline ? (
            <button
              type="button"
              onClick={() => {
                wake()
                reload()
              }}
              className="inline-flex items-center gap-1.5 text-[0.58rem] font-medium uppercase tracking-[0.14em] text-brand transition-colors hover:text-ink"
            >
              <RefreshCw className={`size-3 ${syncing || waking ? 'animate-spin' : ''}`} />
              {syncing ? 'Refreshing' : waking ? 'Waking' : 'Refresh'}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
