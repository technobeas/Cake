import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Loader2, LockKeyhole } from 'lucide-react'
import { Button } from '../design-system/components/buttons/Button'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Notice } from '../design-system/components/feedback/Notice'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { useAdminAuth } from './AdminAuthContext'

const reviewPoints = [
  'Track every order from payment review to pickup or delivery.',
  'Match every UTR against the order and amount due.',
  'See the bench queue, preparation steps and collection deadlines.',
]

export function AdminLoginPage() {
  const { status, login } = useAdminAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const from = location.state?.from?.startsWith('/admin/')
    ? location.state.from
    : '/admin'

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 text-[0.7rem] uppercase tracking-[0.2em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Checking your session
        </div>
      </div>
    )
  }

  if (status === 'authenticated') {
    return <Navigate to={from} replace />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!email.trim() || !password) {
      setError('Enter your email address and password to continue.')
      return
    }

    setSubmitting(true)
    try {
      await login(email.trim(), password, rememberMe)
      navigate(from, { replace: true })
    } catch (nextError) {
      setError(nextError.message || 'We could not sign you in. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line/70">
        <Container className="flex h-20 items-center justify-between">
          <Link to="/" aria-label="The Cake Atelier storefront" className="flex items-baseline gap-2">
            <span className="font-display text-[1.8rem] leading-none tracking-[-0.025em] text-ink">
              atelier<span className="text-brand">.</span>
            </span>
            <span className="hidden text-[0.48rem] font-medium uppercase tracking-[0.24em] text-muted sm:block">
              The Cake Atelier
            </span>
          </Link>
          <span className="flex items-center gap-2 text-[0.6rem] font-medium uppercase tracking-[0.18em] text-muted">
            <LockKeyhole className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
            Studio access
          </span>
        </Container>
      </header>

      <main>
        <Container className="grid gap-12 py-14 lg:grid-cols-[1fr_29rem] lg:gap-20 lg:py-20">
          <section className="max-w-xl self-center">
            <Eyebrow rule>Studio desk</Eyebrow>
            <h1 className="mt-6 font-display text-[2.7rem] leading-[1.04] tracking-[-0.03em] text-ink sm:text-6xl">
              Run the studio day
              <span className="italic text-brand"> with clarity.</span>
            </h1>
            <p className="mt-6 max-w-md text-[0.92rem] leading-relaxed text-muted">
              This is where the team checks payments, confirms orders, and moves each cake through
              the kitchen to pickup or delivery.
            </p>

            <ul className="mt-9 space-y-4">
              {reviewPoints.map((point) => (
                <li key={point} className="flex gap-3 text-[0.82rem] leading-relaxed text-ink/80">
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-brand"
                    strokeWidth={1.6}
                    aria-hidden="true"
                  />
                  <span>{point}</span>
                </li>
              ))}
            </ul>

            <Link
              to="/"
              className="mt-10 inline-flex items-center gap-2 text-[0.68rem] font-medium uppercase tracking-[0.18em] text-muted transition-colors hover:text-brand"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to storefront
            </Link>
          </section>

          <section className="self-center rounded-md border border-line/80 bg-paper p-6 shadow-soft sm:p-8">
            <p className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
              Team sign in
            </p>
            <h2 className="mt-3 font-display text-3xl text-ink">Open the studio desk</h2>
            <p className="mt-2 text-[0.82rem] leading-relaxed text-muted">
              Use your bakery team account.
            </p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5" noValidate>
              {error ? (
                <Notice tone="warning" title="We couldn't open the desk">
                  {error}
                </Notice>
              ) : null}

              <Field label="Email address" htmlFor="admin-email" required>
                <Input
                  id="admin-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@email.com"
                  autoFocus
                  required
                />
              </Field>

              <Field label="Password" htmlFor="admin-password" required>
                <Input
                  id="admin-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Your password"
                  required
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2.5 text-[0.78rem] text-ink/80">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(event) => setRememberMe(event.target.checked)}
                    className="size-4 rounded-sm border border-line accent-brand"
                  />
                  Keep me signed in for 30 days
                </label>
                <Link
                  to="/admin/forgot-password"
                  className="text-[0.7rem] font-medium uppercase tracking-[0.14em] text-muted transition-colors hover:text-brand"
                >
                  Forgot password?
                </Link>
              </div>

              <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                {submitting ? 'Signing in' : 'Sign in'}
              </Button>
            </form>

            <p className="mt-5 border-t border-line/60 pt-4 text-[0.7rem] leading-relaxed text-muted">
              Access is limited to team members with studio desk permissions. Ask the bakery
              owner if you need access.
            </p>
          </section>
        </Container>
      </main>
    </div>
  )
}
