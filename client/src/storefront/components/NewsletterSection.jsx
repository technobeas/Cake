import { useState } from 'react'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { writeJSON } from '../../design-system/utilities/storage'

const NEWSLETTER_KEY = 'atelier.newsletter.v1'

export function NewsletterSection() {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('')

  function subscribe(event) {
    event.preventDefault()
    const cleaned = email.trim()

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) {
      setStatus('error')
      setMessage('Please enter a valid email address.')
      return
    }

    writeJSON(NEWSLETTER_KEY, { email: cleaned, subscribedAt: new Date().toISOString() })
    setStatus('success')
    setMessage('You’re on the list. Watch your inbox for something sweet.')
    setEmail('')
  }

  return (
    <Section tone="brand" gap="compact" className="relative overflow-hidden">
      <Ornament
        variant="star"
        size={120}
        className="pointer-events-none absolute -right-10 -top-12 text-white/10"
      />
      <Container>
        <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
          <div>
            <Eyebrow tone="light">A note from the atelier</Eyebrow>
            <h2 className="mt-4 font-display text-section font-normal text-white">
              Sweet things, occasionally.
            </h2>
            <p className="mt-3 max-w-md text-[0.88rem] leading-relaxed text-white/70">
              Seasonal cakes, studio news and first access to limited editions. One thoughtful
              note a month — never a flood.
            </p>
          </div>

          <div>
            {status === 'success' ? (
              <div className="flex items-start gap-3 border-t border-white/30 pt-5" role="status">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-white" strokeWidth={1.5} />
                <div>
                  <p className="text-[0.9rem] font-medium text-white">You’re on the list.</p>
                  <p className="mt-1 text-[0.78rem] leading-relaxed text-white/70">{message}</p>
                </div>
              </div>
            ) : (
              <form onSubmit={subscribe} noValidate>
                <div className="flex items-center gap-3 border-b border-white/40 pb-2">
                  <label htmlFor="newsletter-email" className="sr-only">
                    Email address
                  </label>
                  <input
                    id="newsletter-email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value)
                      if (status === 'error') setStatus('idle')
                    }}
                    placeholder="Your email address"
                    aria-invalid={status === 'error' || undefined}
                    aria-describedby={status === 'error' ? 'newsletter-error' : 'newsletter-note'}
                    className="h-9 w-full border-0 bg-transparent text-[0.95rem] text-white placeholder:text-white/45 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Subscribe to the newsletter"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/40 text-white transition-colors hover:bg-white hover:text-brand"
                  >
                    <ArrowRight className="size-4" />
                  </button>
                </div>
                {status === 'error' ? (
                  <p id="newsletter-error" role="alert" className="mt-2 text-[0.72rem] text-white">
                    {message}
                  </p>
                ) : (
                  <p id="newsletter-note" className="mt-2 text-[0.68rem] text-white/50">
                    No more than one note a month. Unsubscribe anytime.
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      </Container>
    </Section>
  )
}
