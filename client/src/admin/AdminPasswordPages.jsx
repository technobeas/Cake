import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, KeyRound } from 'lucide-react'
import { Button } from '../design-system/components/buttons/Button'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Notice } from '../design-system/components/feedback/Notice'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { adminApi } from './lib/adminApi'

function StudioShell({ children }) {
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
            <KeyRound className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
            Studio access
          </span>
        </Container>
      </header>

      <main>
        <Container className="max-w-md py-16 sm:py-24">{children}</Container>
      </main>
    </div>
  )
}

export function AdminForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!email.trim()) {
      setError('Enter the email address on your studio account.')
      return
    }

    setSubmitting(true)
    try {
      setResult(await adminApi.forgotPassword(email.trim()))
    } catch (nextError) {
      setError(nextError.message || 'We could not start a password reset. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <StudioShell>
      <Eyebrow rule>Password reset</Eyebrow>
      <h1 className="mt-5 font-display text-4xl leading-tight tracking-[-0.03em] text-ink">
        Get back into the studio
      </h1>
      <p className="mt-3 text-[0.86rem] leading-relaxed text-muted">
        Enter your team email and we will send a reset link. Links stay valid for one hour.
      </p>

      {result ? (
        <div className="mt-7 space-y-5">
          <Notice tone="success" title="Check your inbox">
            {result.message || 'If that email belongs to a studio account, a reset link is on its way.'}
          </Notice>

          {result.resetToken ? (
            <div className="rounded-md border border-line/75 bg-paper p-4">
              <p className="text-[0.6rem] font-medium uppercase tracking-[0.16em] text-brand">
                Development shortcut
              </p>
              <p className="mt-2 text-[0.78rem] leading-relaxed text-muted">
                Mail delivery is not configured yet, so this local build can open the reset link
                directly.
              </p>
              <Button
                to={`/admin/reset-password?token=${encodeURIComponent(result.resetToken)}`}
                variant="outline"
                size="sm"
                className="mt-3"
              >
                Open reset link
              </Button>
            </div>
          ) : null}

          <Link
            to="/admin/login"
            className="inline-flex items-center gap-2 text-[0.68rem] font-medium uppercase tracking-[0.16em] text-muted transition-colors hover:text-brand"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-7 space-y-5" noValidate>
          {error ? (
            <Notice tone="warning" title="Reset could not start">
              {error}
            </Notice>
          ) : null}

          <Field label="Email address" htmlFor="reset-email" required>
            <Input
              id="reset-email"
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

          <Button type="submit" variant="primary" className="w-full" loading={submitting}>
            {submitting ? 'Sending' : 'Send reset link'}
          </Button>

          <Link
            to="/admin/login"
            className="inline-flex items-center gap-2 text-[0.68rem] font-medium uppercase tracking-[0.16em] text-muted transition-colors hover:text-brand"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to sign in
          </Link>
        </form>
      )}
    </StudioShell>
  )
}

export function AdminResetPasswordPage() {
  const [params] = useSearchParams()
  const [token, setToken] = useState(params.get('token') ?? '')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!token.trim()) {
      setError('Paste the reset token from your email.')
      return
    }
    if (password.length < 8) {
      setError('Choose a password with at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('The two passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      await adminApi.resetPassword(token.trim(), password)
      setDone(true)
    } catch (nextError) {
      setError(nextError.message || 'The password could not be reset. Request a new link.')
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <StudioShell>
        <Eyebrow rule>Password reset</Eyebrow>
        <h1 className="mt-5 font-display text-4xl leading-tight tracking-[-0.03em] text-ink">
          Password updated
        </h1>
        <div className="mt-6">
          <Notice tone="success" title="You can sign in again">
            Every existing session was signed out for safety. Use your new password to open the
            studio desk.
          </Notice>
        </div>
        <Button to="/admin/login" variant="primary" className="mt-6 w-full">
          Sign in
        </Button>
      </StudioShell>
    )
  }

  return (
    <StudioShell>
      <Eyebrow rule>Password reset</Eyebrow>
      <h1 className="mt-5 font-display text-4xl leading-tight tracking-[-0.03em] text-ink">
        Choose a new password
      </h1>
      <p className="mt-3 text-[0.86rem] leading-relaxed text-muted">
        Use at least 8 characters. Signing in with the new password signs out every other device.
      </p>

      <form onSubmit={handleSubmit} className="mt-7 space-y-5" noValidate>
        {error ? (
          <Notice tone="warning" title="Reset could not finish">
            {error}
          </Notice>
        ) : null}

        <Field label="Reset token" htmlFor="reset-token" hint="From your reset email." required>
          <Input
            id="reset-token"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="Paste the token"
            autoComplete="one-time-code"
            required
          />
        </Field>

        <Field label="New password" htmlFor="new-password" required>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
            required
          />
        </Field>

        <Field label="Confirm new password" htmlFor="confirm-password" required>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder="Repeat the password"
            required
          />
        </Field>

        <Button type="submit" variant="primary" className="w-full" loading={submitting}>
          {submitting ? 'Saving' : 'Save new password'}
        </Button>
      </form>
    </StudioShell>
  )
}
