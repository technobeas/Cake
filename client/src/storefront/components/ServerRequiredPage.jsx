import { CloudOff, Loader2, RefreshCw, ShoppingBag } from 'lucide-react'
import { Container } from '../../design-system/components/layout/Container'
import { Button } from '../../design-system/components/buttons/Button'
import { useServerWake } from '../../lib/ServerWakeContext'
import { describeWakeEstimate, describeWakeEstimateLong } from '../../lib/wakeEstimate'
import { useCatalog } from '../lib/CatalogContext'

/**
 * Ordering, accounts and requests write to the API, so they politely wait for
 * the free server to wake instead of failing halfway through a form. Everything
 * read-only keeps working from the saved snapshot.
 */
export function ServerRequiredPage({ title = 'One moment — the studio is waking.' }) {
  const { status, attempts, wake, wakeEstimate } = useServerWake()
  const { reload } = useCatalog()
  const offline = status === 'offline'

  return (
    <Container className="py-16 sm:py-24">
      <div className="mx-auto max-w-xl rounded-lg border border-line/70 bg-paper p-8 text-center shadow-soft sm:p-10">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-brand/20 bg-brand/10 text-brand">
          <CloudOff className="size-6" strokeWidth={1.5} aria-hidden="true" />
        </span>
        <p className="mt-5 text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
          {offline ? 'Offline' : 'Cached collection'}
        </p>
        <h1 className="mt-3 font-display text-3xl leading-tight text-ink sm:text-4xl">{title}</h1>
        <p className="mx-auto mt-4 max-w-md text-[0.86rem] leading-relaxed text-muted">
          {offline
            ? 'You are browsing from the saved collection. Reconnect to place an order, sign in or send a request.'
            : `Your saved menu is ready to browse. Checkout and account pages open as soon as the atelier server answers${attempts > 1 ? ` (attempt ${attempts})` : ''}.`}
        </p>
        {!offline ? (
          <p
            title={describeWakeEstimateLong(wakeEstimate)}
            className="mx-auto mt-3 max-w-md text-[0.74rem] text-muted/80"
          >
            {describeWakeEstimate(wakeEstimate)}. Nothing is lost while you wait.
          </p>
        ) : null}

        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {!offline ? (
            <Button
              variant="primary"
              icon={status === 'waking' ? Loader2 : RefreshCw}
              onClick={() => {
                wake()
                reload()
              }}
            >
              {status === 'waking' ? 'Waking the studio' : 'Try now'}
            </Button>
          ) : null}
          <Button to="/shop" variant="outline" icon={ShoppingBag}>
            Browse the collection
          </Button>
        </div>
      </div>
    </Container>
  )
}
