import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Gift,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { formatShortDate } from '../design-system/utilities/dates'
import { formatINR, formatINRPrecise } from '../design-system/utilities/money'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const TYPE_META = {
  EARN: { label: 'Earned', tone: 'success' },
  REDEEM: { label: 'Redeemed', tone: 'warning' },
  ADJUST: { label: 'Adjustment', tone: 'outline' },
  REVERSAL: { label: 'Reversal', tone: 'neutral' },
}

function toRupees(paise) {
  return String(Number((Number(paise || 0) / 100).toFixed(2)))
}

function toPaise(value) {
  return Math.round(Number(value || 0) * 100)
}

function toForm(config) {
  return {
    enabled: Boolean(config?.enabled),
    signupPoints: String(config?.signupPoints ?? 0),
    dailyLoginPoints: String(config?.dailyLoginPoints ?? 0),
    pointsPerHundredRupees: String(config?.pointsPerHundredRupees ?? 0),
    referralPoints: String(config?.referralPoints ?? 0),
    pointValue: toRupees(config?.redemptionPointValuePaise ?? 50),
    minRedeemPoints: String(config?.minRedeemPoints ?? 0),
    maxRedeemPointsPerOrder: String(config?.maxRedeemPointsPerOrder ?? 0),
    minOrder: toRupees(config?.minOrderPaiseForRedemption ?? 0),
  }
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return formatShortDate(date)
}

function formatPoints(value) {
  return Number(value ?? 0).toLocaleString('en-IN')
}

function Stat({ label, value, hint, tone = 'neutral' }) {
  return (
    <div className="rounded-md border border-line/75 bg-paper px-4 py-4">
      <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">{label}</dt>
      <dd
        className={cn(
          'mt-2 font-display text-2xl leading-none tabular-nums',
          tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-ink',
        )}
      >
        {value}
      </dd>
      <dd className="mt-2 text-[0.64rem] text-muted">{hint}</dd>
    </div>
  )
}

function SectionCard({ title, description, children }) {
  return (
    <section className="rounded-md border border-line/75 bg-paper p-5 sm:p-6">
      <div className="max-w-2xl">
        <h2 className="font-display text-xl text-ink">{title}</h2>
        {description ? (
          <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  )
}

export function AdminLoyaltyPage() {
  const { can } = useAdminAuth()
  const canManage = can('settings.manage')
  const [data, setData] = useState(null)
  const [form, setForm] = useState(null)
  const [baseline, setBaseline] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [feedback, setFeedback] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.getLoyalty()
      if (!result?.config) throw new Error('The loyalty programme could not be loaded.')
      setData(result)
      const next = toForm(result.config)
      setForm(next)
      setBaseline(next)
    } catch (loadError) {
      setError(loadError?.message || 'The loyalty programme could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const dirty = useMemo(
    () => Boolean(form && baseline) && JSON.stringify(form) !== JSON.stringify(baseline),
    [form, baseline],
  )

  const pointValuePaise = Math.max(0, toPaise(form?.pointValue))
  const minRedeem = Number(form?.minRedeemPoints || 0)
  const maxRedeem = Number(form?.maxRedeemPointsPerOrder || 0)

  function update(patch) {
    setForm((current) => ({ ...current, ...patch }))
    setFeedback('')
    setFormError('')
  }

  function validate() {
    const whole = [
      ['Welcome points', form.signupPoints],
      ['Daily sign-in points', form.dailyLoginPoints],
      ['Points per ₹100', form.pointsPerHundredRupees],
      ['Referral points', form.referralPoints],
      ['Minimum redemption', form.minRedeemPoints],
      ['Maximum points per order', form.maxRedeemPointsPerOrder],
    ]
    for (const [label, value] of whole) {
      if (!Number.isInteger(Number(value)) || Number(value) < 0) {
        return `${label} must be a whole number of points, zero or more.`
      }
    }
    if (!Number.isFinite(pointValuePaise) || pointValuePaise <= 0) {
      return 'The value of one point must be greater than zero.'
    }
    if (!Number.isFinite(toPaise(form.minOrder)) || toPaise(form.minOrder) < 0) {
      return 'The minimum order for redemption cannot be negative.'
    }
    if (maxRedeem < minRedeem) {
      return 'The maximum points per order cannot be lower than the minimum redemption.'
    }
    return ''
  }

  async function save() {
    const invalid = validate()
    if (invalid) {
      setFormError(invalid)
      return
    }
    setSaving(true)
    setError('')
    setFormError('')
    setFeedback('')
    try {
      const result = await adminApi.updateLoyaltySettings({
        enabled: form.enabled,
        signupPoints: Number(form.signupPoints),
        dailyLoginPoints: Number(form.dailyLoginPoints),
        pointsPerHundredRupees: Number(form.pointsPerHundredRupees),
        referralPoints: Number(form.referralPoints),
        redemptionPointValuePaise: pointValuePaise,
        minRedeemPoints: Number(form.minRedeemPoints),
        maxRedeemPointsPerOrder: Number(form.maxRedeemPointsPerOrder),
        minOrderPaiseForRedemption: toPaise(form.minOrder),
      })
      if (result?.config) {
        setData((current) => ({ ...current, config: result.config }))
        const next = toForm(result.config)
        setForm(next)
        setBaseline(next)
      }
      setFeedback('Loyalty rules saved. The storefront and checkout now use them.')
    } catch (saveError) {
      setError(saveError?.message || 'The loyalty rules could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Opening the loyalty book
        </div>
      </div>
    )
  }

  if (!form) {
    return (
      <Container>
        <Notice tone="warning" className="mt-8" title="Loyalty unavailable">
          {error || 'The loyalty programme could not be loaded.'}
        </Notice>
        <Button variant="outline" size="sm" icon={RefreshCw} className="mt-4" onClick={load}>
          Try again
        </Button>
      </Container>
    )
  }

  const stats = data?.stats ?? {}
  const recent = data?.recent ?? []
  const top = data?.top ?? []

  return (
    <Container>
      <header className="flex flex-col gap-5 border-b border-line/60 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[clamp(2rem,3.4vw,2.75rem)] leading-[1.05] text-ink">
            Loyalty programme
          </h1>
          <p className="mt-3 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Points are earned on completed, fully paid orders and redeemed against merchandise.
            These rules are enforced on the server, so the storefront, checkout and receipts agree.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge tone={form.enabled ? 'success' : 'neutral'}>
              {form.enabled ? 'Active' : 'Paused'}
            </Badge>
            <Badge tone="outline">
              1 point = {formatINRPrecise(pointValuePaise)}
            </Badge>
            {form.enabled && minRedeem > 0 ? (
              <Badge tone="neutral">
                Redeem from {formatPoints(minRedeem)} points
              </Badge>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon={RefreshCw} onClick={load} disabled={saving}>
            Refresh
          </Button>
          <Button
            size="sm"
            icon={Save}
            loading={saving}
            disabled={!canManage || !dirty}
            onClick={save}
          >
            {dirty ? 'Save changes' : 'All saved'}
          </Button>
        </div>
      </header>

      {!canManage ? (
        <Notice tone="neutral" className="mt-6" title="Read only">
          Your role can view the loyalty programme but not change its rules. Ask the owner for
          settings access.
        </Notice>
      ) : null}

      {feedback ? (
        <Notice tone="success" className="mt-5" title="Saved">
          {feedback}
        </Notice>
      ) : null}

      {formError ? (
        <Notice tone="warning" className="mt-5" title="Check this">
          {formError}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-5" title="Loyalty unavailable">
          {error}
        </Notice>
      ) : null}

      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Members"
          value={formatPoints(stats.members)}
          hint={`${formatPoints(stats.activeMembers)} with a points balance`}
        />
        <Stat
          label="Points outstanding"
          value={formatPoints(stats.outstandingPoints)}
          hint={`${formatPoints(stats.lifetimeEarned)} earned all time`}
          tone="warning"
        />
        <Stat
          label="Earned · 30 days"
          value={formatPoints(stats.earnedLast30)}
          hint="Completed orders and bonuses"
          tone="success"
        />
        <Stat
          label="Redeemed · 30 days"
          value={formatPoints(stats.redeemedLast30)}
          hint={`${formatPoints(stats.lifetimeRedeemed)} redeemed all time`}
        />
      </dl>

      <div className="mt-5 grid gap-5 pb-16">
        <SectionCard
          title="Programme status"
          description="Pausing hides earning and redemption while keeping every balance and ledger entry intact. Adjust an individual customer's points from their customer record."
        >
          <div className="flex items-start justify-between gap-5">
            <div className="max-w-xl">
              <p className="flex items-center gap-2 text-[0.82rem] font-medium text-ink">
                <Sparkles className="size-3.5 text-brand" strokeWidth={1.7} aria-hidden="true" />
                Offer loyalty points
              </p>
              <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">
                When off, customers cannot earn or redeem points. The ledger, referrals and all
                balances stay exactly as they are.
              </p>
            </div>
            <Toggle
              checked={form.enabled}
              onChange={(value) => update({ enabled: value })}
              label="Loyalty programme enabled"
              disabled={!canManage}
            />
          </div>
        </SectionCard>

        <SectionCard
          title="How points work"
          description="This is the complete customer journey, calculated from the rules below. The same live numbers appear in each customer's account under Loyalty."
        >
          <ol className="space-y-3 text-[0.78rem] leading-relaxed text-muted">
            <li className="flex gap-3">
              <span className="font-display text-lg leading-none text-brand">1</span>
              <span>
                <span className="font-medium text-ink">Creating an account</span> adds{' '}
                {formatPoints(form.signupPoints)} welcome points, once.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-display text-lg leading-none text-brand">2</span>
              <span>
                <span className="font-medium text-ink">The first sign-in each day</span> adds{' '}
                {formatPoints(form.dailyLoginPoints)} points, once per studio calendar day.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-display text-lg leading-none text-brand">3</span>
              <span>
                <span className="font-medium text-ink">A completed, fully paid order</span> earns{' '}
                {formatPoints(form.pointsPerHundredRupees)} points for every full ₹100 of merchandise
                after discounts. Delivery fees never earn points, and points land only after the
                order is completed.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-display text-lg leading-none text-brand">4</span>
              <span>
                <span className="font-medium text-ink">A referral</span> adds{' '}
                {formatPoints(form.referralPoints)} points to both the referrer and the referred
                friend after the friend's first completed order.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-display text-lg leading-none text-brand">5</span>
              <span>
                <span className="font-medium text-ink">At checkout</span> a customer can redeem from{' '}
                {formatPoints(form.minRedeemPoints)} points on merchandise of{' '}
                {formatINR(Number(form.minOrder || 0) * 100)} or more. Each point is worth{' '}
                {formatINRPrecise(pointValuePaise)}, capped at{' '}
                {formatPoints(form.maxRedeemPointsPerOrder)}{' '}
                points per order.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-display text-lg leading-none text-brand">6</span>
              <span>
                <span className="font-medium text-ink">If an order is cancelled</span>, redeemed
                points are returned. Refunds never create new points, and every movement is kept in
                the ledger with its reason.
              </span>
            </li>
          </ol>
        </SectionCard>

        <div className="grid gap-5 lg:grid-cols-2">
          <SectionCard
            title="How customers earn"
            description="Bonuses are awarded once per customer, per shop day or per completed order as noted."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Welcome points"
                htmlFor="loyalty-signup"
                hint="Once, when an account is created."
              >
                <Input
                  id="loyalty-signup"
                  type="number"
                  min="0"
                  step="1"
                  value={form.signupPoints}
                  onChange={(event) => update({ signupPoints: event.target.value })}
                  disabled={!canManage}
                />
              </Field>
              <Field
                label="Daily sign-in points"
                htmlFor="loyalty-daily"
                hint="Once per shop calendar day."
              >
                <Input
                  id="loyalty-daily"
                  type="number"
                  min="0"
                  step="1"
                  value={form.dailyLoginPoints}
                  onChange={(event) => update({ dailyLoginPoints: event.target.value })}
                  disabled={!canManage}
                />
              </Field>
              <Field
                label="Points per ₹100 spent"
                htmlFor="loyalty-earn-rate"
                hint="Based on merchandise after discounts; delivery fees never earn points."
              >
                <Input
                  id="loyalty-earn-rate"
                  type="number"
                  min="0"
                  step="1"
                  value={form.pointsPerHundredRupees}
                  onChange={(event) => update({ pointsPerHundredRupees: event.target.value })}
                  disabled={!canManage}
                />
              </Field>
              <Field
                label="Referral bonus"
                htmlFor="loyalty-referral"
                hint="Paid to the referrer and the friend after the first completed order."
              >
                <Input
                  id="loyalty-referral"
                  type="number"
                  min="0"
                  step="1"
                  value={form.referralPoints}
                  onChange={(event) => update({ referralPoints: event.target.value })}
                  disabled={!canManage}
                />
              </Field>
            </div>
            <div className="mt-5 rounded-sm bg-sand/35 px-3.5 py-3 text-[0.7rem] leading-relaxed text-muted">
              <Gift className="mr-1.5 inline size-3.5 text-brand" strokeWidth={1.7} />
              A ₹2,000 order earns{' '}
              <span className="font-medium text-ink">
                {Math.floor(200000 / 10000) * Number(form.pointsPerHundredRupees || 0)} points
              </span>{' '}
              at this rate.
            </div>
          </SectionCard>

          <SectionCard
            title="How points redeem"
            description="Redemption only applies to merchandise, never delivery fees, and is validated again at checkout."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Value of one point"
                htmlFor="loyalty-point-value"
                hint="In rupees. Use 0.5 for ₹0.50 per point."
              >
                <Input
                  id="loyalty-point-value"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={form.pointValue}
                  onChange={(event) => update({ pointValue: event.target.value })}
                  disabled={!canManage}
                />
              </Field>
              <Field
                label="Minimum points per order"
                htmlFor="loyalty-min-redeem"
                hint="Smallest redemption a customer can make."
              >
                <Input
                  id="loyalty-min-redeem"
                  type="number"
                  min="0"
                  step="1"
                  value={form.minRedeemPoints}
                  onChange={(event) => update({ minRedeemPoints: event.target.value })}
                  disabled={!canManage}
                />
              </Field>
              <Field
                label="Maximum points per order"
                htmlFor="loyalty-max-redeem"
                hint="Caps how much one order can discount."
              >
                <Input
                  id="loyalty-max-redeem"
                  type="number"
                  min="0"
                  step="1"
                  value={form.maxRedeemPointsPerOrder}
                  onChange={(event) => update({ maxRedeemPointsPerOrder: event.target.value })}
                  disabled={!canManage}
                />
              </Field>
              <Field
                label="Minimum order value"
                htmlFor="loyalty-min-order"
                hint="Merchandise value before points are applied."
              >
                <Input
                  id="loyalty-min-order"
                  type="number"
                  min="0"
                  step="1"
                  value={form.minOrder}
                  onChange={(event) => update({ minOrder: event.target.value })}
                  disabled={!canManage}
                />
              </Field>
            </div>
            <div className="mt-5 rounded-sm bg-sand/35 px-3.5 py-3 text-[0.7rem] leading-relaxed text-muted">
              <TrendingUp className="mr-1.5 inline size-3.5 text-brand" strokeWidth={1.7} />
              {minRedeem > 0 ? `${formatPoints(minRedeem)} points` : 'Points'} are worth{' '}
              <span className="font-medium text-ink">
                {formatINR(minRedeem * pointValuePaise)}
              </span>{' '}
              off, up to {formatINR(maxRedeem * pointValuePaise)} per order.
            </div>
          </SectionCard>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <section className="rounded-md border border-line/75 bg-paper">
            <div className="flex items-center justify-between gap-3 border-b border-line/60 px-5 py-4">
              <div>
                <h2 className="font-display text-lg text-ink">Recent points activity</h2>
                <p className="mt-0.5 text-[0.7rem] text-muted">The last 12 ledger entries.</p>
              </div>
              <Star className="size-4 text-brand" strokeWidth={1.7} aria-hidden="true" />
            </div>
            {recent.length === 0 ? (
              <EmptyState
                icon={Star}
                title="No points activity yet"
                description="Welcome bonuses, completed orders, redemptions and adjustments will appear here."
              />
            ) : (
              <>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[34rem] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-line/60 bg-sand/25 text-[0.56rem] font-medium uppercase tracking-[0.14em] text-muted">
                        <th className="px-4 py-2.5">When</th>
                        <th className="px-4 py-2.5">Customer</th>
                        <th className="px-4 py-2.5">Activity</th>
                        <th className="px-4 py-2.5 text-right">Points</th>
                        <th className="px-4 py-2.5 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/50">
                      {recent.map((entry) => {
                        const meta = TYPE_META[entry.type] ?? { label: entry.type, tone: 'neutral' }
                        return (
                          <tr key={entry.id}>
                            <td className="px-4 py-3 text-[0.68rem] text-muted">
                              {formatDate(entry.createdAt)}
                            </td>
                            <td className="px-4 py-3">
                              <p className="text-[0.74rem] text-ink">
                                {entry.customer?.name ?? 'Deleted customer'}
                              </p>
                              <p className="text-[0.62rem] text-muted">
                                {entry.customer?.phone ?? '—'}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <Badge tone={meta.tone}>{meta.label}</Badge>
                              <p className="mt-1 max-w-[15rem] truncate text-[0.62rem] text-muted">
                                {entry.reason}
                              </p>
                            </td>
                            <td
                              className={cn(
                                'px-4 py-3 text-right text-[0.74rem] tabular-nums',
                                entry.points > 0 ? 'text-success' : 'text-danger',
                              )}
                            >
                              {entry.points > 0 ? '+' : ''}
                              {formatPoints(entry.points)}
                            </td>
                            <td className="px-4 py-3 text-right text-[0.74rem] tabular-nums text-ink">
                              {formatPoints(entry.balanceAfter)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <ul className="divide-y divide-line/50 sm:hidden">
                  {recent.map((entry) => {
                    const meta = TYPE_META[entry.type] ?? { label: entry.type, tone: 'neutral' }
                    return (
                      <li key={entry.id} className="px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-[0.76rem] text-ink">
                              {entry.customer?.name ?? 'Deleted customer'}
                            </p>
                            <p className="text-[0.62rem] text-muted">{formatDate(entry.createdAt)}</p>
                          </div>
                          <span
                            className={cn(
                              'text-[0.76rem] tabular-nums',
                              entry.points > 0 ? 'text-success' : 'text-danger',
                            )}
                          >
                            {entry.points > 0 ? '+' : ''}
                            {formatPoints(entry.points)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                          <span className="truncate text-[0.64rem] text-muted">{entry.reason}</span>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </section>

          <section className="rounded-md border border-line/75 bg-paper">
            <div className="flex items-center justify-between gap-3 border-b border-line/60 px-5 py-4">
              <div>
                <h2 className="font-display text-lg text-ink">Top members</h2>
                <p className="mt-0.5 text-[0.7rem] text-muted">Highest current balances.</p>
              </div>
              <Users className="size-4 text-brand" strokeWidth={1.7} aria-hidden="true" />
            </div>
            {top.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No members yet"
                description="Customers join the programme when they create an account or place their first order."
              />
            ) : (
              <ol className="divide-y divide-line/50">
                {top.map((account, index) => (
                  <li key={account.customerId} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-sand/60 text-[0.62rem] font-medium text-muted">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.76rem] text-ink">
                        {account.customer?.name ?? 'Deleted customer'}
                      </p>
                      <p className="truncate text-[0.62rem] text-muted">
                        {account.customer?.phone ?? '—'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[0.76rem] tabular-nums text-ink">
                        {formatPoints(account.balance)}
                      </p>
                      <p className="text-[0.58rem] text-muted">points</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <div className="border-t border-line/60 px-5 py-3">
              <Link
                to="/admin/customers"
                className="inline-flex items-center gap-1 text-[0.62rem] uppercase tracking-[0.12em] text-muted transition-colors hover:text-brand"
              >
                Manage customer points <ArrowRight className="size-3" />
              </Link>
            </div>
          </section>
        </div>
      </div>
    </Container>
  )
}
