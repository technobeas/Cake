import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, ShieldCheck } from 'lucide-react'
import { Button } from '../design-system/components/buttons/Button'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Notice } from '../design-system/components/feedback/Notice'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { usePlatformAuth } from './PlatformAuthContext'

export function PlatformLoginPage() {
  const { status, login } = usePlatformAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const from = location.state?.from?.startsWith('/platform')
    ? location.state.from
    : '/platform'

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
      setError('Enter your platform email address and password to continue.')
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
              Platform
            </span>
          </Link>
          <span className="flex items-center gap-2 text-[0.6rem] font-medium uppercase tracking-[0.18em] text-muted">
            <ShieldCheck className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
            Restricted access
          </span>
        </Container>
      </header>

      <main>
        <Container className="grid gap-12 py-14 lg:grid-cols-[1fr_27rem] lg:gap-20 lg:py-20">
          <section className="max-w-xl self-center">
            <Eyebrow rule>Platform console</Eyebrow>
            <h1 className="mt-6 font-display text-[2.7rem] leading-[1.04] tracking-[-0.03em] text-ink sm:text-6xl">
              Every bakery,
              <span className="italic text-brand"> one clear view.</span>
            </h1>
            <p className="mt-6 max-w-md text-[0.92rem] leading-relaxed text-muted">
              Register bakeries, assign their storefront addresses and custom domains, and keep
              every platform action auditable. Bakery teams never see this console.
            </p>

            <dl className="mt-9 grid max-w-md gap-4 sm:grid-cols-2">
              {[
                ['Tenant onboarding', 'Unique shop ID, slug and owner account in one step.'],
                ['Domain control', 'Subdomain and custom domain with explicit verification.'],
                ['Role-scoped access', 'Owner and admin manage; support can inspect safely.'],
                ['Audit trail', 'Every create, status change and domain edit is logged.'],
              ].map(([label, description]) => (
                <div key={label} className="rounded-md border border-line/70 bg-paper px-4 py-3.5">
                  <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-brand">
                    {label}
                  </dt>
                  <dd className="mt-1.5 text-[0.72rem] leading-relaxed text-muted">{description}</dd>
                </div>
              ))}
            </dl>

            <Link
              to="/"
              className="mt-9 inline-flex items-center gap-2 text-[0.68rem] font-medium uppercase tracking-[0.18em] text-muted transition-colors hover:text-brand"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to storefront
            </Link>
          </section>

          <section className="self-center rounded-md border border-line/80 bg-paper p-6 shadow-soft sm:p-8">
            <p className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
              Platform sign in
            </p>
            <h2 className="mt-3 font-display text-3xl text-ink">Open the console</h2>
            <p className="mt-2 text-[0.82rem] leading-relaxed text-muted">
              Use your platform administrator account.
            </p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5" noValidate>
              {error ? (
                <Notice tone="warning" title="Sign-in failed">
                  {error}
                </Notice>
              ) : null}

              <Field label="Email address" htmlFor="platform-email" required>
                <Input
                  id="platform-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="owner@email.com"
                  autoFocus
                  required
                />
              </Field>

              <Field label="Password" htmlFor="platform-password" required>
                <Input
                  id="platform-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Your password"
                  required
                />
              </Field>

              <label className="flex cursor-pointer items-center gap-2.5 text-[0.78rem] text-ink/80">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                  className="size-4 rounded-sm border border-line accent-brand"
                />
                Keep me signed in for 30 days
              </label>

              <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                {submitting ? 'Signing in' : 'Sign in to platform'}
              </Button>
            </form>

            <p className="mt-5 border-t border-line/60 pt-4 text-[0.7rem] leading-relaxed text-muted">
              Platform access is separate from the bakery studio desk. Ask the platform owner if
              your account needs administrator access.
            </p>
          </section>
        </Container>
      </main>
    </div>
  )
}
