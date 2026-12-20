import { useCallback, useEffect, useState } from 'react'
import {
  ArrowRight,
  CakeSlice,
  Check,
  Gift,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Textarea } from '../design-system/components/forms/Textarea'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { formatShortDate } from '../design-system/utilities/dates'
import { formatINR } from '../design-system/utilities/money'
import { orderStatusMeta } from '../storefront/lib/status'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const EMPTY_FILTERS = { q: '', sort: 'recent', marketing: '', birthday: '', push: '' }
const CONSENT_TYPES = [
  { type: 'MARKETING', label: 'Marketing', short: 'M' },
  { type: 'BIRTHDAY', label: 'Birthday', short: 'B' },
  { type: 'PUSH', label: 'Push', short: 'P' },
]
const DELETION_STATUS = {
  PENDING: { label: 'Pending', tone: 'warning' },
  PROCESSED: { label: 'Processed', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'neutral' },
}

const ORDER_STATUS_EXTRA = {
  AWAITING_BALANCE: { label: 'Awaiting balance', tone: 'warning' },
  ON_HOLD: { label: 'On hold', tone: 'neutral' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return formatShortDate(date)
}

function birthdayLabel(value) {
  if (!value) return '—'
  const [year, month, day] = String(value).split('-')
  if (!year || !month || !day) return value
  return `${day}/${month}`
}

function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

function Stat({ label, value, hint, tone = 'neutral' }) {
  return (
    <div className="rounded-md border border-line/75 bg-paper px-4 py-4">
      <p className="text-[0.6rem] font-medium uppercase tracking-[0.16em] text-muted">{label}</p>
      <p
        className={cn(
          'mt-2 font-display text-2xl leading-none',
          tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-danger' : 'text-ink',
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-[0.64rem] text-muted">{hint}</p> : null}
    </div>
  )
}

function ConsentBadges({ consent }) {
  return (
    <span className="inline-flex items-center gap-1">
      {CONSENT_TYPES.map((entry) => (
        <span
          key={entry.type}
          title={`${entry.label} consent`}
          className={cn(
            'inline-flex size-5 items-center justify-center rounded-full border text-[0.52rem] font-medium',
            consent[entry.type.toLowerCase()]
              ? 'border-success/25 bg-success/10 text-success'
              : 'border-line bg-sand/40 text-muted/60',
          )}
        >
          {entry.short}
        </span>
      ))}
    </span>
  )
}

export function AdminCustomersPage() {
  const { can } = useAdminAuth()
  const canManage = can('customers.manage')

  const [tab, setTab] = useState('customers')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [customers, setCustomers] = useState([])
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [optedIn, setOptedIn] = useState(0)
  const [pendingDeletions, setPendingDeletions] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [deletionRefresh, setDeletionRefresh] = useState(0)

  const loadCustomers = useCallback(
    async (nextPage = page, nextFilters = filters) => {
      setLoading(true)
      setError('')
      try {
        const [list, marketing, pending] = await Promise.all([
          adminApi.listCustomers({
            ...nextFilters,
            q: nextFilters.q.trim() || undefined,
            page: nextPage,
            limit: 25,
          }),
          adminApi.listCustomers({ marketing: true, page: 1, limit: 1 }),
          adminApi.listDeletionRequests({ page: 1, limit: 1 }),
        ])
        setCustomers(list.customers)
        setMeta(list.meta)
        setOptedIn(marketing.meta.total)
        setPendingDeletions(pending.meta.total)
      } catch (loadError) {
        setError(loadError?.message || 'Customers could not be loaded.')
      } finally {
        setLoading(false)
      }
    },
    [page, filters],
  )

  useEffect(() => {
    loadCustomers(1, EMPTY_FILTERS)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function applyFilters(next = filters, nextPage = 1) {
    setFilters(next)
    setPage(nextPage)
    loadCustomers(nextPage, next)
  }

  function submitSearch(event) {
    event.preventDefault()
    applyFilters({ ...filters, q: search }, 1)
  }

  function resetFilters() {
    setSearch('')
    applyFilters(EMPTY_FILTERS, 1)
  }

  function handleDeleted() {
    setDeletionRefresh((current) => current + 1)
    loadCustomers(page, filters)
  }

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Customers
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            The people behind the cakes: lifetime value, loyalty, consent and the requests they have
            made. Consent history and deletion requests live here too.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            loading={loading}
            onClick={() => loadCustomers(page, filters)}
          >
            Refresh
          </Button>
          <Button
            variant={tab === 'deletions' ? 'primary' : 'outline'}
            size="sm"
            icon={Trash2}
            aria-label={`Deletion requests${pendingDeletions ? `, ${pendingDeletions} pending` : ''}`}
            onClick={() => setTab('deletions')}
          >
            Deletion requests
            {pendingDeletions > 0 ? (
              <span className="ml-1 rounded-full bg-danger/15 px-1.5 py-0.5 text-[0.58rem] text-danger">
                {pendingDeletions}
              </span>
            ) : null}
          </Button>
        </div>
      </div>

      <div className="mt-7 flex gap-1 border-b border-line/70">
        {[
          { id: 'customers', label: 'Customers' },
          { id: 'deletions', label: `Deletion requests${pendingDeletions ? ` (${pendingDeletions})` : ''}` },
        ].map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setTab(entry.id)}
            aria-current={tab === entry.id ? 'page' : undefined}
            className={cn(
              'relative -mb-px border-b-2 px-4 py-3 text-[0.66rem] font-medium uppercase tracking-[0.14em] transition-colors',
              tab === entry.id
                ? 'border-brand text-ink'
                : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-5">
          {feedback}
        </Notice>
      ) : null}

      {tab === 'customers' ? (
        <>
          <dl className="mt-6 grid gap-3 sm:grid-cols-3">
            <Stat
              label="Customers"
              value={meta.total}
              hint={filters.q ? 'Matching your search' : 'In this bakery'}
            />
            <Stat
              label="Marketing opted in"
              value={optedIn}
              hint="Current consent, not history"
              tone="success"
            />
            <Stat
              label="Deletion requests"
              value={pendingDeletions}
              hint="Waiting for review"
              tone={pendingDeletions > 0 ? 'danger' : 'neutral'}
            />
          </dl>

          <form
            onSubmit={submitSearch}
            className="mt-6 rounded-md border border-line/75 bg-paper p-4 sm:p-5"
          >
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_11rem_10rem_10rem_10rem_auto] xl:items-end">
              <Field label="Search" htmlFor="customer-search">
                <span className="relative block">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <Input
                    id="customer-search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Name, phone or email"
                    className="pl-10"
                  />
                </span>
              </Field>
              <Field label="Sort by" htmlFor="customer-sort">
                <Select
                  id="customer-sort"
                  value={filters.sort}
                  onChange={(event) =>
                    applyFilters({ ...filters, sort: event.target.value }, 1)
                  }
                >
                  <option value="recent">Newest first</option>
                  <option value="name">Name</option>
                  <option value="orders">Most orders</option>
                  <option value="lifetime">Lifetime value</option>
                  <option value="points">Loyalty points</option>
                </Select>
              </Field>
              {[
                { key: 'marketing', label: 'Marketing' },
                { key: 'birthday', label: 'Birthday' },
                { key: 'push', label: 'Push' },
              ].map((entry) => (
                <Field key={entry.key} label={entry.label} htmlFor={`customer-${entry.key}`}>
                  <Select
                    id={`customer-${entry.key}`}
                    value={filters[entry.key]}
                    onChange={(event) =>
                      applyFilters({ ...filters, [entry.key]: event.target.value }, 1)
                    }
                  >
                    <option value="">Any</option>
                    <option value="true">Opted in</option>
                    <option value="false">Opted out</option>
                  </Select>
                </Field>
              ))}
              <div className="flex gap-2">
                <Button type="submit" variant="outline" size="sm" loading={loading}>
                  Apply
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
                  Clear
                </Button>
              </div>
            </div>
          </form>

          {error ? (
            <Notice tone="warning" className="mt-5" title="Customers unavailable">
              {error}
            </Notice>
          ) : null}

          <div className="mt-5 overflow-hidden rounded-md border border-line/75 bg-paper">
            <div className="hidden md:block">
              <table className="w-full text-left">
                <thead className="border-b border-line/70 bg-sand/30">
                  <tr className="text-[0.56rem] font-medium uppercase tracking-[0.14em] text-muted">
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-3 py-3">Orders</th>
                    <th className="px-3 py-3">Lifetime value</th>
                    <th className="px-3 py-3">Loyalty</th>
                    <th className="px-3 py-3">Birthday</th>
                    <th className="px-3 py-3">Consent</th>
                    <th className="px-3 py-3">Last order</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {loading && customers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-[0.76rem] text-muted">
                        <Loader2 className="mx-auto mb-2 size-4 animate-spin text-brand" />
                        Loading customers…
                      </td>
                    </tr>
                  ) : null}
                  {!loading && customers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-[0.76rem] text-muted">
                        No customers match these filters yet.
                      </td>
                    </tr>
                  ) : null}
                  {customers.map((customer) => (
                    <tr key={customer.id} className="align-middle transition-colors hover:bg-sand/20">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[0.65rem] font-medium text-brand">
                            {initials(customer.name)}
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setSelectedId(customer.id)}
                              className="block truncate text-left text-[0.78rem] font-medium text-ink hover:text-brand"
                            >
                              {customer.name}
                            </button>
                            <p className="truncate text-[0.64rem] text-muted">
                              {customer.phone}
                              {customer.email ? ` · ${customer.email}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[0.76rem] tabular-nums text-ink">
                        {customer.stats.totalOrders}
                      </td>
                      <td className="px-3 py-3 text-[0.76rem] tabular-nums text-ink">
                        {formatINR(customer.stats.lifetimeValuePaise)}
                      </td>
                      <td className="px-3 py-3 text-[0.76rem] tabular-nums text-ink">
                        {customer.loyalty.balance}
                      </td>
                      <td className="px-3 py-3 text-[0.76rem] text-muted">
                        {birthdayLabel(customer.birthday)}
                      </td>
                      <td className="px-3 py-3">
                        <ConsentBadges consent={customer.consent} />
                      </td>
                      <td className="px-3 py-3 text-[0.7rem] text-muted">
                        {formatDate(customer.stats.lastOrderAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {customer.pendingDeletion ? (
                            <Badge tone="danger">Deletion</Badge>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setSelectedId(customer.id)}
                            className="inline-flex items-center gap-1 text-[0.62rem] uppercase tracking-[0.12em] text-muted transition-colors hover:text-brand"
                          >
                            View <ArrowRight className="size-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-line/50 md:hidden">
              {customers.map((customer) => (
                <li key={customer.id} className="p-4">
                  <button
                    type="button"
                    onClick={() => setSelectedId(customer.id)}
                    className="w-full text-left"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[0.82rem] font-medium text-ink">{customer.name}</p>
                        <p className="truncate text-[0.66rem] text-muted">
                          {customer.phone}
                          {customer.email ? ` · ${customer.email}` : ''}
                        </p>
                      </div>
                      <ConsentBadges consent={customer.consent} />
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-[0.7rem]">
                      <div>
                        <dt className="text-[0.58rem] uppercase tracking-[0.1em] text-muted">Orders</dt>
                        <dd className="mt-0.5 text-ink">{customer.stats.totalOrders}</dd>
                      </div>
                      <div>
                        <dt className="text-[0.58rem] uppercase tracking-[0.1em] text-muted">Value</dt>
                        <dd className="mt-0.5 text-ink">
                          {formatINR(customer.stats.lifetimeValuePaise)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[0.58rem] uppercase tracking-[0.1em] text-muted">Points</dt>
                        <dd className="mt-0.5 text-ink">{customer.loyalty.balance}</dd>
                      </div>
                    </dl>
                  </button>
                </li>
              ))}
              {loading && customers.length === 0 ? (
                <li className="px-4 py-8 text-center text-[0.76rem] text-muted">Loading customers…</li>
              ) : null}
              {!loading && customers.length === 0 ? (
                <li className="px-4 py-8 text-center text-[0.76rem] text-muted">
                  No customers match these filters yet.
                </li>
              ) : null}
            </ul>
          </div>

          {meta.pages > 1 ? (
            <div className="mt-4 flex items-center justify-between gap-3 text-[0.7rem] text-muted">
              <span>
                Page {meta.page} of {meta.pages} · {meta.total} customers
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => {
                    const next = page - 1
                    setPage(next)
                    loadCustomers(next, filters)
                  }}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= meta.pages}
                  onClick={() => {
                    const next = page + 1
                    setPage(next)
                    loadCustomers(next, filters)
                  }}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <DeletionPanel
          key={deletionRefresh}
          canManage={canManage}
          onResolved={(message) => {
            setFeedback(message)
            handleDeleted()
          }}
        />
      )}

      <CustomerDetailDialog
        key={selectedId ?? 'empty'}
        customerId={selectedId}
        open={Boolean(selectedId)}
        canManage={canManage}
        onClose={() => setSelectedId(null)}
        onChanged={() => loadCustomers(page, filters)}
      />
    </Container>
  )
}

function CustomerDetailDialog({ customerId, open, canManage, onClose, onChanged }) {
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [notes, setNotes] = useState('')
  const [notesBusy, setNotesBusy] = useState(false)
  const [adjust, setAdjust] = useState({ points: '', reason: '' })
  const [adjustBusy, setAdjustBusy] = useState(false)

  const load = useCallback(async () => {
    if (!customerId) return
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.getCustomer(customerId)
      setDetail(result)
      setNotes(result?.customer?.internalNotes ?? '')
    } catch (loadError) {
      setError(loadError?.message || 'This customer could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [customerId])

  useEffect(() => {
    if (!open) return
    load()
  }, [open, load])

  async function saveNotes(event) {
    event.preventDefault()
    setNotesBusy(true)
    setError('')
    try {
      await adminApi.updateCustomerNotes(customerId, notes)
      setNotice('Internal notes saved.')
      onChanged()
    } catch (saveError) {
      setError(saveError?.message || 'The notes could not be saved.')
    } finally {
      setNotesBusy(false)
    }
  }

  async function adjustPoints(event) {
    event.preventDefault()
    const points = Number(adjust.points)
    if (!Number.isInteger(points) || points === 0) {
      setError('Enter a positive or negative whole number of points.')
      return
    }
    if (adjust.reason.trim().length < 3) {
      setError('Add a short reason for the adjustment.')
      return
    }
    setAdjustBusy(true)
    setError('')
    try {
      await adminApi.adjustCustomerLoyalty(customerId, points, adjust.reason.trim())
      setAdjust({ points: '', reason: '' })
      setNotice(
        points > 0
          ? `${points} goodwill points added to the ledger.`
          : `${Math.abs(points)} points removed from the ledger.`,
      )
      await load()
      onChanged()
    } catch (adjustError) {
      setError(adjustError?.message || 'The points could not be adjusted.')
    } finally {
      setAdjustBusy(false)
    }
  }

  async function toggleConsent(entry, granted) {
    setError('')
    try {
      await adminApi.setCustomerConsent(customerId, entry.type, granted)
      setNotice(`${entry.label} consent ${granted ? 'recorded' : 'revoked'}.`)
      await load()
      onChanged()
    } catch (consentError) {
      setError(consentError?.message || 'The consent could not be recorded.')
    }
  }

  const customer = detail?.customer
  const stats = detail?.stats
  const consentState = detail?.consents?.current ?? []
  const pendingDeletion = detail?.deletionRequests?.find((request) => request.status === 'PENDING')
  const phoneDigits = customer?.phone?.replace(/\D/g, '')

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={customer?.name ?? 'Customer'}
      description={
        customer
          ? [customer.phone, customer.email].filter(Boolean).join(' · ')
          : 'Loading the customer record…'
      }
      size="xl"
    >
      <div className="px-6 py-5">
        {loading && !detail ? (
          <p className="flex items-center gap-2 py-10 text-[0.8rem] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" /> Loading customer…
          </p>
        ) : null}

        {error ? (
          <Notice tone="warning" className="mb-4">
            {error}
          </Notice>
        ) : null}
        {notice ? (
          <Notice tone="success" className="mb-4">
            {notice}
          </Notice>
        ) : null}

        {detail ? (
          <div className="space-y-7">
            <div className="flex flex-wrap items-center gap-2">
              {customer.birthday ? (
                <Badge tone="champagne">
                  <CakeSlice className="size-3" /> {formatDate(customer.birthday)}
                </Badge>
              ) : null}
              <Badge tone="outline">Since {formatDate(customer.createdAt)}</Badge>
              {pendingDeletion ? <Badge tone="danger">Deletion pending</Badge> : null}
              {customer.referralCode ? (
                <Badge tone="neutral">Code {customer.referralCode}</Badge>
              ) : null}
              {phoneDigits ? (
                <a
                  href={`https://wa.me/91${phoneDigits}?text=${encodeURIComponent(
                    `Hello ${customer.name.split(' ')[0]}, this is The Cake Atelier.`,
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-[0.6rem] font-medium uppercase tracking-[0.12em] text-success transition-colors hover:bg-success/15"
                >
                  <MessageCircle className="size-3" /> WhatsApp
                </a>
              ) : null}
            </div>

            <section>
              <SectionTitle icon={Users} title="At a glance" />
              <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat
                  label="Orders"
                  value={stats.totalOrders}
                  hint={`${stats.completedOrders} completed`}
                />
                <Stat
                  label="Lifetime value"
                  value={formatINR(stats.lifetimeValuePaise)}
                  hint={
                    stats.averageOrderValuePaise
                      ? `${formatINR(stats.averageOrderValuePaise)} average`
                      : 'Completed orders only'
                  }
                />
                <Stat
                  label="Loyalty"
                  value={detail.loyalty.balance}
                  hint={`${detail.loyalty.lifetimeEarned} earned · ${detail.loyalty.lifetimeRedeemed} redeemed`}
                />
                <Stat
                  label="Last order"
                  value={stats.lastOrderAt ? formatDate(stats.lastOrderAt) : '—'}
                  hint={stats.lastOrderAt ? 'Most recent placement' : 'No orders yet'}
                />
              </dl>
              {pendingDeletion ? (
                <Notice tone="danger" className="mt-3">
                  Deletion requested {formatDate(pendingDeletion.requestedAt)}.
                  {pendingDeletion.reason ? ` Reason: ${pendingDeletion.reason}` : ''} Process or
                  reject it from the Deletion requests tab.
                </Notice>
              ) : null}
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <section>
                <SectionTitle icon={ShieldCheck} title="Consent" />
                <ul className="mt-3 divide-y divide-line/50 rounded-md border border-line/70">
                  {CONSENT_TYPES.map((entry) => {
                    const current = consentState.find((item) => item.type === entry.type)
                    return (
                      <li
                        key={entry.type}
                        className="flex items-start justify-between gap-4 px-4 py-3"
                      >
                        <div>
                          <p className="text-[0.76rem] text-ink">{entry.label}</p>
                          <p className="mt-0.5 text-[0.62rem] text-muted">
                            {current?.updatedAt
                              ? `Last change ${formatDate(current.updatedAt)} · ${current.source ?? 'account'}`
                              : 'No record'}
                          </p>
                        </div>
                        <Toggle
                          checked={Boolean(current?.granted)}
                          onChange={(value) => toggleConsent(entry, value)}
                          label={`${entry.label} consent`}
                          disabled={!canManage}
                        />
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-2 text-[0.62rem] text-muted">
                  Terms, privacy and order updates are required and cannot be changed here.
                </p>
              </section>

              <section>
                <SectionTitle icon={Gift} title="Referrals" />
                <div className="mt-3 rounded-md border border-line/70 px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[0.72rem] text-muted">Code</span>
                    <span className="text-[0.8rem] font-medium tracking-[0.08em] text-ink">
                      {detail.referrals.code ?? '—'}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="text-[0.72rem] text-muted">Friends invited</span>
                    <span className="text-[0.8rem] text-ink">{detail.referrals.invited.length}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="text-[0.72rem] text-muted">Referred by</span>
                    <span className="text-[0.8rem] text-ink">
                      {detail.referrals.referredBy?.status?.toLowerCase() ?? 'Not referred'}
                    </span>
                  </div>
                  {detail.referrals.invited.length > 0 ? (
                    <ul className="mt-3 space-y-1.5 border-t border-line/50 pt-2">
                      {detail.referrals.invited.slice(0, 5).map((referral) => (
                        <li
                          key={referral.id}
                          className="flex items-center justify-between gap-3 text-[0.66rem]"
                        >
                          <span className="truncate text-muted">{referral.referee?.name}</span>
                          <Badge
                            tone={
                              referral.status === 'REWARDED'
                                ? 'success'
                                : referral.status === 'PENDING'
                                  ? 'warning'
                                  : 'outline'
                            }
                          >
                            {referral.status.toLowerCase()}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </section>
            </div>

            <section>
              <SectionTitle icon={Star} title="Loyalty ledger" />
              <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
                <div className="max-h-64 self-start overflow-y-auto rounded-md border border-line/70">
                  {detail.loyalty.ledger.length === 0 ? (
                    <p className="px-4 py-4 text-[0.72rem] text-muted">No points activity yet.</p>
                  ) : (
                    <ul className="divide-y divide-line/50">
                      {detail.loyalty.ledger.map((entry) => (
                        <li
                          key={entry.id}
                          className="flex items-start justify-between gap-3 px-4 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-[0.72rem] text-ink">{entry.reason}</p>
                            <p className="text-[0.6rem] text-muted">
                              {formatDate(entry.createdAt)} · balance {entry.balanceAfter}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'shrink-0 text-[0.72rem] tabular-nums',
                              entry.points > 0 ? 'text-success' : 'text-danger',
                            )}
                          >
                            {entry.points > 0 ? '+' : ''}
                            {entry.points}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {canManage ? (
                  <form onSubmit={adjustPoints} className="rounded-md border border-line/70 p-4">
                    <p className="text-[0.62rem] font-medium uppercase tracking-[0.13em] text-ink">
                      Adjust points
                    </p>
                    <div className="mt-2 space-y-2">
                      <Input
                        type="number"
                        value={adjust.points}
                        onChange={(event) =>
                          setAdjust((current) => ({ ...current, points: event.target.value }))
                        }
                        placeholder="+50 or -25"
                        aria-label="Points adjustment"
                        className="h-10 text-[0.8rem]"
                      />
                      <Input
                        value={adjust.reason}
                        onChange={(event) =>
                          setAdjust((current) => ({ ...current, reason: event.target.value }))
                        }
                        placeholder="Reason (required)"
                        aria-label="Adjustment reason"
                        maxLength={200}
                        className="h-10 text-[0.8rem]"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        loading={adjustBusy}
                        className="w-full"
                      >
                        Record adjustment
                      </Button>
                    </div>
                  </form>
                ) : null}
              </div>
            </section>

            <section>
              <SectionTitle icon={Wallet} title="Orders & payments" />
              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                <div className="rounded-md border border-line/70">
                  <p className="border-b border-line/60 px-4 py-2 text-[0.6rem] font-medium uppercase tracking-[0.13em] text-muted">
                    Recent orders
                  </p>
                  {detail.orders.length === 0 ? (
                    <p className="px-4 py-4 text-[0.72rem] text-muted">No orders yet.</p>
                  ) : (
                    <ul className="max-h-56 divide-y divide-line/50 overflow-y-auto">
                      {detail.orders.map((order) => {
                        const meta = orderStatusMeta[order.status] ??
                          ORDER_STATUS_EXTRA[order.status] ?? {
                            label: order.status?.replaceAll('_', ' ').toLowerCase() ?? 'Unknown',
                            tone: 'neutral',
                          }
                        return (
                          <li key={order.id} className="px-4 py-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[0.72rem] font-medium text-ink">{order.code}</span>
                              <Badge tone={meta.tone}>{meta.label}</Badge>
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-2 text-[0.62rem] text-muted">
                              <span>{formatDate(order.placedAt)}</span>
                              <span className="tabular-nums">
                                {formatINR(order.totalPaise)} · paid {formatINR(order.paidPaise)}
                              </span>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>

                <div className="rounded-md border border-line/70">
                  <p className="border-b border-line/60 px-4 py-2 text-[0.6rem] font-medium uppercase tracking-[0.13em] text-muted">
                    Payment history
                  </p>
                  {detail.payments.length === 0 ? (
                    <p className="px-4 py-4 text-[0.72rem] text-muted">No payments yet.</p>
                  ) : (
                    <ul className="max-h-56 divide-y divide-line/50 overflow-y-auto">
                      {detail.payments.map((payment) => (
                        <li key={payment.id} className="px-4 py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[0.7rem] text-ink">
                              {payment.order?.code} · {payment.kind.toLowerCase()}
                            </span>
                            <Badge
                              tone={
                                payment.status === 'APPROVED'
                                  ? 'success'
                                  : payment.status === 'REJECTED'
                                    ? 'danger'
                                    : 'warning'
                              }
                            >
                              {payment.status.toLowerCase()}
                            </Badge>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[0.62rem] text-muted">
                            <span>{formatDate(payment.createdAt)}</span>
                            <span className="tabular-nums">{formatINR(payment.amountPaise)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <section>
                <SectionTitle icon={CakeSlice} title="Custom cake requests" />
                {detail.customRequests.length === 0 ? (
                  <p className="mt-3 rounded-md border border-line/70 px-4 py-4 text-[0.72rem] text-muted">
                    No custom cake requests.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-line/50 rounded-md border border-line/70">
                    {detail.customRequests.slice(0, 6).map((request) => (
                      <li key={request.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <div className="min-w-0">
                          <p className="text-[0.72rem] text-ink">{request.code}</p>
                          <p className="truncate text-[0.62rem] text-muted">
                            {request.occasion || 'Custom cake'}
                            {request.eventDate ? ` · ${formatDate(request.eventDate)}` : ''}
                          </p>
                        </div>
                        <Badge tone="outline">{request.status.toLowerCase().replaceAll('_', ' ')}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <SectionTitle icon={ShieldCheck} title="Consent history" />
                <ul className="mt-3 max-h-48 divide-y divide-line/50 overflow-y-auto rounded-md border border-line/70">
                  {detail.consents.history.length === 0 ? (
                    <li className="px-4 py-4 text-[0.72rem] text-muted">No consent records.</li>
                  ) : (
                    detail.consents.history.slice(0, 12).map((entry) => (
                      <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2">
                        <div>
                          <p className="text-[0.7rem] text-ink">
                            {entry.type.toLowerCase()} · {entry.granted ? 'granted' : 'revoked'}
                          </p>
                          <p className="text-[0.6rem] text-muted">
                            {formatDate(entry.createdAt)} · {entry.source}
                          </p>
                        </div>
                        <Badge tone={entry.granted ? 'success' : 'outline'}>
                          {entry.policyVersion}
                        </Badge>
                      </li>
                    ))
                  )}
                </ul>
              </section>
            </div>

            <section>
              <SectionTitle icon={UserRound} title="Internal notes" />
              <form onSubmit={saveNotes} className="mt-3">
                <Textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={3}
                  maxLength={2000}
                  disabled={!canManage}
                  placeholder="Allergies, preferences, a reminder for the next order…"
                  aria-label="Internal customer notes"
                />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-[0.62rem] text-muted">
                    Visible to the studio team only. Never shown to the customer.
                  </p>
                  {canManage ? (
                    <Button type="submit" size="sm" variant="outline" loading={notesBusy}>
                      Save notes
                    </Button>
                  ) : null}
                </div>
              </form>
            </section>
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}

function SectionTitle({ icon: Icon, title }) {
  return (
    <p className="flex items-center gap-2 text-[0.64rem] font-medium uppercase tracking-[0.14em] text-ink">
      <Icon className="size-3.5 text-brand" strokeWidth={1.7} /> {title}
    </p>
  )
}

function DeletionPanel({ canManage, onResolved }) {
  const [status, setStatus] = useState('PENDING')
  const [page, setPage] = useState(1)
  const [requests, setRequests] = useState([])
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [resolveTarget, setResolveTarget] = useState(null)
  const [resolveNote, setResolveNote] = useState('')
  const [resolveBusy, setResolveBusy] = useState(false)

  const load = useCallback(async (nextPage = page, nextStatus = status) => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listDeletionRequests({
        status: nextStatus,
        page: nextPage,
        limit: 25,
      })
      setRequests(result.requests)
      setMeta(result.meta)
    } catch (loadError) {
      setError(loadError?.message || 'Deletion requests could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [page, status])

  useEffect(() => {
    load(1, 'PENDING')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function confirmResolve() {
    if (!resolveTarget) return
    setResolveBusy(true)
    setError('')
    try {
      await adminApi.resolveDeletionRequest(
        resolveTarget.id,
        resolveTarget.action,
        resolveNote.trim() || undefined,
      )
      const message =
        resolveTarget.action === 'PROCESSED'
          ? `${resolveTarget.customer.name} was anonymised and the account closed.`
          : `${resolveTarget.customer.name}'s request was rejected and the account restored.`
      setResolveTarget(null)
      setResolveNote('')
      onResolved(message)
    } catch (resolveError) {
      setError(resolveError?.message || 'The request could not be processed.')
    } finally {
      setResolveBusy(false)
    }
  }

  return (
    <div className="mt-6">
      <Notice tone="neutral" className="mb-5">
        Processing a request anonymises the profile, removes addresses, clears the loyalty balance
        and deactivates the login. Order and payment records are retained for tax and accounting.
        Rejecting a request restores the customer's access.
      </Notice>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field label="Status" htmlFor="deletion-status" className="w-48">
          <Select
            id="deletion-status"
            value={status}
            onChange={(event) => {
              const next = event.target.value
              setStatus(next)
              setPage(1)
              load(1, next)
            }}
          >
            <option value="PENDING">Pending</option>
            <option value="PROCESSED">Processed</option>
            <option value="REJECTED">Rejected</option>
            <option value="ALL">All</option>
          </Select>
        </Field>
        <Button
          variant="outline"
          size="sm"
          icon={RefreshCw}
          loading={loading}
          onClick={() => load(page, status)}
        >
          Refresh
        </Button>
      </div>

      {error ? (
        <Notice tone="warning" className="mt-4">
          {error}
        </Notice>
      ) : null}

      {loading && requests.length === 0 ? (
        <p className="mt-6 flex items-center gap-2 text-[0.76rem] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" /> Loading requests…
        </p>
      ) : null}

      {!loading && requests.length === 0 ? (
        <div className="mt-5 rounded-md border border-line/75 bg-paper/60">
          <EmptyState
            icon={Check}
            title="Nothing waiting."
            description={
              status === 'PENDING'
                ? 'No customer has asked for their data to be removed.'
                : 'No requests with this status.'
            }
          />
        </div>
      ) : null}

      <ul className="mt-5 space-y-3">
        {requests.map((request) => {
          const metaInfo = DELETION_STATUS[request.status] ?? {
            label: request.status,
            tone: 'neutral',
          }
          return (
            <li key={request.id} className="rounded-md border border-line/75 bg-paper p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[0.82rem] font-medium text-ink">{request.customer.name}</p>
                  <p className="mt-0.5 text-[0.68rem] text-muted">
                    {request.customer.phone}
                    {request.customer.email ? ` · ${request.customer.email}` : ''}
                  </p>
                  <p className="mt-1 text-[0.64rem] text-muted">
                    Requested {formatDate(request.requestedAt)}
                    {request.processedAt ? ` · handled ${formatDate(request.processedAt)}` : ''}
                  </p>
                </div>
                <Badge tone={metaInfo.tone}>{metaInfo.label}</Badge>
              </div>
              {request.reason ? (
                <p className="mt-2 rounded-sm bg-sand/40 px-3 py-2 text-[0.72rem] leading-relaxed text-muted">
                  “{request.reason}”
                </p>
              ) : null}
              {request.note ? (
                <p className="mt-1 text-[0.66rem] text-muted">Note: {request.note}</p>
              ) : null}
              {canManage && request.status === 'PENDING' ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setResolveTarget({ ...request, action: 'REJECTED' })
                      setResolveNote('')
                    }}
                  >
                    Reject & restore
                  </Button>
                  <Button
                    size="sm"
                    className="bg-danger"
                    onClick={() => {
                      setResolveTarget({ ...request, action: 'PROCESSED' })
                      setResolveNote('')
                    }}
                  >
                    <Trash2 className="size-3.5" /> Anonymise & close
                  </Button>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>

      {meta.pages > 1 ? (
        <div className="mt-4 flex items-center justify-between gap-3 text-[0.7rem] text-muted">
          <span>
            Page {meta.page} of {meta.pages} · {meta.total} requests
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => {
                const next = page - 1
                setPage(next)
                load(next, status)
              }}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= meta.pages}
              onClick={() => {
                const next = page + 1
                setPage(next)
                load(next, status)
              }}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title={
          resolveTarget?.action === 'PROCESSED'
            ? 'Anonymise this customer?'
            : 'Restore this customer?'
        }
        description={
          resolveTarget
            ? resolveTarget.action === 'PROCESSED'
              ? `${resolveTarget.customer.name}'s profile, addresses, consent flags and loyalty balance will be cleared, and their login deactivated. Orders and payments stay for accounting. This cannot be undone.`
              : `${resolveTarget.customer.name}'s account will be unlocked and the deletion request closed.`
            : ''
        }
        size="sm"
      >
        <div className="space-y-4 px-6 py-5">
          <Field label="Internal note" htmlFor="deletion-note" optional>
            <Textarea
              id="deletion-note"
              rows={3}
              maxLength={500}
              value={resolveNote}
              onChange={(event) => setResolveNote(event.target.value)}
              placeholder="Why this decision was made, for the audit trail."
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              loading={resolveBusy}
              onClick={confirmResolve}
              className={resolveTarget?.action === 'PROCESSED' ? 'bg-danger' : undefined}
            >
              {resolveTarget?.action === 'PROCESSED' ? 'Anonymise & close' : 'Reject & restore'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setResolveTarget(null)}>
              Cancel
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
