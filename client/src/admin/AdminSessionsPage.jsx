import { useCallback, useEffect, useState } from 'react'
import { Laptop, LogOut, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { adminApi } from './lib/adminApi'

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function deviceLabel(userAgent) {
  if (!userAgent) return 'Unknown device'
  if (/mobile|android|iphone|ipad/i.test(userAgent)) return 'Mobile browser'
  if (/edg\//i.test(userAgent)) return 'Microsoft Edge'
  if (/chrome\//i.test(userAgent)) return 'Chrome browser'
  if (/firefox\//i.test(userAgent)) return 'Firefox browser'
  if (/safari\//i.test(userAgent)) return 'Safari browser'
  return 'Web browser'
}

export function AdminSessionsPage() {
  const [sessions, setSessions] = useState([])
  const [policy, setPolicy] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busyId, setBusyId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listSessions()
      setSessions(result.sessions)
      setPolicy(result.policy)
    } catch (loadError) {
      setError(loadError?.message || 'Your sessions could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function revoke(id) {
    setBusyId(id)
    setFeedback('')
    try {
      await adminApi.revokeSession(id)
      setFeedback('That device was signed out.')
      load()
    } catch (revokeError) {
      setError(revokeError?.message || 'That session could not be revoked.')
    } finally {
      setBusyId('')
    }
  }

  async function signOutOthers() {
    setBusyId('others')
    setFeedback('')
    try {
      const result = await adminApi.revokeOtherSessions()
      setFeedback(
        `${result?.revoked ?? 0} other session${result?.revoked === 1 ? '' : 's'} signed out.`,
      )
      load()
    } catch (revokeError) {
      setError(revokeError?.message || 'Other sessions could not be signed out.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Sessions
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Every signed-in browser holds its own refresh token. Sign out anything you no longer
            recognise.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={load}>
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={LogOut}
            loading={busyId === 'others'}
            onClick={signOutOthers}
            disabled={sessions.length <= 1}
          >
            Sign out other devices
          </Button>
        </div>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Session updated">
          {feedback}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-6" title="Sessions unavailable">
          {error}
        </Notice>
      ) : null}

      <div className="mt-7 rounded-md border border-line/75 bg-paper p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
            <ShieldCheck className="size-4" strokeWidth={1.6} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[0.8rem] font-medium text-ink">Session policy</p>
            <p className="mt-1 text-[0.78rem] leading-relaxed text-muted">
              A normal studio session expires after{' '}
              <strong className="font-medium text-ink">{policy?.standardHours ?? 12} hours</strong>.
              Choosing “keep me signed in” extends the session to{' '}
              <strong className="font-medium text-ink">{policy?.rememberMeDays ?? 30} days</strong> on
              that device.
            </p>
          </div>
        </div>
      </div>

      {sessions.length === 0 && !loading ? (
        <EmptyState
          icon={Laptop}
          className="mt-6 rounded-md border border-line/75 bg-paper"
          title="No active sessions"
          description="This browser will create a session the next time you sign in."
          action={
            <Button size="sm" to="/admin/login">
              Sign in
            </Button>
          }
        />
      ) : (
        <ul className="mt-6 space-y-2">
          {sessions.map((session) => {
            const mobile = /mobile|android|iphone|ipad/i.test(session.userAgent ?? '')
            const Icon = mobile ? Smartphone : Laptop
            return (
              <li
                key={session.id}
                className="flex flex-wrap items-center gap-4 rounded-md border border-line/75 bg-paper px-4 py-3.5"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-line/70 text-muted">
                  <Icon className="size-4" strokeWidth={1.6} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[0.84rem] font-medium text-ink">
                      {deviceLabel(session.userAgent)}
                    </p>
                    {session.current ? <Badge tone="success">This device</Badge> : null}
                    {session.rememberMe ? <Badge tone="outline">Remembered</Badge> : null}
                  </div>
                  <p className="mt-1 text-[0.7rem] text-muted">
                    {session.ip || 'Unknown IP'} · started {formatDateTime(session.createdAt)} ·
                    expires {formatDateTime(session.expiresAt)}
                  </p>
                </div>
                {session.current ? null : (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={busyId === session.id}
                    onClick={() => revoke(session.id)}
                  >
                    Sign out
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Container>
  )
}
