import { ArrowLeft, Loader2, RefreshCw, Store, WifiOff } from 'lucide-react'
import { Button } from '../../design-system/components/buttons/Button'
import { Container } from '../../design-system/components/layout/Container'

export function StorefrontLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas">
      <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.2em] text-muted">
        <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
        Opening the studio
      </div>
    </div>
  )
}

export function StorefrontUnavailable({ error, errorCode, errorStatus, onRetry }) {
  const missingShop = errorCode === 'SHOP_NOT_FOUND' || errorStatus === 404
  const Icon = missingShop ? Store : WifiOff

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="border-b border-line/70">
        <Container className="flex h-20 items-center">
          <a
            href="/"
            className="font-display text-[1.8rem] leading-none tracking-[-0.025em] text-ink"
            aria-label="Atelier platform home"
          >
            atelier<span className="text-brand">.</span>
          </a>
        </Container>
      </header>

      <main className="flex flex-1 items-center">
        <Container className="py-16">
          <div className="mx-auto max-w-xl rounded-md border border-line/70 bg-paper p-8 text-center shadow-soft sm:p-10">
            <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-brand/20 bg-brand/10 text-brand">
              <Icon className="size-6" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <p className="mt-5 text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
              {missingShop ? 'Storefront unavailable' : 'Connection problem'}
            </p>
            <h1 className="mt-3 font-display text-3xl leading-tight text-ink sm:text-4xl">
              {missingShop ? 'This bakery is not available.' : 'We could not open this bakery.'}
            </h1>
            <p className="mx-auto mt-4 max-w-md text-[0.86rem] leading-relaxed text-muted">
              {missingShop
                ? 'The shop link may be mistyped, or this bakery is paused. Check the address, or ask the studio for their current storefront link.'
                : error ||
                  'The studio could not be reached. Check your connection and try again in a moment.'}
            </p>

            <div className="mt-7 flex flex-wrap justify-center gap-3">
              {!missingShop ? (
                <Button variant="primary" icon={RefreshCw} onClick={onRetry}>
                  Try again
                </Button>
              ) : null}
              <Button to="/" variant="outline" icon={ArrowLeft}>
                Platform home
              </Button>
            </div>
          </div>
        </Container>
      </main>
    </div>
  )
}
