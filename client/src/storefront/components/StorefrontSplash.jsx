import { useEffect, useState } from 'react'
import { ArrowRight, Loader2, RefreshCw, Sparkles } from 'lucide-react'
import { Container } from '../../design-system/components/layout/Container'
import { Ornament } from '../../design-system/components/layout/Ornament'

const STEPS = [
  'Warming the ovens',
  'Unlocking the studio',
  'Laying out the collection',
  'Adding the finishing touches',
]

/**
 * First visits get a deliberate, interactive opening while Render wakes the
 * API. Returning customers never see this: their saved snapshot paints the
 * storefront immediately and the API catches up underneath it.
 */
export function StorefrontSplash({ wakeStatus, attempts = 0, error, onRetry, onWake }) {
  const [step, setStep] = useState(0)
  const [canNudge, setCanNudge] = useState(false)
  const [nudged, setNudged] = useState(false)
  const offline = wakeStatus === 'offline'
  const slow = attempts >= 2 || Boolean(error)

  useEffect(() => {
    const started = Date.now()
    const timer = setInterval(() => {
      setStep((current) => (current + 1) % STEPS.length)
      if (Date.now() - started > 1800) setCanNudge(true)
    }, 1600)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-canvas">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-10 size-[26rem] rounded-full border border-brand/10 bg-brand/[0.035] blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-32 bottom-0 size-[22rem] rounded-full border border-champagne/20 bg-champagne/10 blur-2xl"
      />

      <header className="relative border-b border-line/60">
        <Container className="flex h-20 items-center justify-between">
          <span className="font-display text-[1.8rem] leading-none tracking-[-0.025em] text-ink">
            atelier<span className="text-brand">.</span>
          </span>
          <span className="text-[0.58rem] font-medium uppercase tracking-[0.24em] text-muted">
            Handcrafted in Pune
          </span>
        </Container>
      </header>

      <main className="relative flex flex-1 items-center">
        <Container className="py-14">
          <div className="mx-auto max-w-2xl text-center">
            <div className="relative mx-auto flex size-32 items-center justify-center sm:size-36">
              <span className="splash-ring absolute inset-0 rounded-full border border-brand/20" />
              <span className="splash-ring splash-ring-late absolute inset-4 rounded-full border border-champagne/40" />
              <span className="relative flex size-20 items-center justify-center rounded-full bg-paper shadow-soft sm:size-24">
                <span className="absolute -top-1 flex gap-1" aria-hidden="true">
                  {[0, 1, 2].map((index) => (
                    <span
                      key={index}
                      className="splash-steam block h-4 w-[3px] rounded-full bg-brand/30"
                      style={{ animationDelay: `${index * 0.3}s` }}
                    />
                  ))}
                </span>
                <span
                  aria-hidden="true"
                  className="font-display text-4xl italic text-brand sm:text-5xl"
                >
                  a
                </span>
              </span>
            </div>

            <p className="mt-8 flex items-center justify-center gap-3 text-[0.58rem] font-medium uppercase tracking-[0.26em] text-brand">
              <Ornament variant="star" size={10} className="text-champagne" />
              {error ? 'The studio is taking a moment' : 'Opening the studio'}
              <Ornament variant="star" size={10} className="text-champagne" />
            </p>

            <h1 className="mt-5 font-display text-[clamp(2.2rem,5vw,3.4rem)] leading-[1.02] text-ink">
              Every cake begins
              <br />
              <span className="italic text-brand">with a little patience.</span>
            </h1>

            <p className="mx-auto mt-5 max-w-md text-[0.9rem] leading-relaxed text-muted">
              {offline
                ? 'You appear to be offline. Reconnect and we will open the collection for you.'
                : error
                  ? 'The free studio server is still waking up. We retry automatically, or you can nudge it below.'
                  : 'The atelier server rests between visits. We are waking it while the front of house gets ready.'}
            </p>

            {!error && !offline ? (
              <div className="mx-auto mt-8 max-w-sm">
                <div className="flex items-center justify-center gap-2 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
                  <Loader2 className="size-3.5 animate-spin text-brand" aria-hidden="true" />
                  <span key={step} className="splash-step">
                    {STEPS[step]}
                  </span>
                </div>
                <div className="mt-3 h-px overflow-hidden bg-line/70">
                  <div className="splash-progress h-full w-1/3 bg-brand" />
                </div>
              </div>
            ) : null}

            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              {(slow || canNudge) && !offline ? (
                <button
                  type="button"
                  onClick={() => {
                    setNudged(true)
                    onWake?.()
                  }}
                  className="inline-flex h-11 items-center gap-2 rounded-sm border border-ink bg-ink px-6 text-[0.68rem] font-medium uppercase tracking-[0.18em] text-canvas transition-colors hover:border-brand hover:bg-brand"
                >
                  {nudged ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="size-3.5" />
                  )}
                  {nudged ? 'Waking the studio' : 'Wake the studio now'}
                </button>
              ) : null}
              {error ? (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex h-11 items-center gap-2 rounded-sm border border-ink/25 px-6 text-[0.68rem] font-medium uppercase tracking-[0.18em] text-ink transition-colors hover:border-ink"
                >
                  <RefreshCw className="size-3.5" />
                  Try again
                </button>
              ) : null}
            </div>

            <p className="mt-8 inline-flex items-center gap-2 text-[0.62rem] uppercase tracking-[0.18em] text-muted/80">
              Returning? Your saved collection opens instantly.
              <ArrowRight className="size-3" aria-hidden="true" />
            </p>
          </div>
        </Container>
      </main>
    </div>
  )
}
