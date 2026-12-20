import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarDays,
  Check,
  Copy,
  Gift,
  Loader2,
  MessageCircle,
  PartyPopper,
  Plus,
  RefreshCw,
  Search,
  Send,
  Ticket,
  Undo2,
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
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { formatShortDate } from '../design-system/utilities/dates'
import { formatINR } from '../design-system/utilities/money'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const EMPTY_FILTERS = { q: '', consent: 'ALL', status: 'ALL' }
const PAGE_SIZE = 25
const ACTIVITY_SIZE = 20
const WINDOWS = [7, 15, 30]

const GREETING_STATUS = {
  PREPARED: { label: 'Prepared', tone: 'champagne' },
  SENT: { label: 'Sent', tone: 'info' },
  REDEEMED: { label: 'Redeemed', tone: 'success' },
  EXPIRED: { label: 'Expired', tone: 'outline' },
}

const CHANNELS = [
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'EMAIL', label: 'Email' },
  { value: 'PHONE', label: 'Phone call' },
  { value: 'IN_PERSON', label: 'In person' },
]

const MESSAGE_TOKENS = ['{name}', '{shop}', '{offer}', '{coupon}', '{validUntil}']

function toPaise(value) {
  return Math.round(Number(value || 0) * 100)
}

function formatDateOnly(iso) {
  if (!iso) return '—'
  const [year, month, day] = String(iso).split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return formatShortDate(date)
}

function addDaysISO(iso, days) {
  const [year, month, day] = String(iso ?? '').split('-').map(Number)
  if (!year || !month || !day) return ''
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

function daysLabel(daysUntil) {
  if (daysUntil === 0) return 'Today'
  if (daysUntil === 1) return 'Tomorrow'
  return `in ${daysUntil} days`
}

function whatsappLink(phone, message) {
  const digits = String(phone ?? '').replace(/\D/g, '')
  const international = digits.length === 10 ? `91${digits}` : digits
  const query = message ? `?text=${encodeURIComponent(message)}` : ''
  return `https://wa.me/${international}${query}`
}

function renderPreview(template, values) {
  return MESSAGE_TOKENS.reduce(
    (message, token) => message.split(token).join(values[token] ?? token),
    template || '',
  )
}

function greetingStatusMeta(status) {
  return GREETING_STATUS[status] ?? GREETING_STATUS.PREPARED
}

function Th({ children, className }) {
  return (
    <th
      scope="col"
      className={cn(
        'px-4 py-3 text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted',
        className,
      )}
    >
      {children}
    </th>
  )
}

function Stat({ label, value, hint, tone = 'ink' }) {
  return (
    <div className="rounded-md border border-line/70 bg-paper px-4 py-4">
      <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">{label}</dt>
      <dd
        className={cn(
          'mt-2 font-display text-2xl leading-none tabular-nums',
          tone === 'success'
            ? 'text-success'
            : tone === 'warning'
              ? 'text-warning'
              : tone === 'brand'
                ? 'text-brand'
                : 'text-ink',
        )}
      >
        {value}
      </dd>
      <dd className="mt-2 text-[0.64rem] text-muted">{hint}</dd>
    </div>
  )
}

function ConsentBadges({ consent }) {
  return (
    <div className="flex flex-wrap gap-1">
      <Badge tone={consent.birthday ? 'success' : 'warning'}>
        {consent.birthday ? 'Birthday consent' : 'No birthday consent'}
      </Badge>
      {consent.marketing ? <Badge tone="outline">Marketing</Badge> : null}
    </div>
  )
}

export function AdminBirthdaysPage() {
  const { can } = useAdminAuth()
  const canManage = can('birthdays.manage')
  const [windowDays, setWindowDays] = useState(7)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [birthdays, setBirthdays] = useState([])
  const [offers, setOffers] = useState([])
  const [summary, setSummary] = useState(null)
  const [defaults, setDefaults] = useState(null)
  const [today, setToday] = useState('')
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [savingId, setSavingId] = useState(null)
  const [preparing, setPreparing] = useState(null)
  const [creatingOffer, setCreatingOffer] = useState(false)

  const [activity, setActivity] = useState([])
  const [activitySummary, setActivitySummary] = useState(null)
  const [activityStatus, setActivityStatus] = useState('ALL')
  const [activityPage, setActivityPage] = useState(1)
  const [activityMeta, setActivityMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [activityLoading, setActivityLoading] = useState(true)

  const load = useCallback(async (nextWindow, nextFilters, nextPage) => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listBirthdays({
        window: nextWindow,
        q: nextFilters.q.trim() || undefined,
        consent: nextFilters.consent,
        status: nextFilters.status,
        page: nextPage,
        limit: PAGE_SIZE,
      })
      setBirthdays(result.birthdays)
      setOffers(result.offers)
      setSummary(result.summary)
      setDefaults(result.defaults)
      setToday(result.today ?? '')
      setMeta(result.meta)
    } catch (loadError) {
      setError(loadError?.message || 'Birthdays could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadActivity = useCallback(async (nextStatus, nextPage) => {
    setActivityLoading(true)
    try {
      const result = await adminApi.listBirthdayActivity({
        status: nextStatus,
        page: nextPage,
        limit: ACTIVITY_SIZE,
      })
      setActivity(result.greetings)
      setActivitySummary(result.summary)
      setActivityMeta(result.meta)
    } catch (loadError) {
      setError(loadError?.message || 'Birthday activity could not be loaded.')
    } finally {
      setActivityLoading(false)
    }
  }, [])

  useEffect(() => {
    load(7, EMPTY_FILTERS, 1)
    loadActivity('ALL', 1)
  }, [load, loadActivity])

  const activeOffers = useMemo(() => offers.filter((offer) => offer.isActive), [offers])

  async function refresh() {
    await Promise.all([load(windowDays, filters, page), loadActivity(activityStatus, activityPage)])
  }

  function applyFilters(next = filters, nextPage = 1) {
    setFilters(next)
    setPage(nextPage)
    load(windowDays, next, nextPage)
  }

  function chooseWindow(next) {
    setWindowDays(next)
    setPage(1)
    load(next, filters, 1)
  }

  function submitSearch(event) {
    event.preventDefault()
    applyFilters({ ...filters, q: search }, 1)
  }

  async function copyText(value, message) {
    try {
      await navigator.clipboard.writeText(value)
      setFeedback(message)
    } catch {
      setError('Copying is blocked in this browser. Select the text and copy it manually.')
    }
  }

  async function markGreeting(greeting, status) {
    setSavingId(greeting.id)
    setError('')
    try {
      await adminApi.updateBirthdayGreeting(greeting.id, {
        status,
        channel: greeting.channel,
      })
      setFeedback(
        status === 'SENT'
          ? `${greeting.customer.name}'s greeting is marked sent.`
          : `${greeting.customer.name}'s greeting is back to prepared.`,
      )
      await refresh()
    } catch (saveError) {
      setError(saveError?.message || 'The greeting could not be updated.')
    } finally {
      setSavingId(null)
    }
  }

  function handlePrepared(result) {
    setPreparing(null)
    setFeedback(
      result.issued.length === 0
        ? 'No new coupons were needed for this window.'
        : `${result.issued.length} birthday coupon${result.issued.length === 1 ? '' : 's'} prepared.`,
    )
    refresh()
  }

  function handleOfferSaved(coupon) {
    setCreatingOffer(false)
    setFeedback(`${coupon.code} is ready as a reusable birthday offer.`)
    refresh()
  }

  const missingConsent = summary?.consentMissing ?? 0

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Birthdays
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Upcoming birthdays, consent-aware greetings and one reusable birthday coupon per
            customer. Coupons are validated again at checkout, so a code only works for its own
            customer inside the birthday window.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            loading={loading || activityLoading}
            onClick={refresh}
          >
            Refresh
          </Button>
          {canManage ? (
            <>
              <Button variant="outline" size="sm" icon={Ticket} onClick={() => setCreatingOffer(true)}>
                New birthday offer
              </Button>
              <Button
                size="sm"
                icon={Gift}
                disabled={activeOffers.length === 0}
                onClick={() => setPreparing({ customer: null })}
              >
                Prepare campaign
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Birthday desk updated">
          {feedback}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-6" title="Birthdays unavailable">
          {error}
        </Notice>
      ) : null}

      {activeOffers.length === 0 && !loading ? (
        <Notice tone="info" className="mt-6" title="No reusable birthday offer yet">
          Create a birthday offer once, then every prepared greeting clones it with a unique code.
        </Notice>
      ) : null}

      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Next 7 days"
          value={summary?.next7 ?? 0}
          hint={`${summary?.today ?? 0} today · consenting customers`}
          tone="brand"
        />
        <Stat
          label="Next 15 days"
          value={summary?.next15 ?? 0}
          hint={`${missingConsent} without birthday consent`}
        />
        <Stat
          label="Next 30 days"
          value={summary?.next30 ?? 0}
          hint={`${summary?.prepared ?? 0} prepared · ${summary?.sent ?? 0} sent`}
        />
        <Stat
          label="Redeemed"
          value={summary?.redeemed ?? 0}
          hint={`${summary?.expired ?? 0} expired without use`}
          tone="success"
        />
      </dl>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {WINDOWS.map((option) => (
          <Button
            key={option}
            size="sm"
            variant={option === windowDays ? 'primary' : 'outline'}
            onClick={() => chooseWindow(option)}
          >
            Next {option} days
          </Button>
        ))}
      </div>

      <form
        onSubmit={submitSearch}
        className="mt-4 rounded-md border border-line/75 bg-paper p-4 sm:p-5"
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_12rem_auto] sm:items-end">
          <Field label="Search" htmlFor="birthday-search">
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                id="birthday-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, phone or email"
                className="pl-10"
              />
            </span>
          </Field>
          <Field label="Audience" htmlFor="birthday-consent">
            <Select
              id="birthday-consent"
              value={filters.consent}
              onChange={(event) => applyFilters({ ...filters, consent: event.target.value }, 1)}
            >
              <option value="ALL">Everyone with a birthday</option>
              <option value="READY">Consent ready</option>
              <option value="MISSING">Consent missing</option>
            </Select>
          </Field>
          <Field label="Offer state" htmlFor="birthday-status">
            <Select
              id="birthday-status"
              value={filters.status}
              onChange={(event) => applyFilters({ ...filters, status: event.target.value }, 1)}
            >
              <option value="ALL">All states</option>
              <option value="NONE">Not prepared</option>
              <option value="PREPARED">Prepared</option>
              <option value="SENT">Sent</option>
              <option value="REDEEMED">Redeemed</option>
              <option value="EXPIRED">Expired</option>
            </Select>
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="outline" size="sm" loading={loading}>
              Apply
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('')
                applyFilters(EMPTY_FILTERS, 1)
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      </form>

      {loading && birthdays.length === 0 ? (
        <div className="mt-8 flex min-h-48 items-center justify-center">
          <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Reading the birthday list
          </div>
        </div>
      ) : birthdays.length === 0 ? (
        <div className="mt-5 rounded-md border border-line/75 bg-paper">
          <EmptyState
            icon={CalendarDays}
            title={filters.q || filters.consent !== 'ALL' || filters.status !== 'ALL' ? 'No birthdays here' : 'No upcoming birthdays'}
            description={
              filters.q || filters.consent !== 'ALL' || filters.status !== 'ALL'
                ? 'Try another window, search or filter.'
                : 'Customers who add a birthday to their account appear here.'
            }
          />
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-md border border-line/75 bg-paper">
          <table className="w-full min-w-[46rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-line/70 bg-sand/25">
                <Th>Customer</Th>
                <Th>Birthday</Th>
                <Th>Consent</Th>
                <Th>Birthday offer</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {birthdays.map((row) => {
                const greeting = row.greeting
                const status = greeting ? greetingStatusMeta(greeting.status) : null
                return (
                  <tr key={row.customer.id} className="border-b border-line/45 last:border-0">
                    <td className="px-4 py-3.5">
                      <p className="text-[0.78rem] font-medium text-ink">{row.customer.name}</p>
                      <p className="mt-0.5 text-[0.66rem] text-muted">{row.customer.phone}</p>
                      {row.customer.email ? (
                        <p className="mt-0.5 text-[0.64rem] text-muted">{row.customer.email}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-[0.75rem] text-ink">{formatDateOnly(row.birthday.date)}</p>
                      <p
                        className={cn(
                          'mt-0.5 text-[0.64rem]',
                          row.birthday.isToday ? 'text-brand' : 'text-muted',
                        )}
                      >
                        {daysLabel(row.birthday.daysUntil)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <ConsentBadges consent={row.customer.consent} />
                    </td>
                    <td className="px-4 py-3.5">
                      {greeting ? (
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[0.74rem] font-medium tracking-[0.06em] text-ink">
                              {greeting.coupon?.code}
                            </span>
                            <Badge tone={status.tone}>{status.label}</Badge>
                          </div>
                          <p className="mt-0.5 text-[0.64rem] text-muted">
                            {greeting.coupon?.offer} · valid to {formatDateOnly(greeting.coupon?.endsAt)}
                          </p>
                          {greeting.redemption ? (
                            <p className="mt-0.5 text-[0.64rem] text-success">
                              {greeting.redemption.code} · {formatINR(greeting.redemption.totalPaise)} order
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <Badge tone="outline">Not prepared</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {greeting ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Copy}
                              aria-label={`Copy ${greeting.coupon?.code}`}
                              title="Copy code"
                              onClick={() =>
                                copyText(
                                  greeting.coupon?.code ?? '',
                                  `${greeting.coupon?.code} copied.`,
                                )
                              }
                            />
                            <a
                              href={whatsappLink(row.customer.phone, greeting.message)}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`WhatsApp ${row.customer.name}`}
                              title="Open WhatsApp with the greeting"
                              className="inline-flex size-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink"
                            >
                              <MessageCircle className="size-4" strokeWidth={1.7} />
                            </a>
                            {canManage && greeting.status === 'PREPARED' ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={Send}
                                aria-label={`Mark ${row.customer.name}'s greeting sent`}
                                title="Mark sent"
                                loading={savingId === greeting.id}
                                onClick={() => markGreeting({ ...greeting, customer: row.customer }, 'SENT')}
                              />
                            ) : null}
                            {canManage && greeting.status === 'SENT' ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={Undo2}
                                aria-label={`Move ${row.customer.name}'s greeting back to prepared`}
                                title="Undo sent"
                                loading={savingId === greeting.id}
                                onClick={() =>
                                  markGreeting({ ...greeting, customer: row.customer }, 'PREPARED')
                                }
                              />
                            ) : null}
                          </>
                        ) : canManage ? (
                          <Button
                            variant="outline"
                            size="sm"
                            icon={Gift}
                            disabled={!row.customer.consent.birthday}
                            title={
                              row.customer.consent.birthday
                                ? 'Prepare a coupon for this customer'
                                : 'This customer has not opted in to birthday messages'
                            }
                            onClick={() => setPreparing({ customer: row.customer })}
                          >
                            Prepare
                          </Button>
                        ) : (
                          <span className="text-[0.66rem] text-muted">View only</span>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {meta.pages > 1 ? (
        <div className="mt-4 flex items-center justify-between text-[0.68rem] text-muted">
          <span>
            Page {meta.page} of {meta.pages} · {meta.total} birthdays
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page <= 1 || loading}
              onClick={() => {
                const next = page - 1
                setPage(next)
                load(windowDays, filters, next)
              }}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page >= meta.pages || loading}
              onClick={() => {
                const next = page + 1
                setPage(next)
                load(windowDays, filters, next)
              }}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <section className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl text-ink">Birthday offers</h2>
            <p className="mt-2 max-w-2xl text-[0.8rem] leading-relaxed text-muted">
              A reusable offer is cloned into one unique code per customer. Edit the offer here or
              in Coupons; prepared codes keep their own rules.
            </p>
          </div>
          {canManage ? (
            <Button variant="outline" size="sm" icon={Plus} onClick={() => setCreatingOffer(true)}>
              New birthday offer
            </Button>
          ) : null}
        </div>

        {offers.length === 0 ? (
          <div className="mt-4 rounded-md border border-line/75 bg-paper">
            <EmptyState
              icon={Ticket}
              title="No birthday offers yet"
              description="Create a reusable offer such as 15% off, then prepare this month's greetings."
              action={
                canManage ? (
                  <Button icon={Plus} onClick={() => setCreatingOffer(true)}>
                    Create a birthday offer
                  </Button>
                ) : null
              }
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-md border border-line/75 bg-paper">
            <table className="w-full min-w-[44rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-line/70 bg-sand/25">
                  <Th>Offer</Th>
                  <Th>Terms</Th>
                  <Th>Issued</Th>
                  <Th>Redeemed</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => (
                  <tr key={offer.id} className="border-b border-line/45 last:border-0">
                    <td className="px-4 py-3.5">
                      <p className="text-[0.78rem] font-medium tracking-[0.06em] text-ink">
                        {offer.code}
                      </p>
                      <p className="mt-0.5 text-[0.68rem] text-ink/75">{offer.label}</p>
                    </td>
                    <td className="px-4 py-3.5 text-[0.72rem] text-ink">
                      {offer.offer}
                      <span className="mt-0.5 block text-[0.64rem] text-muted">
                        {offer.minOrderPaise > 0
                          ? `Minimum ${formatINR(offer.minOrderPaise)}`
                          : 'No minimum'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-[0.74rem] tabular-nums text-ink">
                      {offer.issuedCount}
                    </td>
                    <td className="px-4 py-3.5 text-[0.74rem] tabular-nums text-ink">
                      {offer.redeemedCount}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={offer.isActive ? 'success' : 'outline'}>
                        {offer.isActive ? 'Active' : 'Paused'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[0.68rem] text-muted">
          Looking for every code? They live in{' '}
          <Link to="/admin/coupons" className="underline decoration-line underline-offset-2 hover:text-ink">
            Coupons
          </Link>{' '}
          with the birthday badge.
        </p>
      </section>

      <section className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl text-ink">Campaign activity</h2>
            <p className="mt-2 max-w-2xl text-[0.8rem] leading-relaxed text-muted">
              Every prepared greeting, its channel and whether the code was used. Sending stays a
              deliberate step so consent and timing remain in your hands.
            </p>
          </div>
          <Field label="State" htmlFor="activity-status" className="w-44">
            <Select
              id="activity-status"
              value={activityStatus}
              onChange={(event) => {
                setActivityStatus(event.target.value)
                setActivityPage(1)
                loadActivity(event.target.value, 1)
              }}
            >
              <option value="ALL">All greetings</option>
              <option value="PREPARED">Prepared</option>
              <option value="SENT">Sent</option>
              <option value="REDEEMED">Redeemed</option>
              <option value="EXPIRED">Expired</option>
            </Select>
          </Field>
        </div>

        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Greetings issued"
            value={activitySummary?.total ?? 0}
            hint={`${activitySummary?.sent ?? 0} marked sent`}
          />
          <Stat
            label="Redeemed"
            value={activitySummary?.redeemed ?? 0}
            hint={`${activitySummary?.conversionRate ?? 0}% of issued codes`}
            tone="success"
          />
          <Stat
            label="Discount given"
            value={formatINR(activitySummary?.discountGivenPaise ?? 0)}
            hint="Excludes cancelled orders"
            tone="warning"
          />
          <Stat
            label="Revenue influenced"
            value={formatINR(activitySummary?.revenuePaise ?? 0)}
            hint={
              activitySummary?.averageOrderValuePaise
                ? `${formatINR(activitySummary.averageOrderValuePaise)} average order`
                : 'No birthday orders yet'
            }
          />
        </dl>

        {activityLoading && activity.length === 0 ? (
          <div className="mt-6 flex min-h-32 items-center justify-center">
            <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
              <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
              Reading campaign activity
            </div>
          </div>
        ) : activity.length === 0 ? (
          <div className="mt-4 rounded-md border border-line/75 bg-paper">
            <EmptyState
              icon={PartyPopper}
              title="No birthday greetings yet"
              description="Prepare a campaign to create the first coupons and messages."
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-md border border-line/75 bg-paper">
            <table className="w-full min-w-[50rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-line/70 bg-sand/25">
                  <Th>Customer</Th>
                  <Th>Code</Th>
                  <Th>Birthday</Th>
                  <Th>State</Th>
                  <Th>Redemption</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {activity.map((row) => {
                  const status = greetingStatusMeta(row.status)
                  return (
                    <tr key={row.id} className="border-b border-line/45 last:border-0">
                      <td className="px-4 py-3.5">
                        <p className="text-[0.78rem] font-medium text-ink">{row.customer.name}</p>
                        <p className="mt-0.5 text-[0.64rem] text-muted">{row.customer.phone}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-[0.74rem] tracking-[0.06em] text-ink">
                          {row.coupon?.code}
                        </p>
                        <p className="mt-0.5 text-[0.64rem] text-muted">{row.coupon?.offer}</p>
                      </td>
                      <td className="px-4 py-3.5 text-[0.72rem] text-ink">
                        {formatDateOnly(row.birthdayDate)}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone={status.tone}>{status.label}</Badge>
                        <p className="mt-1 text-[0.62rem] text-muted">
                          {row.channel?.toLowerCase()}
                          {row.sentAt ? ` · ${formatDateTime(row.sentAt)}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        {row.redemption ? (
                          <>
                            <p className="text-[0.72rem] text-ink">{row.redemption.code}</p>
                            <p className="mt-0.5 text-[0.64rem] text-muted">
                              {formatINR(row.redemption.totalPaise)} order · saved{' '}
                              {formatINR(row.redemption.discountPaise)}
                            </p>
                          </>
                        ) : (
                          <span className="text-[0.68rem] text-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={Copy}
                            aria-label={`Copy ${row.coupon?.code}`}
                            title="Copy message"
                            onClick={() =>
                              copyText(row.message, `Greeting message for ${row.customer.name} copied.`)
                            }
                          />
                          <a
                            href={whatsappLink(row.customer.phone, row.message)}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`WhatsApp ${row.customer.name}`}
                            title="Open WhatsApp with the greeting"
                            className="inline-flex size-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink"
                          >
                            <MessageCircle className="size-4" strokeWidth={1.7} />
                          </a>
                          {canManage && row.status === 'PREPARED' ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Check}
                              aria-label={`Mark ${row.customer.name}'s greeting sent`}
                              title="Mark sent"
                              loading={savingId === row.id}
                              onClick={() => markGreeting(row, 'SENT')}
                            />
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {activityMeta.pages > 1 ? (
          <div className="mt-4 flex items-center justify-between text-[0.68rem] text-muted">
            <span>
              Page {activityMeta.page} of {activityMeta.pages} · {activityMeta.total} greetings
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={activityMeta.page <= 1 || activityLoading}
                onClick={() => {
                  const next = activityPage - 1
                  setActivityPage(next)
                  loadActivity(activityStatus, next)
                }}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={activityMeta.page >= activityMeta.pages || activityLoading}
                onClick={() => {
                  const next = activityPage + 1
                  setActivityPage(next)
                  loadActivity(activityStatus, next)
                }}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      {preparing ? (
        <PrepareDialog
          key={preparing.customer?.id ?? 'campaign'}
          customer={preparing.customer}
          offers={offers}
          defaults={defaults}
          summary={summary}
          today={today}
          windowDays={windowDays}
          onClose={() => setPreparing(null)}
          onPrepared={handlePrepared}
        />
      ) : null}

      {creatingOffer ? (
        <OfferDialog onClose={() => setCreatingOffer(false)} onSaved={handleOfferSaved} />
      ) : null}
    </Container>
  )
}

function PrepareDialog({ customer, offers, defaults, summary, today, windowDays, onClose, onPrepared }) {
  const activeOffers = offers.filter((offer) => offer.isActive)
  const [form, setForm] = useState({
    offerId: activeOffers[0]?.id ?? '',
    windowDays: String(windowDays ?? defaults?.windowDays ?? 7),
    validBeforeDays: String(defaults?.validBeforeDays ?? 7),
    validAfterDays: String(defaults?.validAfterDays ?? 7),
    channel: defaults?.channel ?? 'WHATSAPP',
    messageTemplate: defaults?.messageTemplate ?? '',
  })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const offer = activeOffers.find((entry) => entry.id === form.offerId) ?? null
  const selectedWindow = Number(form.windowDays) || 7
  const previewName = customer?.name ?? 'Asha Rao'
  const preview = renderPreview(form.messageTemplate, {
    '{name}': previewName.split(/\s+/)[0],
    '{shop}': 'The Cake Atelier',
    '{offer}': offer?.offer ?? 'your birthday offer',
    '{coupon}': customer ? 'BDAY-XX0000-XXXX' : 'BDAY-AS0000-7K2M',
    '{validUntil}': formatDateOnly(
      addDaysISO(today, Number(form.validAfterDays) || 0),
    ),
  })

  const eligible = customer
    ? customer.consent.birthday
      ? 1
      : 0
    : summary?.[`next${selectedWindow}`] ?? 0
  const alreadyPrepared = customer ? 0 : summary?.prepared ?? 0
  const missingConsent = customer ? (customer.consent.birthday ? 0 : 1) : summary?.consentMissing ?? 0

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (error) setError('')
  }

  function submit(event) {
    event.preventDefault()
    if (!form.offerId) {
      setError('Choose a reusable birthday offer.')
      return
    }
    if (form.messageTemplate.trim().length < 5) {
      setError('Write a short message, or restore the default.')
      return
    }

    setSubmitting(true)
    setError('')
    adminApi
      .prepareBirthdayCoupons({
        offerId: form.offerId,
        windowDays: Number(form.windowDays) || 7,
        validBeforeDays: Number(form.validBeforeDays) || 0,
        validAfterDays: Number(form.validAfterDays) || 0,
        channel: form.channel,
        messageTemplate: form.messageTemplate.trim(),
        ...(customer ? { customerIds: [customer.id] } : {}),
      })
      .then((result) => onPrepared(result))
      .catch((prepareError) => setError(prepareError?.message || 'The greetings could not be prepared.'))
      .finally(() => setSubmitting(false))
  }

  return (
    <Dialog
      open
      size="lg"
      onClose={submitting ? () => {} : onClose}
      title={customer ? `Prepare a greeting for ${customer.name}` : 'Prepare a birthday campaign'}
      description="Each consenting customer gets their own single-use code cloned from the offer. Nothing is sent until you mark it sent."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="birthday-prepare-form"
            size="sm"
            icon={Gift}
            loading={submitting}
            disabled={eligible === 0}
          >
            {customer ? 'Prepare coupon' : `Prepare ${eligible} greeting${eligible === 1 ? '' : 's'}`}
          </Button>
        </div>
      }
    >
      <form id="birthday-prepare-form" onSubmit={submit} className="space-y-6 px-6 py-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Birthday offer" htmlFor="prepare-offer" required>
            <Select
              id="prepare-offer"
              value={form.offerId}
              onChange={(event) => update('offerId', event.target.value)}
            >
              {activeOffers.length === 0 ? <option value="">No active offer</option> : null}
              {activeOffers.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.code} · {entry.offer}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Channel" htmlFor="prepare-channel">
            <Select
              id="prepare-channel"
              value={form.channel}
              onChange={(event) => update('channel', event.target.value)}
            >
              {CHANNELS.map((channel) => (
                <option key={channel.value} value={channel.value}>
                  {channel.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Birthday window" htmlFor="prepare-window">
            <Select
              id="prepare-window"
              value={form.windowDays}
              onChange={(event) => update('windowDays', event.target.value)}
              disabled={Boolean(customer)}
            >
              {WINDOWS.map((option) => (
                <option key={option} value={String(option)}>
                  Next {option} days
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Valid before" htmlFor="prepare-before" hint="Days before the birthday.">
            <Input
              id="prepare-before"
              type="number"
              min="0"
              max="30"
              value={form.validBeforeDays}
              onChange={(event) => update('validBeforeDays', event.target.value)}
            />
          </Field>
          <Field label="Valid after" htmlFor="prepare-after" hint="Days after the birthday.">
            <Input
              id="prepare-after"
              type="number"
              min="0"
              max="30"
              value={form.validAfterDays}
              onChange={(event) => update('validAfterDays', event.target.value)}
            />
          </Field>
        </div>

        <Field
          label="Greeting message"
          htmlFor="prepare-message"
          required
          hint={`Tokens: ${MESSAGE_TOKENS.join(' ')}`}
          error={error}
          errorId="prepare-message-error"
        >
          <Textarea
            id="prepare-message"
            rows={4}
            value={form.messageTemplate}
            onChange={(event) => update('messageTemplate', event.target.value)}
            maxLength={500}
          />
        </Field>

        <div className="rounded-md border border-line/70 bg-sand/25 px-4 py-3.5">
          <p className="text-[0.6rem] font-medium uppercase tracking-[0.15em] text-muted">Preview</p>
          <p className="mt-2 text-[0.8rem] leading-relaxed text-ink">{preview}</p>
        </div>

        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-line/70 px-3.5 py-3">
            <dt className="text-[0.56rem] uppercase tracking-[0.16em] text-muted">Ready</dt>
            <dd className="mt-1.5 font-display text-xl text-ink">{eligible}</dd>
          </div>
          <div className="rounded-md border border-line/70 px-3.5 py-3">
            <dt className="text-[0.56rem] uppercase tracking-[0.16em] text-muted">Already prepared</dt>
            <dd className="mt-1.5 font-display text-xl text-ink">{alreadyPrepared}</dd>
          </div>
          <div className="rounded-md border border-line/70 px-3.5 py-3">
            <dt className="text-[0.56rem] uppercase tracking-[0.16em] text-muted">No consent</dt>
            <dd className="mt-1.5 font-display text-xl text-ink">{missingConsent}</dd>
          </div>
        </dl>

        <p className="text-[0.66rem] leading-relaxed text-muted">
          Only customers with birthday consent are prepared. If someone already has a greeting for
          this birthday it is skipped, never duplicated.
        </p>
      </form>
    </Dialog>
  )
}

function OfferDialog({ onClose, onSaved }) {
  const [form, setForm] = useState({
    code: '',
    label: 'Birthday treat',
    description: 'Prepared automatically for the birthday list.',
    type: 'PERCENT',
    value: '15',
    minOrderRupees: '0',
    maxDiscountRupees: '200',
  })
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }))
    if (saveError) setSaveError('')
  }

  function submit(event) {
    event.preventDefault()
    const next = {}
    if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(form.code.trim().toUpperCase())) {
      next.code = 'Use 3–40 letters, numbers, hyphens or underscores.'
    }
    if (form.label.trim().length < 2) next.label = 'Give the offer a short name.'
    const numericValue = Number(form.value)
    if (!form.value || !Number.isFinite(numericValue) || numericValue <= 0) {
      next.value = 'Enter a value greater than zero.'
    } else if (form.type === 'PERCENT' && numericValue > 100) {
      next.value = 'A percentage cannot exceed 100.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSubmitting(true)
    setSaveError('')
    adminApi
      .createCoupon({
        code: form.code.trim().toUpperCase(),
        label: form.label.trim(),
        description: form.description.trim(),
        type: form.type,
        value: form.type === 'PERCENT' ? numericValue : toPaise(form.value),
        minOrderPaise: toPaise(form.minOrderRupees || 0),
        maxDiscountPaise:
          form.type === 'PERCENT' && form.maxDiscountRupees
            ? toPaise(form.maxDiscountRupees)
            : null,
        usageLimit: null,
        perCustomerLimit: 1,
        startsAt: null,
        endsAt: null,
        isActive: true,
        firstOrderOnly: false,
        newCustomerOnly: false,
        birthdayOnly: true,
        birthdayTemplate: true,
        eligibleProductIds: [],
        eligibleCategoryIds: [],
      })
      .then((saved) => onSaved(saved))
      .catch((saveRequestError) =>
        setSaveError(saveRequestError?.message || 'The birthday offer could not be saved.'),
      )
      .finally(() => setSubmitting(false))
  }

  return (
    <Dialog
      open
      size="md"
      onClose={submitting ? () => {} : onClose}
      title="New birthday offer"
      description="One reusable offer, cloned into a unique single-use code for each customer."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="birthday-offer-form" size="sm" icon={Ticket} loading={submitting}>
            Create offer
          </Button>
        </div>
      }
    >
      <form id="birthday-offer-form" onSubmit={submit} className="space-y-5 px-6 py-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code" htmlFor="offer-code" required error={errors.code} errorId="offer-code-error">
            <Input
              id="offer-code"
              value={form.code}
              onChange={(event) => update('code', event.target.value.toUpperCase())}
              placeholder="BIRTHDAY15"
              className="uppercase tracking-[0.08em]"
              maxLength={40}
            />
          </Field>
          <Field label="Name" htmlFor="offer-label" required error={errors.label} errorId="offer-label-error">
            <Input
              id="offer-label"
              value={form.label}
              onChange={(event) => update('label', event.target.value)}
              placeholder="Birthday treat"
              maxLength={80}
            />
          </Field>
        </div>

        <Field label="Description" htmlFor="offer-description" optional>
          <Textarea
            id="offer-description"
            rows={2}
            value={form.description}
            onChange={(event) => update('description', event.target.value)}
            maxLength={300}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" htmlFor="offer-type">
            <Select
              id="offer-type"
              value={form.type}
              onChange={(event) => {
                update('type', event.target.value)
                update('value', '')
              }}
            >
              <option value="PERCENT">Percentage</option>
              <option value="FIXED">Fixed amount</option>
            </Select>
          </Field>
          <Field
            label={form.type === 'PERCENT' ? 'Value (%)' : 'Value (₹)'}
            htmlFor="offer-value"
            required
            error={errors.value}
            errorId="offer-value-error"
          >
            <Input
              id="offer-value"
              type="number"
              min="0"
              step={form.type === 'PERCENT' ? '1' : '0.01'}
              value={form.value}
              onChange={(event) => update('value', event.target.value)}
            />
          </Field>
          <Field label="Minimum order (₹)" htmlFor="offer-minimum">
            <Input
              id="offer-minimum"
              type="number"
              min="0"
              step="0.01"
              value={form.minOrderRupees}
              onChange={(event) => update('minOrderRupees', event.target.value)}
            />
          </Field>
          <Field
            label="Max discount (₹)"
            htmlFor="offer-max"
            optional
            hint={form.type === 'PERCENT' ? 'Caps a percentage offer.' : 'Fixed offers are not capped.'}
          >
            <Input
              id="offer-max"
              type="number"
              min="0"
              step="0.01"
              value={form.maxDiscountRupees}
              onChange={(event) => update('maxDiscountRupees', event.target.value)}
              disabled={form.type !== 'PERCENT'}
            />
          </Field>
        </div>

        <p className="text-[0.66rem] leading-relaxed text-muted">
          This creates a coupon that is only valid around the customer&apos;s birthday. Per-customer
          validity is set when you prepare each greeting.
        </p>
      </form>
    </Dialog>
  )
}
