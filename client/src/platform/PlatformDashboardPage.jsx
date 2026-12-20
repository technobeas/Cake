import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  BellRing,
  CalendarClock,
  Globe2,
  Layers,
  Loader2,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Store,
  Wallet,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { platformApi } from './lib/platformApi'
import {
  actionLabel,
  formatPlatformDate,
  ShopStatusBadge,
  Stat,
} from './components/PlatformUi'

function formatINR(paise, { compact = false } = {}) {
  const rupees = Number(paise ?? 0) / 100
  if (compact && Math.abs(rupees) >= 100_000) {
    return `₹${(rupees / 100_000).toLocaleString('en-IN', { maximumFractionDigits: 2 })}L`
  }
  return `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function monthLabel(month) {
  const [year, index] = String(month ?? '').split('-')
  const date = new Date(Number(year), Number(index) - 1, 1)
  if (Number.isNaN(date.getTime())) return month
  return date.toLocaleDateString('en-IN', { month: 'short' })
}

function relativeDay(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const days = Math.round((date.getTime() - Date.now()) / 86_400_000)
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days > 1) return `in ${days} days`
  if (days === -1) return 'yesterday'
  return `${Math.abs(days)} days ago`
}

const SHOP_STATUS_ORDER = ['ACTIVE', 'TRIAL', 'PENDING', 'SUSPENDED', 'EXPIRED', 'CANCELLED']

export function PlatformDashboardPage() {
  const [overview, setOverview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (quiet) setRefreshing(true)
    else setLoading(true)
    setError('')
    try {
      setOverview(await platformApi.getOverview())
    } catch (loadError) {
      setError(loadError?.message || 'The platform overview could not be loaded.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const series = useMemo(() => overview?.series ?? [], [overview])
  const chartMax = useMemo(
    () =>
      Math.max(
        1,
        ...series.map(
          (bucket) => (bucket.collectedPaise ?? 0) + (bucket.commissionPaise ?? 0),
        ),
      ),
    [series],
  )

  const shops = overview?.shops ?? null
  const revenue = overview?.revenue ?? null
  const orders = overview?.orders ?? null
  const attention = overview?.attention ?? { overdueInvoices: [], endingSoon: [] }
  const statusTotal = Math.max(1, shops?.total ?? 0)

  return (
    <Container className="space-y-8">
      <header className="flex flex-col gap-6 border-b border-line/60 pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <Eyebrow>Platform · Overview</Eyebrow>
          <h1 className="mt-4 font-display text-4xl leading-[1.05] tracking-tight text-ink sm:text-[2.9rem]">
            The whole business, at a glance
          </h1>
          <p className="mt-4 text-[0.86rem] leading-relaxed text-muted">
            Recurring revenue, collections and commission resolve from the same ledger the billing
            console uses. Dues stay on this page until an invoice is paid or voided.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {overview?.generatedAt ? (
            <span className="text-[0.6rem] uppercase tracking-[0.16em] text-muted">
              As of {formatPlatformDate(overview.generatedAt)}
            </span>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            icon={RefreshCw}
            loading={refreshing}
            onClick={() => load({ quiet: true })}
          >
            Refresh
          </Button>
        </div>
      </header>

      {error ? (
        <Notice tone="warning" title="That did not load">
          {error}
        </Notice>
      ) : null}

      {loading && !overview ? (
        <div className="flex items-center gap-3 rounded-md border border-line/60 bg-paper px-5 py-10 text-[0.72rem] uppercase tracking-[0.18em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Counting shops, invoices and commission
        </div>
      ) : null}

      {overview ? (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Stat
              label="Monthly recurring"
              value={formatINR(revenue.mrrPaise)}
              hint={`${revenue.payingShops} paying ${revenue.payingShops === 1 ? 'bakery' : 'bakeries'} · plan prices today`}
              tone="brand"
            />
            <Stat
              label="Annual run rate"
              value={formatINR(revenue.arrPaise)}
              hint="MRR × 12, not a booked figure"
            />
            <Stat
              label="Active bakeries"
              value={shops.active}
              hint={`${shops.total} total · ${shops.newThisMonth} added this month`}
              tone="success"
            />
            <Stat
              label="Platform orders"
              value={orders.total}
              hint={`${orders.last30Days} in the last 30 days`}
            />
            <Stat
              label="Outstanding dues"
              value={formatINR(revenue.outstandingDuesPaise)}
              hint={
                revenue.overdueInvoiceCount
                  ? `${formatINR(revenue.overdueDuesPaise)} across ${revenue.overdueInvoiceCount} overdue ${revenue.overdueInvoiceCount === 1 ? 'invoice' : 'invoices'}`
                  : 'Nothing overdue'
              }
              tone={revenue.overdueInvoiceCount ? 'danger' : 'ink'}
            />
          </dl>

          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label="Subscriptions collected"
              value={formatINR(revenue.subscriptionCollectedPaise)}
              hint={`${formatINR(revenue.subscriptionCollectedThisMonthPaise)} verified this month`}
              tone="success"
            />
            <Stat
              label="Commission earned"
              value={formatINR(revenue.commissionNetPaise)}
              hint={`Net of ${formatINR(Math.abs(revenue.commissionReversedPaise))} reversals`}
            />
            <Stat
              label="Commission pending"
              value={formatINR(revenue.commissionPendingPaise)}
              hint="Waiting to be settled with bakeries"
              tone={revenue.commissionPendingPaise > 0 ? 'warning' : 'ink'}
            />
            <Stat
              label="Order value"
              value={formatINR(orders.gmvPaise, { compact: true })}
              hint="Lifetime, excluding cancelled and refunded orders"
            />
          </dl>

          <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl text-ink">Revenue, last six months</h2>
                  <p className="mt-1 text-[0.68rem] text-muted">
                    Subscription payments collected at verification, plus commission earned net of
                    reversals.
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[0.58rem] uppercase tracking-[0.14em] text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-brand" aria-hidden="true" />
                    Subscriptions
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-champagne" aria-hidden="true" />
                    Commission
                  </span>
                </div>
              </div>

              <div className="mt-6 flex h-52 items-stretch gap-2 sm:gap-4">
                {series.map((bucket) => {
                  const collected = bucket.collectedPaise ?? 0
                  const commission = bucket.commissionPaise ?? 0
                  const collectedHeight = (collected / chartMax) * 100
                  const commissionHeight = (commission / chartMax) * 100
                  return (
                    <div
                      key={bucket.month}
                      className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                    >
                      <div className="flex min-h-0 w-full flex-1 items-end justify-center gap-1">
                        <div
                          className="w-full max-w-7 rounded-t-sm bg-brand/80 transition-[height] duration-300"
                          style={{ height: `${collectedHeight}%`, minHeight: collected ? '3px' : 0 }}
                          title={`${bucket.month}: ${formatINR(collected)} subscriptions`}
                        />
                        <div
                          className="w-full max-w-7 rounded-t-sm bg-champagne transition-[height] duration-300"
                          style={{
                            height: `${commissionHeight}%`,
                            minHeight: commission ? '3px' : 0,
                          }}
                          title={`${bucket.month}: ${formatINR(commission)} commission`}
                        />
                      </div>
                      <span className="text-[0.56rem] uppercase tracking-[0.12em] text-muted">
                        {monthLabel(bucket.month)}
                      </span>
                      <span className="text-[0.6rem] tabular-nums text-muted/85">
                        {formatINR(collected, { compact: true })}
                      </span>
                    </div>
                  )
                })}
                {series.length === 0 ? (
                  <p className="text-[0.72rem] text-muted">
                    No revenue has been recorded in this window yet.
                  </p>
                ) : null}
              </div>
            </section>

            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl text-ink">Shop mix</h2>
                  <p className="mt-1 text-[0.68rem] text-muted">
                    {shops.total} {shops.total === 1 ? 'bakery' : 'bakeries'} on the platform
                  </p>
                </div>
                <Link
                  to="/platform/shops"
                  className="flex items-center gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-brand hover:text-ink"
                >
                  Manage
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                </Link>
              </div>

              <dl className="mt-5 space-y-3">
                {SHOP_STATUS_ORDER.map((status) => {
                  const count = shops.byStatus?.[status] ?? 0
                  return (
                    <div key={status} className="flex items-center gap-3">
                      <dt className="w-24 shrink-0">
                        <ShopStatusBadge status={status} />
                      </dt>
                      <dd className="flex flex-1 items-center gap-3">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sand/70">
                          <span
                            className={cn(
                              'block h-full rounded-full',
                              status === 'ACTIVE'
                                ? 'bg-success/70'
                                : status === 'TRIAL'
                                  ? 'bg-brand/60'
                                  : status === 'SUSPENDED'
                                    ? 'bg-danger/60'
                                    : 'bg-muted/40',
                            )}
                            style={{ width: `${(count / statusTotal) * 100}%` }}
                          />
                        </span>
                        <span className="w-6 text-right text-[0.74rem] tabular-nums text-ink">
                          {count}
                        </span>
                      </dd>
                    </div>
                  )
                })}
              </dl>

              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line/60 pt-4 text-[0.68rem]">
                <div>
                  <p className="text-[0.56rem] uppercase tracking-[0.14em] text-muted">Trial pipeline</p>
                  <p className="mt-1 text-ink">
                    {formatINR(revenue.trialMrrPaise)}
                    <span className="ml-1 text-muted">
                      · {revenue.trialShops} {revenue.trialShops === 1 ? 'shop' : 'shops'}
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[0.56rem] uppercase tracking-[0.14em] text-muted">Domains</p>
                  <p className="mt-1 text-ink">
                    {shops.customDomains}
                    <span className="ml-1 text-muted">
                      · {shops.pendingDomains} pending DNS
                    </span>
                  </p>
                </div>
              </div>
            </section>
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-[1fr_1fr]">
            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl text-ink">Needs attention</h2>
                  <p className="mt-1 text-[0.68rem] text-muted">
                    Overdue subscriptions and renewals inside the next seven days.
                  </p>
                </div>
                <Link
                  to="/platform/billing"
                  className="flex items-center gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-brand hover:text-ink"
                >
                  Billing
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                </Link>
              </div>

              {attention.overdueInvoices.length === 0 && attention.endingSoon.length === 0 ? (
                <div className="mt-5">
                  <EmptyState
                    icon={Wallet}
                    title="Nothing overdue"
                    description="Every issued invoice is paid and no subscription renews this week."
                  />
                </div>
              ) : (
                <div className="mt-4 space-y-5">
                  {attention.overdueInvoices.length ? (
                    <div>
                      <p className="text-[0.56rem] font-medium uppercase tracking-[0.18em] text-danger">
                        Overdue invoices
                      </p>
                      <ul className="mt-2 divide-y divide-line/40 rounded-sm border border-line/60">
                        {attention.overdueInvoices.slice(0, 4).map((invoice) => (
                          <li
                            key={invoice.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="text-[0.76rem] text-ink">{invoice.shop?.name}</p>
                              <p className="mt-0.5 text-[0.62rem] text-muted">
                                {invoice.number} · due {formatPlatformDate(invoice.dueDate)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[0.76rem] tabular-nums text-danger">
                                {formatINR(invoice.outstandingPaise)}
                              </span>
                              <Badge tone="danger">Overdue</Badge>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {attention.endingSoon.length ? (
                    <div>
                      <p className="text-[0.56rem] font-medium uppercase tracking-[0.18em] text-brand">
                        Renewals this week
                      </p>
                      <ul className="mt-2 divide-y divide-line/40 rounded-sm border border-line/60">
                        {attention.endingSoon.slice(0, 4).map((subscription) => (
                          <li
                            key={subscription.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="text-[0.76rem] text-ink">{subscription.shop?.name}</p>
                              <p className="mt-0.5 text-[0.62rem] text-muted">
                                {subscription.planName ?? 'Subscription'} ·{' '}
                                {subscription.status === 'TRIALING' ? 'trial ends' : 'renews'}{' '}
                                {relativeDay(subscription.currentPeriodEnd)}
                              </p>
                            </div>
                            <span className="text-[0.7rem] text-muted">
                              {formatPlatformDate(subscription.currentPeriodEnd)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              )}
            </section>

            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl text-ink">Latest activity</h2>
                  <p className="mt-1 text-[0.68rem] text-muted">
                    Plan changes, onboarding, domains and billing, newest first.
                  </p>
                </div>
                <Link
                  to="/platform/activity"
                  className="flex items-center gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-brand hover:text-ink"
                >
                  All
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                </Link>
              </div>

              {overview.recentActivity.length ? (
                <ul className="mt-4 divide-y divide-line/40">
                  {overview.recentActivity.map((entry) => (
                    <li key={entry.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-sand/60 text-muted">
                        {entry.action.startsWith('billing.') ? (
                          <Receipt className="size-3.5" aria-hidden="true" />
                        ) : entry.action.startsWith('shop.plan') ? (
                          <Layers className="size-3.5" aria-hidden="true" />
                        ) : entry.action.includes('domain') ? (
                          <Globe2 className="size-3.5" aria-hidden="true" />
                        ) : entry.action.startsWith('order') ? (
                          <ShoppingBag className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Store className="size-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[0.76rem] text-ink">{actionLabel(entry.action)}</p>
                        <p className="mt-0.5 truncate text-[0.62rem] text-muted">
                          {entry.shop?.name ? `${entry.shop.name} · ` : ''}
                          {entry.actor?.name ?? 'Platform'} · {formatPlatformDate(entry.createdAt)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-5">
                  <EmptyState
                    icon={BellRing}
                    title="No activity yet"
                    description="Onboarding a bakery or changing a plan will appear here."
                  />
                </div>
              )}
            </section>
          </div>

          <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl text-ink">Recurring revenue by plan</h2>
                <p className="mt-1 text-[0.68rem] text-muted">
                  One row per plan, counting the newest live subscription of each bakery.
                </p>
              </div>
              <Link
                to="/platform/plans"
                className="flex items-center gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-brand hover:text-ink"
              >
                Plans
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Link>
            </div>

            {overview.plans.length ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[34rem] text-left text-[0.78rem]">
                  <thead>
                    <tr className="border-b border-line/60">
                      <th className="px-3 py-2 text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">
                        Plan
                      </th>
                      <th className="px-3 py-2 text-right text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">
                        Bakeries
                      </th>
                      <th className="px-3 py-2 text-right text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">
                        Paying MRR
                      </th>
                      <th className="px-3 py-2 text-right text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">
                        Trial pipeline
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.plans.map((plan) => (
                      <tr key={plan.code} className="border-b border-line/40 last:border-0">
                        <td className="px-3 py-2.5">
                          <p className="text-ink">{plan.name}</p>
                          <p className="mt-0.5 text-[0.6rem] uppercase tracking-[0.12em] text-muted">
                            {plan.code}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-ink">{plan.shops}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-ink">
                          {formatINR(plan.mrrPaise)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-muted">
                          {plan.trialMrrPaise ? formatINR(plan.trialMrrPaise) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-4 text-[0.72rem] text-muted">No live subscriptions to summarise yet.</p>
            )}
          </section>

          <p className="flex items-start gap-2 text-[0.62rem] leading-relaxed text-muted">
            <CalendarClock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Billing, commission and settlements stay in one ledger — the same figures appear in{' '}
              <Link to="/platform/billing" className="text-brand hover:text-ink">
                Billing
              </Link>
              . Backups and monitoring arrive in the rest of Phase 04.
            </span>
          </p>
        </>
      ) : null}
    </Container>
  )
}
