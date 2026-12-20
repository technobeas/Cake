import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../../design-system/components/buttons/Button'
import { useCustomerAuth } from '../lib/CustomerAuthContext'
import { clearPendingReferralCode, pendingReferralCode } from '../lib/referral'

function GoogleMark({ className }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.84l-3.88-3.02c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.33A7.2 7.2 0 0 1 4.9 12c0-.81.14-1.6.37-2.33V6.56H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.44l3.98-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.56l3.98 3.11C6.22 6.86 8.87 4.75 12 4.75Z"
      />
    </svg>
  )
}

export function GoogleSignInButton({ label = 'Continue with Google', onSuccess, className = '' }) {
  const { loginWithGoogle } = useCustomerAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleClick() {
    setBusy(true)
    setError('')
    try {
      const referralCode = pendingReferralCode()
      const result = await loginWithGoogle(referralCode || undefined)
      clearPendingReferralCode()
      if (result?.appliedReferral?.status) {
        toast.success('Signed in with Google', {
          description: 'Your referral code was applied.',
        })
      } else if (result?.referralIssue?.message) {
        toast.success('Signed in with Google', {
          description: result.referralIssue.message,
        })
      } else {
        toast.success('Signed in with Google')
      }
      onSuccess?.()
    } catch (signInError) {
      setError(signInError?.message || 'Google sign-in failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={className}>
      <Button type="button" onClick={handleClick} loading={busy} icon={GoogleMark} className="w-full">
        {label}
      </Button>
      {error ? (
        <p role="alert" className="mt-3 text-[0.74rem] leading-relaxed text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function AccountRequiredCard({ title, description, children }) {
  return (
    <div className="mx-auto mt-4 max-w-xl rounded-md border border-line/70 bg-paper p-6 shadow-soft sm:p-8">
      <p className="text-[0.62rem] font-medium uppercase tracking-[0.16em] text-brand">
        Account required
      </p>
      <h2 className="mt-2 font-display text-2xl text-ink">{title}</h2>
      {description ? (
        <p className="mt-2 text-[0.8rem] leading-relaxed text-muted">{description}</p>
      ) : null}
      <div className="mt-5">
        <GoogleSignInButton label="Continue with Google" />
      </div>
      <p className="mt-4 text-[0.68rem] leading-relaxed text-muted">
        Signing in with Google creates your account automatically. No password is needed.
      </p>
      {children}
    </div>
  )
}
