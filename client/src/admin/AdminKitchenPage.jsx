import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChefHat,
  ClipboardCheck,
  Clock3,
  Download,
  Flame,
  Loader2,
  MapPin,
  MessageSquare,
  Palette,
  Printer,
  RefreshCw,
  Search,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Input } from '../design-system/components/forms/Input'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { formatLongDate, fromISODate } from '../design-system/utilities/dates'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'
import { connectKitchenRealtime } from './lib/kitchenRealtime'
import { downloadKitchenSheet } from './lib/kitchenSheet'
import { printKitchenSheet } from './lib/print'

const KITCHEN_STEPS = [
  { key: 'QUEUED', label: 'Queue' },
  { key: 'PREPARING', label: 'Prep' },
  { key: 'DECORATING', label: 'Decor' },
  { key: 'QUALITY_CHECK', label: 'Check' },
  { key: 'READY', label: 'Ready' },
]

const STATUS_META = {
  QUEUED: { label: 'In queue', tone: 'neutral' },
  PREPARING: { label: 'Preparing', tone: 'info' },
  DECORATING: { label: 'Decorating', tone: 'warning' },
  QUALITY_CHECK: { label: 'Quality check', tone: 'champagne' },
  READY: { label: 'Ready', tone: 'success' },
}

const PRIORITY_META = {
  LOW: { label: 'Low', className: 'border-line bg-paper text-muted' },
  NORMAL: { label: 'Normal', className: 'border-line bg-sand/65 text-ink' },
  HIGH: { label: 'High', className: 'border-warning/30 bg-warning/10 text-warning' },
  URGENT: { label: 'Urgent', className: 'border-danger/30 bg-danger/10 text-danger' },
}

const NEXT_STEP = {
  QUEUED: { status: 'PREPARING', label: 'Start preparation', icon: Flame },
  PREPARING: { status: 'DECORATING', label: 'Start decorating', icon: Palette },
  DECORATING: { status: 'QUALITY_CHECK', label: 'Quality check', icon: ClipboardCheck },
  QUALITY_CHECK: { status: 'READY', label: 'Mark ready', icon: CheckCircle2 },
}

const TABS = [
  { key: 'today', label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'all', label: 'All open' },
]

const LIVE_META = {
  connecting: { label: 'Connecting', icon: Wifi, className: 'text-muted' },
  live: { label: 'Live', icon: Wifi, className: 'text-success' },
  offline: { label: 'Reconnecting', icon: WifiOff, className: 'text-warning' },
}

function statusMeta(status) {
  return STATUS_META[status] ?? STATUS_META.QUEUED
}

function statusIndex(status) {
  return Math.max(0, KITCHEN_STEPS.findIndex((step) => step.key === status))
}

function totalCakes(ticket) {
  return (ticket.items ?? []).reduce((sum, item) => sum + (item.quantity || 0), 0)
}

function dateLabel(iso) {
  const date = fromISODate(iso)
  return date ? formatLongDate(date) : 'Date not set'
}

function matchesTicket(ticket, query, priority) {
  if (priority !== 'ALL' && ticket.priority !== priority) return false
  const search = query.trim().toLowerCase()
  if (!search) return true
  const haystack = [
    ticket.code,
    ticket.customer?.name,
    ticket.customer?.phone,
    ticket.destination,
    ...(ticket.items ?? []).flatMap((item) => [
      item.name,
      ...(item.options ?? []).flatMap((option) => [option.name, ...(option.values ?? [])]),
      item.message,
      item.notes,
    ]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(search)
}

function TicketCard({ ticket, canUpdate, busy, onAdvance, onPriority, onIngredients }) {
  const meta = statusMeta(ticket.kitchenStatus)
  const priority = PRIORITY_META[ticket.priority] ?? PRIORITY_META.NORMAL
  const next = NEXT_STEP[ticket.kitchenStatus]
  const NextIcon = next?.icon
  const activeStep = statusIndex(ticket.kitchenStatus)
  const isBusy = busy === ticket.code
  const locked = !canUpdate || Boolean(busy)
  const cakes = totalCakes(ticket)
  const detailLines = [
    ticket.notes ? { label: 'Order note', value: ticket.notes } : null,
    ticket.serviceInstructions
      ? {
          label: ticket.fulfilment === 'DELIVERY' ? 'Delivery instructions' : 'Pickup instructions',
          value: ticket.serviceInstructions,
        }
      : null,
  ].filter(Boolean)

  return (
    <article
      className={cn(
        'relative overflow-hidden rounded-md border bg-paper shadow-soft transition-colors',
        ticket.kitchenStatus === 'READY' ? 'border-success/30' : 'border-line/75',
        ticket.priority === 'URGENT' && 'border-danger/30',
      )}
      aria-busy={isBusy}
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line/60 px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-brand">
              {ticket.code}
            </p>
            <Badge tone={meta.tone} dot>
              {meta.label}
            </Badge>
            <Badge className={priority.className}>{priority.label}</Badge>
          </div>
          <h3 className="mt-2 font-display text-2xl leading-tight text-ink">
            {ticket.customer?.name || 'Customer'}
          </h3>
          <p className="mt-1 text-[0.7rem] uppercase tracking-[0.12em] text-muted">
            {cakes} {cakes === 1 ? 'cake' : 'cakes'} · {ticket.customer?.phone || 'No phone'}
          </p>
        </div>

        <div className="shrink-0 text-left sm:text-right">
          <p className="flex items-center gap-1.5 text-[0.58rem] font-medium uppercase tracking-[0.17em] text-muted sm:justify-end">
            {ticket.fulfilment === 'DELIVERY' ? (
              <MapPin className="size-3" aria-hidden="true" />
            ) : (
              <Clock3 className="size-3" aria-hidden="true" />
            )}
            {ticket.fulfilment === 'DELIVERY' ? 'Deliver' : 'Collect'} ·{' '}
            {dateLabel(ticket.serviceDate)}
          </p>
          <p className="mt-1 font-display text-xl leading-none text-ink">
            {ticket.serviceWindow?.label || 'Window not set'}
          </p>
          {ticket.serviceWindow?.deadline ? (
            <p className="mt-1 text-[0.62rem] uppercase tracking-[0.13em] text-muted">
              {ticket.fulfilment === 'DELIVERY' ? 'Out by' : 'Ready by'}{' '}
              {ticket.serviceWindow.deadline}
            </p>
          ) : null}
        </div>
      </div>

      <div className="px-5 py-4 sm:px-6">
        <ol className="grid grid-cols-5 gap-1.5" aria-label="Kitchen progress">
          {KITCHEN_STEPS.map((step, index) => (
            <li key={step.key}>
              <span
                className={cn(
                  'block h-1 rounded-full',
                  index <= activeStep ? 'bg-brand' : 'bg-line/80',
                )}
                aria-hidden="true"
              />
              <span
                className={cn(
                  'mt-1.5 block text-[0.52rem] uppercase tracking-[0.1em]',
                  index === activeStep ? 'font-medium text-ink' : 'text-muted',
                )}
              >
                {step.label}
              </span>
            </li>
          ))}
        </ol>

        <div className="mt-4 divide-y divide-line/55">
          {(ticket.items ?? []).map((item) => (
            <div key={item.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-[0.62rem] font-medium text-canvas">
                  ×{item.quantity}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.86rem] font-medium text-ink">{item.name}</p>
                  {item.options?.length ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.options.map((option) => (
                        <span
                          key={`${item.id}-${option.name}`}
                          className="rounded-full border border-line/70 bg-canvas/60 px-2.5 py-1 text-[0.6rem] leading-none text-ink/80"
                        >
                          <span className="text-muted">{option.name}</span>{' '}
                          {(option.values ?? []).join(' · ')}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {item.message ? (
                    <p className="mt-2 flex gap-1.5 text-[0.72rem] italic leading-relaxed text-brand">
                      <MessageSquare className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                      “{item.message}”
                    </p>
                  ) : null}
                  {item.notes ? (
                    <p className="mt-1.5 whitespace-pre-line text-[0.72rem] leading-relaxed text-muted">
                      {item.notes}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>

        {ticket.ingredients?.status === 'SHORT' ? (
          <div className="mt-4 rounded-sm border border-warning/30 bg-warning/5 px-3.5 py-3">
            <p className="flex items-center gap-2 text-[0.6rem] font-medium uppercase tracking-[0.12em] text-warning">
              <AlertTriangle className="size-3.5" aria-hidden="true" />
              {ticket.ingredients.shortages} ingredient
              {ticket.ingredients.shortages === 1 ? '' : 's'} short
            </p>
            <ul className="mt-2 space-y-1">
              {ticket.ingredients.lines
                .filter((line) => !line.sufficient)
                .map((line) => (
                  <li
                    key={line.ingredientId}
                    className="flex items-baseline justify-between gap-3 text-[0.7rem]"
                  >
                    <span className="text-ink">{line.name}</span>
                    <span className="tabular-nums text-muted">
                      need {line.required} {line.unitLabel} · have {line.available}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        ) : ticket.ingredients?.status === 'READY' ? (
          <p className="mt-3 flex items-center gap-2 text-[0.63rem] font-medium uppercase tracking-[0.1em] text-success">
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
            Recipe stock covers this ticket
          </p>
        ) : ticket.ingredients?.status === 'NO_RECIPE' ? (
          <p className="mt-3 text-[0.63rem] uppercase tracking-[0.1em] text-muted">
            No recipe linked — check ingredients manually
          </p>
        ) : null}

        {detailLines.length > 0 ? (
          <div className="mt-4 rounded-sm border border-line/65 bg-sand/35 px-3.5 py-3">
            {detailLines.map((line) => (
              <div key={line.label} className="flex gap-3 py-1 first:pt-0 last:pb-0">
                <p className="w-28 shrink-0 text-[0.58rem] uppercase tracking-[0.13em] text-muted">
                  {line.label}
                </p>
                <p className="min-w-0 whitespace-pre-line text-[0.72rem] leading-relaxed text-ink/80">
                  {line.value}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        {ticket.destination ? (
          <p className="mt-3 flex gap-2 text-[0.7rem] leading-relaxed text-muted">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {ticket.destination}
          </p>
        ) : null}

        {!ticket.ingredientsChecked ? (
          <p className="mt-3 flex items-center gap-2 text-[0.65rem] font-medium uppercase tracking-[0.12em] text-warning">
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            Ingredients not checked
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/60 bg-canvas/45 px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-[0.65rem] font-medium uppercase tracking-[0.1em] text-ink/80">
            <input
              type="checkbox"
              checked={ticket.ingredientsChecked}
              disabled={locked}
              onChange={(event) => onIngredients(ticket, event.target.checked)}
              className="size-4 rounded border-line accent-brand"
            />
            Ingredients ready
          </label>

          <label className="flex items-center gap-2 text-[0.58rem] uppercase tracking-[0.13em] text-muted">
            Priority
            <select
              value={ticket.priority}
              disabled={locked}
              onChange={(event) => onPriority(ticket, event.target.value)}
              className="h-8 rounded-sm border border-line bg-paper px-2 text-[0.62rem] font-medium uppercase tracking-[0.1em] text-ink focus:border-ink focus:outline-none disabled:opacity-50"
              aria-label={`Priority for ${ticket.code}`}
            >
              {Object.entries(PRIORITY_META).map(([value, option]) => (
                <option key={value} value={value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {canUpdate && next && NextIcon ? (
          <Button
            size="sm"
            variant={next.status === 'READY' ? 'brand' : 'primary'}
            icon={NextIcon}
            loading={isBusy}
            disabled={Boolean(busy) && !isBusy}
            onClick={() => onAdvance(ticket, next)}
          >
            {next.label}
          </Button>
        ) : (
          <Badge tone="success" dot>
            Ready for handoff
          </Badge>
        )}
      </div>
    </article>
  )
}

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-md border border-line/70 bg-paper px-4 py-3.5">
      <dt className="text-[0.56rem] font-medium uppercase tracking-[0.17em] text-muted">{label}</dt>
      <dd className="mt-2 font-sans text-[1.9rem] font-light leading-none tabular-nums tracking-[-0.02em] text-ink">
        {value}
      </dd>
      <dd className="mt-1.5 text-[0.64rem] leading-tight text-muted">{hint}</dd>
    </div>
  )
}

export function AdminKitchenPage() {
  const { can, shopMembership } = useAdminAuth()
  const canUpdate = can('kitchen.update')
  const [board, setBoard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [tab, setTab] = useState('today')
  const [query, setQuery] = useState('')
  const [priority, setPriority] = useState('ALL')
  const [busy, setBusy] = useState('')
  const [live, setLive] = useState('connecting')
  const refreshTimer = useRef(null)

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    try {
      const nextBoard = await adminApi.getKitchenBoard()
      setBoard(nextBoard)
      setError('')
    } catch (loadError) {
      setError(loadError?.message || 'The kitchen board could not be loaded.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const disconnect = connectKitchenRealtime({
      onStatus: setLive,
      onChange: () => {
        clearTimeout(refreshTimer.current)
        refreshTimer.current = setTimeout(() => load({ silent: true }), 250)
      },
    })
    return () => {
      clearTimeout(refreshTimer.current)
      disconnect()
    }
  }, [load])

  const visibleGroups = useMemo(() => {
    return (board?.groups ?? [])
      .filter((group) => tab === 'all' || group.key === tab)
      .map((group) => ({
        ...group,
        orders: group.orders.filter((ticket) => matchesTicket(ticket, query, priority)),
      }))
      .filter((group) => group.orders.length > 0)
  }, [board, tab, query, priority])

  const visibleCount = visibleGroups.reduce((sum, group) => sum + group.orders.length, 0)
  const summary = board?.summary
  const liveMeta = LIVE_META[live] ?? LIVE_META.connecting
  const LiveIcon = liveMeta.icon

  async function updateTicket(ticket, updates, successMessage) {
    if (!canUpdate || busy) return
    setBusy(ticket.code)
    setError('')
    setFeedback('')
    try {
      await adminApi.updateKitchenOrder(ticket.code, updates)
      setFeedback(successMessage)
      await load({ silent: true })
    } catch (updateError) {
      setError(updateError?.message || 'The kitchen ticket could not be updated.')
    } finally {
      setBusy('')
    }
  }

  function advance(ticket, next) {
    updateTicket(
      ticket,
      { kitchenStatus: next.status },
      `${ticket.code} moved to ${statusMeta(next.status).label.toLowerCase()}.`,
    )
  }

  function changePriority(ticket, nextPriority) {
    if (nextPriority === ticket.priority) return
    updateTicket(
      ticket,
      { priority: nextPriority },
      `${ticket.code} is now ${PRIORITY_META[nextPriority].label.toLowerCase()} priority.`,
    )
  }

  function toggleIngredients(ticket, checked) {
    updateTicket(
      ticket,
      { ingredientsChecked: checked },
      checked
        ? `Ingredients for ${ticket.code} are checked and ready.`
        : `Ingredients for ${ticket.code} are marked unverified.`,
    )
  }

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Production</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Kitchen
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Every confirmed cake, its finish, message and collection deadline — in the order the
            bench needs it. Updates reach the storefront as each step is completed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-full border border-line/70 px-3.5 text-[0.6rem] font-medium uppercase tracking-[0.15em]',
              liveMeta.className,
            )}
            title={live === 'live' ? 'Receiving live kitchen updates' : 'Live updates are reconnecting'}
          >
            <span
              className={cn(
                'size-1.5 rounded-full bg-current',
                live === 'live' && 'animate-pulse',
              )}
              aria-hidden="true"
            />
            <LiveIcon className="size-3.5" aria-hidden="true" />
            {liveMeta.label}
          </span>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={Download}
              onClick={() => downloadKitchenSheet(board, { days: 4 })}
              disabled={!board}
            >
              Download plan
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={Printer}
              onClick={() =>
                printKitchenSheet(board, {
                  days: 4,
                  shopName: shopMembership?.shop?.name || 'The Cake Atelier',
                })
              }
              disabled={!board}
            >
              Print plan
            </Button>
            <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={() => load()}>
              Refresh
            </Button>
          </div>
        </div>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Kitchen updated">
          {feedback}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-6" title="Kitchen update failed">
          {error}
        </Notice>
      ) : null}

      {summary?.ingredientShortages ? (
        <Notice tone="warning" className="mt-6" icon={false}>
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            {summary.ingredientShortages}{' '}
            {summary.ingredientShortages === 1 ? 'ticket is' : 'tickets are'} short on recipe
            ingredients. Stock was allocated across the board in pickup order.
          </span>
        </Notice>
      ) : null}

      {summary?.ingredientsPending ? (
        <Notice tone="warning" className="mt-6" icon={false}>
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            {summary.ingredientsPending} open{' '}
            {summary.ingredientsPending === 1 ? 'ticket needs' : 'tickets need'} an ingredient check
            before handoff.
          </span>
        </Notice>
      ) : null}

      <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Today" value={summary?.today ?? 0} hint="Cakes due today" />
        <Stat label="Tomorrow" value={summary?.tomorrow ?? 0} hint="Next bench day" />
        <Stat label="Upcoming" value={summary?.upcoming ?? 0} hint="Later scheduled orders" />
        <Stat label="In progress" value={summary?.inProgress ?? 0} hint="Prep, decor or check" />
        <Stat label="Ready" value={summary?.ready ?? 0} hint="Waiting for handoff" />
      </dl>

      <div className="mt-7 rounded-md border border-line/75 bg-paper p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap gap-1 rounded-full bg-canvas/60 p-1">
            {TABS.map((item) => {
              const count =
                item.key === 'all'
                  ? summary?.total
                  : item.key === 'today'
                    ? summary?.today
                    : item.key === 'tomorrow'
                      ? summary?.tomorrow
                      : summary?.upcoming
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={cn(
                    'inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[0.6rem] font-medium uppercase tracking-[0.14em] transition-colors',
                    tab === item.key ? 'bg-ink text-canvas' : 'text-muted hover:text-ink',
                  )}
                >
                  {item.label}
                  <span
                    className={cn(
                      'text-[0.55rem] tabular-nums',
                      tab === item.key ? 'text-canvas/70' : 'text-muted/70',
                    )}
                  >
                    {count ?? 0}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="flex w-full flex-wrap gap-3 sm:w-auto">
            <label className="relative block min-w-[13rem] flex-1 sm:flex-none">
              <span className="sr-only">Search kitchen tickets</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Order, name or cake"
                className="h-9 pl-9 text-[0.78rem]"
              />
            </label>
            <label className="flex items-center gap-2 text-[0.58rem] uppercase tracking-[0.13em] text-muted">
              Priority
              <select
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
                className="h-9 rounded-sm border border-line bg-paper px-2.5 text-[0.62rem] font-medium uppercase tracking-[0.1em] text-ink focus:border-ink focus:outline-none"
              >
                <option value="ALL">All</option>
                {Object.entries(PRIORITY_META).map(([value, option]) => (
                  <option key={value} value={value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {loading && !board ? (
        <div className="flex items-center justify-center gap-3 py-24 text-[0.7rem] uppercase tracking-[0.2em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Reading the kitchen board
        </div>
      ) : visibleCount === 0 ? (
        <EmptyState
          icon={ChefHat}
          className="mt-6 rounded-md border border-line/70 bg-paper"
          title="The bench is clear"
          description={
            query || priority !== 'ALL'
              ? 'No tickets match this search and priority filter.'
              : tab === 'today'
                ? 'No cakes are due today. Tomorrow and upcoming orders are waiting in their tabs.'
                : 'No tickets are waiting in this part of the production schedule.'
          }
          action={
            query || priority !== 'ALL' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery('')
                  setPriority('ALL')
                }}
              >
                Clear filters
              </Button>
            ) : summary?.total > 0 && tab !== 'all' ? (
              <Button variant="outline" size="sm" onClick={() => setTab('all')}>
                View all open
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="mt-6 space-y-8">
          {visibleGroups.map((group) => (
            <section key={group.key}>
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line/60 pb-3">
                <div className="flex items-center gap-2.5">
                  <CalendarDays className="size-4 text-brand" aria-hidden="true" />
                  <h2 className="font-display text-2xl leading-none text-ink">
                    {group.label}
                    {group.date ? (
                      <span className="ml-2 font-sans text-[0.62rem] uppercase tracking-[0.14em] text-muted">
                        {' '}
                        {dateLabel(group.date)}
                      </span>
                    ) : null}
                  </h2>
                </div>
                <p className="text-[0.6rem] uppercase tracking-[0.14em] text-muted">
                  {group.orders.length} {group.orders.length === 1 ? 'ticket' : 'tickets'}
                </p>
              </div>

              <div className="mt-4 grid gap-4 xl:grid-cols-2">
                {group.orders.map((ticket) => (
                  <TicketCard
                    key={ticket.id}
                    ticket={ticket}
                    canUpdate={canUpdate}
                    busy={busy}
                    onAdvance={advance}
                    onPriority={changePriority}
                    onIngredients={toggleIngredients}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </Container>
  )
}
