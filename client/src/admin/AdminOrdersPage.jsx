import { useCallback, useEffect, useState } from 'react'
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  RefreshCw,
  Search,
  XCircle,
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
import { formatLongDate, fromISODate, relativeTime } from '../design-system/utilities/dates'
import { formatINR } from '../design-system/utilities/money'
import { orderStatusMeta, paymentStatusMeta } from '../storefront/lib/status'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'
import { downloadOrderReceipt } from './lib/receipt'
import { printOrderReceipt } from './lib/print'
import { RescheduleDialog } from './components/RescheduleDialog'
import { NewOrderDialog } from './components/NewOrderDialog'

const PAGE_SIZE = 20

const ORDER_STATUS_OPTIONS = [
  ['PAYMENT_REVIEW', 'Payment review'],
  ['CONFIRMED', 'Confirmed'],
  ['PREPARING', 'Preparing'],
  ['READY', 'Ready'],
  ['AWAITING_BALANCE', 'Awaiting balance'],
  ['ON_HOLD', 'On hold'],
  ['COMPLETED', 'Completed'],
  ['CANCELLED', 'Cancelled'],
  ['REFUNDED', 'Refunded'],
]

const ORDER_STATUS_EXTRA = {
  AWAITING_BALANCE: { label: 'Awaiting balance', tone: 'warning' },
  ON_HOLD: { label: 'On hold', tone: 'neutral' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
}

const EMPTY_FILTERS = { q: '', status: '', paymentStatus: '', from: '', to: '', history: false }

function orderMeta(status) {
  return (
    orderStatusMeta[status] ??
    ORDER_STATUS_EXTRA[status] ?? {
      label: status?.replaceAll('_', ' ').toLowerCase() || 'Unknown',
      tone: 'neutral',
    }
  )
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function optionsLabel(item) {
  return (item.options ?? [])
    .map((option) => `${option.optionName}: ${(option.values ?? []).map((value) => value.label).join(', ')}`)
    .join(' · ')
}

function whatsappLink(order, shopName) {
  const digits = String(order.customer?.phone ?? '').replace(/\D/g, '')
  if (!digits) return null
  const international = digits.length === 10 ? `91${digits}` : digits
  const message = `Hello ${order.customer?.name || ''}, this is ${shopName} about your order ${order.code}.`
  return `https://wa.me/${international}?text=${encodeURIComponent(message.trim())}`
}

function nextOrderActions(order) {
  const actions = []
  const paymentReady = ['PARTIALLY_PAID', 'PAID'].includes(order.paymentStatus)

  switch (order.status) {
    case 'PAYMENT_REVIEW':
      if (paymentReady) actions.push({ status: 'CONFIRMED', label: 'Confirm order' })
      actions.push({ status: 'ON_HOLD', label: 'Put on hold' })
      break
    case 'CONFIRMED':
      actions.push({ status: 'PREPARING', label: 'Start preparation' })
      actions.push({ status: 'ON_HOLD', label: 'Put on hold' })
      break
    case 'PREPARING':
      actions.push({ status: 'READY', label: 'Mark ready' })
      actions.push({ status: 'ON_HOLD', label: 'Put on hold' })
      break
    case 'READY':
      if (order.paymentStatus === 'PAID') {
        actions.push({ status: 'COMPLETED', label: 'Complete order' })
      }
      break
    case 'AWAITING_BALANCE':
      if (paymentReady) actions.push({ status: 'CONFIRMED', label: 'Confirm order' })
      break
    case 'ON_HOLD': {
      const priorStatus = [...(order.statusHistory ?? [])]
        .reverse()
        .find((entry) => !['ON_HOLD', 'AWAITING_BALANCE'].includes(entry.status))?.status
      const resumeStatus = ['CONFIRMED', 'PREPARING', 'READY'].includes(priorStatus)
        ? priorStatus
        : paymentReady
          ? 'CONFIRMED'
          : 'AWAITING_BALANCE'
      actions.push({
        status: resumeStatus,
        label: resumeStatus === 'AWAITING_BALANCE' ? 'Await balance' : 'Resume order',
      })
      break
    }
    default:
      break
  }

  return actions
}

export function AdminOrdersPage() {
  const { can } = useAdminAuth()

  if (!can('orders.view')) {
    return (
      <Container>
        <Notice tone="warning" title="Order access is limited">
          Your role does not include order management. Ask the bakery owner if you need access.
        </Notice>
      </Container>
    )
  }

  return <OrdersWorkspace />
}

function OrdersWorkspace() {
  const { can, shopMembership } = useAdminAuth()
  const [draft, setDraft] = useState(EMPTY_FILTERS)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [orders, setOrders] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [selected, setSelected] = useState(null)
  const [creating, setCreating] = useState(false)
  const [requests, setRequests] = useState([])
  const [reviewBusy, setReviewBusy] = useState('')

  const loadRequests = useCallback(async () => {
    try {
      setRequests(await adminApi.listRescheduleRequests('PENDING'))
    } catch {
      setRequests([])
    }
  }, [])

  useEffect(() => {
    loadRequests()
  }, [loadRequests])

  async function reviewRequest(request, action) {
    setReviewBusy(request.id)
    setError('')
    try {
      if (action === 'APPROVE') await adminApi.approveRescheduleRequest(request.id)
      else await adminApi.rejectRescheduleRequest(request.id)
      setFeedback(
        `${request.order?.code ?? 'Order'} change request ${action === 'APPROVE' ? 'approved' : 'declined'}.`,
      )
      await Promise.all([loadRequests(), load()])
    } catch (reviewError) {
      setError(reviewError?.message || 'That change request could not be reviewed.')
    } finally {
      setReviewBusy('')
    }
  }

  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setLoading(true)
      setError('')
      try {
        const result = await adminApi.listOrders({ ...filters, page, limit: PAGE_SIZE })
        setOrders(result.orders)
        setMeta(result.meta)
      } catch (nextError) {
        if (nextError.status !== 401) {
          setError(nextError.message || 'We could not load orders.')
        }
      } finally {
        if (!quiet) setLoading(false)
      }
    },
    [filters, page],
  )

  useEffect(() => {
    load()
  }, [load])

  function applyFilters(event) {
    event.preventDefault()
    setPage(1)
    setFeedback('')
    setFilters({
      q: draft.q.trim(),
      status: draft.status,
      paymentStatus: draft.paymentStatus,
      from: draft.from,
      to: draft.to,
      history: Boolean(draft.history),
    })
  }

  function clearFilters() {
    setDraft(EMPTY_FILTERS)
    setFilters(EMPTY_FILTERS)
    setPage(1)
    setFeedback('')
  }

  function handleUpdated(message) {
    setSelected(null)
    setFeedback(message)
    load()
  }

  const activeFilterCount = Object.values(filters).filter(Boolean).length

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Orders
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Search the order book, check payment history, and move each cake through the studio
            workflow. Completed orders older than two days are kept in history unless you include
            them below.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {can('orders.create') ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>
              New order
            </Button>
          ) : null}
          <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={() => load()}>
            Refresh
          </Button>
        </div>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Order updated">
          {feedback}
        </Notice>
      ) : null}

      <form
        onSubmit={applyFilters}
        className="mt-8 rounded-md border border-line/75 bg-paper p-4 sm:p-5"
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_auto_auto_auto] xl:items-end">
          <Field label="Search" htmlFor="order-search">
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                id="order-search"
                type="search"
                value={draft.q}
                onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
                placeholder="Order code, customer or phone"
                className="pl-10"
              />
            </span>
          </Field>

          <Field label="Order status" htmlFor="order-status">
            <Select
              id="order-status"
              value={draft.status}
              onChange={(event) =>
                setDraft((current) => ({ ...current, status: event.target.value }))
              }
            >
              <option value="">All order statuses</option>
              {ORDER_STATUS_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Payment" htmlFor="order-payment-status">
            <Select
              id="order-payment-status"
              value={draft.paymentStatus}
              onChange={(event) =>
                setDraft((current) => ({ ...current, paymentStatus: event.target.value }))
              }
            >
              <option value="">All payment statuses</option>
              {Object.entries(paymentStatusMeta).map(([value, item]) => (
                <option key={value} value={value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="From" htmlFor="order-from">
            <Input
              id="order-from"
              type="date"
              value={draft.from}
              onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))}
            />
          </Field>

          <Field label="To" htmlFor="order-to">
            <Input
              id="order-to"
              type="date"
              value={draft.to}
              onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
            />
          </Field>

          <div className="flex gap-2 md:col-span-2 xl:col-span-1">
            <Button type="submit" size="sm" variant="primary">
              Apply
            </Button>
            {activeFilterCount > 0 ? (
              <Button type="button" size="sm" variant="ghost" onClick={clearFilters}>
                Clear
              </Button>
            ) : null}
          </div>
        </div>
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-[0.7rem] text-muted">
          <input
            type="checkbox"
            checked={Boolean(draft.history)}
            onChange={(event) =>
              setDraft((current) => ({ ...current, history: event.target.checked }))
            }
            className="size-3.5 accent-[var(--color-brand)]"
          />
          Include completed orders older than 2 days
        </label>
      </form>

      {requests.length > 0 ? (
        <section className="mt-6 rounded-md border border-brand/30 bg-sand/25 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl text-ink">Change requests</h2>
            <Badge tone="warning">{requests.length} waiting</Badge>
          </div>
          <ul className="mt-4 space-y-3">
            {requests.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-sm border border-line/60 bg-paper px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-[0.82rem] font-medium text-ink">
                    {request.order?.code} · {request.order?.customerName}
                  </p>
                  <p className="mt-1 text-[0.74rem] text-muted">
                    {request.order?.fulfilment === 'DELIVERY' ? 'Delivery' : 'Pickup'} →{' '}
                    {request.requestedFulfilment === 'DELIVERY' ? 'Delivery' : 'Pickup'} on{' '}
                    {formatLongDate(fromISODate(request.requestedDate))} ·{' '}
                    {request.requestedWindowLabel}
                  </p>
                  {request.note ? (
                    <p className="mt-1 text-[0.72rem] italic text-muted">“{request.note}”</p>
                  ) : null}
                </div>
                {can('orders.update_status') ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      loading={reviewBusy === request.id}
                      onClick={() => reviewRequest(request, 'APPROVE')}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={reviewBusy === request.id}
                      onClick={() => reviewRequest(request, 'REJECT')}
                    >
                      Decline
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-3">
        <p className="text-[0.68rem] uppercase tracking-[0.16em] text-muted">
          {meta ? (
            <>
              <span className="text-ink">{meta.total}</span>{' '}
              {meta.total === 1 ? 'order' : 'orders'}
              {activeFilterCount > 0 ? ' matching' : ''}
            </>
          ) : (
            'Loading order book'
          )}
        </p>
        {can('payments.view') ? (
          <Button to="/admin/payments" size="sm" variant="link">
            Open payment queue
          </Button>
        ) : null}
      </div>

      {error ? (
        <div className="mt-6">
          <Notice tone="warning" title="The order book is unavailable">
            {error}
            <button
              type="button"
              onClick={() => load()}
              className="ml-1 font-medium text-ink underline decoration-brand/40 underline-offset-4 hover:text-brand"
            >
              Try again
            </button>
          </Notice>
        </div>
      ) : null}

      {loading ? (
        <div className="flex min-h-64 items-center justify-center">
          <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Loading orders
          </div>
        </div>
      ) : !error && orders.length === 0 ? (
        <div className="mt-6 rounded-md border border-line/75 bg-paper">
          <EmptyState
            icon={ClipboardList}
            title={activeFilterCount > 0 ? 'No orders match these filters' : 'No orders yet'}
            description={
              activeFilterCount > 0
                ? 'Try a broader date range or clear the status filters.'
                : 'New storefront orders will appear here as soon as they are placed.'
            }
            action={
              activeFilterCount > 0 ? (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : null
            }
          />
        </div>
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {orders.map((order) => (
              <OrderCard key={order.id} order={order} onOpen={() => setSelected(order)} />
            ))}
          </ul>

          {meta && meta.pages > 1 ? (
            <nav
              aria-label="Order pages"
              className="mt-6 flex items-center justify-between gap-4 border-t border-line/70 pt-5"
            >
              <p className="text-[0.7rem] text-muted">
                Page {meta.page} of {meta.pages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  icon={ChevronLeft}
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Newer
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  trailingIcon={ChevronRight}
                  disabled={page >= meta.pages}
                  onClick={() => setPage((current) => Math.min(meta.pages, current + 1))}
                >
                  Older
                </Button>
              </div>
            </nav>
          ) : null}
        </>
      )}

      <OrderDialog
        key={selected?.id || 'empty'}
        order={selected}
        shopName={shopMembership?.shop?.name || 'The Cake Atelier'}
        shopAddress={shopMembership?.shop?.address || ''}
        canUpdate={can('orders.update_status')}
        onClose={() => setSelected(null)}
        onUpdated={handleUpdated}
      />

      {creating ? (
        <NewOrderDialog
          onClose={() => setCreating(false)}
          onSaved={(order) => {
            setCreating(false)
            setSelected(order)
            setFeedback(`Order ${order.code} was created for ${order.customer?.name || 'the customer'}.`)
            load()
          }}
        />
      ) : null}
    </Container>
  )
}

function OrderCard({ order, onOpen }) {
  const status = orderMeta(order.status)
  const payment = paymentStatusMeta[order.paymentStatus] ?? {
    label: order.paymentStatus?.replaceAll('_', ' ').toLowerCase(),
    tone: 'neutral',
  }
  const isDelivery = order.fulfilment === 'DELIVERY'
  const scheduleDate = isDelivery
    ? order.delivery?.date
      ? fromISODate(order.delivery.date)
      : null
    : order.pickup?.date
      ? fromISODate(order.pickup.date)
      : null

  return (
    <li className="rounded-md border border-line/75 bg-paper">
      <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={status.tone} dot>
              {status.label}
            </Badge>
            <Badge tone={payment.tone}>{payment.label}</Badge>
            <span className="text-[0.64rem] uppercase tracking-[0.13em] text-muted">
              {order.items?.length || 0} {order.items?.length === 1 ? 'cake' : 'cakes'}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="font-display text-[1.55rem] leading-none text-ink">{order.code}</p>
            <p className="text-[0.72rem] text-muted">Placed {formatDateTime(order.placedAt)}</p>
          </div>

          <p className="mt-2 text-[0.84rem] text-ink">
            {order.customer?.name || 'Customer'}
            <span className="text-muted"> · {order.customer?.phone || 'No phone'}</span>
          </p>
        </div>

        <dl className="grid grid-cols-3 gap-4 border-t border-line/55 pt-4 lg:w-[28rem] lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div>
            <dt className="text-[0.55rem] font-medium uppercase tracking-[0.15em] text-muted">
              Total
            </dt>
            <dd className="mt-1 text-[0.82rem] font-medium text-ink">
              {formatINR(order.totals?.totalPaise)}
            </dd>
            <dd className="mt-0.5 text-[0.65rem] text-muted">
              {formatINR(order.totals?.balancePaise)} due
            </dd>
          </div>
          <div>
            <dt className="text-[0.55rem] font-medium uppercase tracking-[0.15em] text-muted">
              {isDelivery ? 'Delivery' : 'Pickup'}
            </dt>
            <dd className="mt-1 text-[0.76rem] leading-snug text-ink">
              {scheduleDate ? formatLongDate(scheduleDate) : '—'}
            </dd>
            <dd className="mt-0.5 text-[0.65rem] text-muted">
              {isDelivery
                ? order.delivery?.window?.label || 'No window'
                : order.pickup?.window?.label || 'No window'}
            </dd>
          </div>
          <div className="flex items-end justify-end">
            <Button variant="outline" size="sm" onClick={onOpen}>
              Manage
            </Button>
          </div>
        </dl>
      </div>
    </li>
  )
}

function OrderDialog({ order, shopName, shopAddress = '', canUpdate, onClose, onUpdated }) {
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState('')
  const [error, setError] = useState('')
  const [rescheduling, setRescheduling] = useState(false)
  const [windows, setWindows] = useState([])

  useEffect(() => {
    let active = true
    if (!order || !canUpdate) return undefined
    adminApi
      .listPickupWindows()
      .then((result) => {
        if (active) setWindows(result?.windows ?? [])
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [order, canUpdate])

  if (!order) return <Dialog open={false} onClose={onClose} />

  const status = orderMeta(order.status)
  const payment = paymentStatusMeta[order.paymentStatus] ?? {
    label: order.paymentStatus?.replaceAll('_', ' ').toLowerCase(),
    tone: 'neutral',
  }
  const actions = nextOrderActions(order)
  const closed = ['COMPLETED', 'CANCELLED', 'REFUNDED'].includes(order.status)
  const canCancel = !closed && canUpdate
  const busy = Boolean(submitting)
  const isDelivery = order.fulfilment === 'DELIVERY'
  const pickup = order.pickup?.date ? fromISODate(order.pickup.date) : null
  const deliveryDate = order.delivery?.date ? fromISODate(order.delivery.date) : null
  const customerWhatsApp = whatsappLink(order, shopName)

  async function changeStatus(nextStatus) {
    if (nextStatus === 'CANCELLED' && note.trim().length < 3) {
      setError('Add a short reason before cancelling this order.')
      return
    }

    setError('')
    setSubmitting(nextStatus)
    try {
      const updated = await adminApi.updateOrderStatus(order.code, nextStatus, note.trim() || undefined)
      const label = orderMeta(updated?.status || nextStatus).label.toLowerCase()
      onUpdated(`${order.code} is now ${label}.`)
    } catch (nextError) {
      setError(nextError.message || 'We could not update this order.')
      setSubmitting('')
    }
  }

  return (
    <Dialog
      open
      size="lg"
      onClose={busy ? () => {} : onClose}
      title={`Order ${order.code}`}
      description={`${order.customer?.name || 'Customer'} · ${formatDateTime(order.placedAt)}`}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <div className="flex flex-wrap gap-2">
            {canUpdate && !closed ? (
              <Button
                variant="outline"
                size="sm"
                icon={CalendarClock}
                onClick={() => setRescheduling(true)}
                disabled={busy || windows.length === 0}
              >
                Reschedule
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              icon={Download}
              onClick={() => downloadOrderReceipt(order, shopName)}
              disabled={busy}
            >
              Download receipt
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={Printer}
              onClick={() => printOrderReceipt(order, shopName)}
              disabled={busy}
            >
              Print details
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-6 px-6 py-6">
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-md border border-line/70 bg-sand/30 px-4 py-4">
          <div>
            <p className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              Order value
            </p>
            <p className="mt-1 font-display text-3xl leading-none text-ink">
              {formatINR(order.totals?.totalPaise)}
            </p>
            <p className="mt-2 text-[0.7rem] text-muted">
              {formatINR(order.totals?.paidPaise)} paid ·{' '}
              {formatINR(order.totals?.balancePaise)} balance
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone={status.tone} dot>
              {status.label}
            </Badge>
            <Badge tone={payment.tone}>{payment.label}</Badge>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              Customer
            </p>
            <p className="mt-1 text-[0.88rem] text-ink">{order.customer?.name || '—'}</p>
            <p className="mt-0.5 text-[0.76rem] text-muted">
              {order.customer?.phone || 'No phone'}
              {order.customer?.email ? ` · ${order.customer.email}` : ''}
            </p>
            {customerWhatsApp ? (
              <a
                href={customerWhatsApp}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-[0.66rem] font-medium uppercase tracking-[0.13em] text-brand hover:text-ink"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" />
                WhatsApp customer
              </a>
            ) : null}
          </div>
          <div>
            <p className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              {isDelivery ? 'Delivery' : 'Pickup'}
            </p>
            <p className="mt-1 text-[0.88rem] text-ink">
              {(isDelivery ? deliveryDate : pickup)
                ? formatLongDate(isDelivery ? deliveryDate : pickup)
                : 'To be confirmed'}
            </p>
            <p className="mt-0.5 text-[0.76rem] text-muted">
              {isDelivery
                ? order.delivery?.window?.label || 'No delivery window'
                : order.pickup?.window?.label || 'No pickup window'}
            </p>
            {isDelivery ? (
              <>
                {order.delivery?.address ? (
                  <p className="mt-2 text-[0.74rem] leading-relaxed text-muted">
                    {order.delivery.address.line1}
                    {order.delivery.address.line2 ? `, ${order.delivery.address.line2}` : ''}
                    <br />
                    {order.delivery.address.area}
                    {order.delivery.address.landmark
                      ? ` · ${order.delivery.address.landmark}`
                      : ''}
                    <br />
                    {order.delivery.address.city}, {order.delivery.address.state}{' '}
                    {order.delivery.address.pincode}
                  </p>
                ) : null}
                {order.delivery?.eta ? (
                  <p className="mt-1 text-[0.72rem] text-muted">ETA: {order.delivery.eta}</p>
                ) : null}
                {order.delivery?.address?.mapUrl ? (
                  <a
                    href={order.delivery.address.mapUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-[0.66rem] uppercase tracking-[0.13em] text-brand hover:text-ink"
                  >
                    Open Google Maps location
                  </a>
                ) : null}
                {order.delivery?.instructions ? (
                  <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">
                    {order.delivery.instructions}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                {order.pickup?.address || shopAddress ? (
                  <p className="mt-2 text-[0.74rem] leading-relaxed text-muted">
                    Pickup at: {order.pickup?.address || shopAddress}
                  </p>
                ) : null}
                {order.pickup?.instructions ? (
                  <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">
                    {order.pickup.instructions}
                  </p>
                ) : null}
              </>
            )}
          </div>
        </div>

        <section>
          <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-ink">
            Cakes
          </h3>
          <ul className="mt-3 divide-y divide-line/60 border-y border-line/60">
            {(order.items ?? []).map((item) => (
              <li key={item.id} className="py-3.5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[0.86rem] font-medium text-ink">
                      {item.quantity} × {item.name}
                    </p>
                    {optionsLabel(item) ? (
                      <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">
                        {optionsLabel(item)}
                      </p>
                    ) : null}
                  </div>
                  <p className="shrink-0 text-[0.82rem] text-ink">
                    {formatINR(item.totalPaise)}
                  </p>
                </div>
                {item.message || item.notes ? (
                  <div className="mt-2 rounded-sm bg-sand/45 px-3 py-2 text-[0.72rem] leading-relaxed text-ink/80">
                    {item.message ? <p>Cake message: “{item.message}”</p> : null}
                    {item.notes ? <p className={item.message ? 'mt-1' : ''}>Notes: {item.notes}</p> : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-md border border-line/65 px-4 py-3">
            <p className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              Payment history
            </p>
            {(order.payments ?? []).length === 0 ? (
              <p className="mt-2 text-[0.76rem] text-muted">No payment records yet.</p>
            ) : (
              <ul className="mt-2 space-y-2.5">
                {order.payments.map((item) => {
                  const itemStatus = paymentStatusMeta[item.status] ?? {
                    label: item.status?.replaceAll('_', ' ').toLowerCase(),
                    tone: 'neutral',
                  }
                  return (
                    <li key={item.id} className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[0.76rem] text-ink">
                          {item.kind} · {formatINR(item.amountPaise)}
                        </p>
                        <p className="mt-0.5 text-[0.66rem] text-muted">
                          {item.utr ? `UTR ${item.utr}` : item.reference}
                          {item.submittedAt ? ` · ${relativeTime(item.submittedAt)}` : ''}
                        </p>
                      </div>
                      <Badge tone={itemStatus.tone}>{itemStatus.label}</Badge>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="rounded-md border border-line/65 px-4 py-3">
            <p className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              Order summary
            </p>
            <dl className="mt-2 space-y-1.5 text-[0.76rem]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Subtotal</dt>
                <dd className="text-ink">{formatINR(order.totals?.subtotalPaise)}</dd>
              </div>
              {order.coupon ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Coupon {order.coupon.code}</dt>
                  <dd className="text-ink">−{formatINR(order.totals?.discountPaise)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3 border-t border-line/60 pt-1.5">
                <dt className="text-muted">Total</dt>
                <dd className="font-medium text-ink">{formatINR(order.totals?.totalPaise)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Paid</dt>
                <dd className="text-ink">{formatINR(order.totals?.paidPaise)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Balance</dt>
                <dd className="text-ink">{formatINR(order.totals?.balancePaise)}</dd>
              </div>
            </dl>
          </div>
        </div>

        {(order.statusHistory ?? []).length > 0 ? (
          <section>
            <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-ink">
              Status history
            </h3>
            <ol className="mt-3 space-y-3">
              {order.statusHistory.map((entry, index) => (
                <li key={`${entry.status}-${entry.at}-${index}`} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand"
                  />
                  <div>
                    <p className="text-[0.78rem] text-ink">
                      {orderMeta(entry.status).label}
                      <span className="ml-2 text-[0.66rem] text-muted">
                        {relativeTime(entry.at)}
                      </span>
                    </p>
                    {entry.note ? (
                      <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">{entry.note}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {canUpdate && !closed ? (
          <section className="rounded-md border border-line/70 bg-sand/20 px-4 py-4">
            <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-ink">
              Update order
            </h3>
            {actions.length === 0 ? (
              <p className="mt-2 text-[0.76rem] leading-relaxed text-muted">
                {order.status === 'READY' && order.paymentStatus !== 'PAID'
                  ? 'Verify the full balance before completing this order.'
                  : 'There are no next steps available from this status.'}
              </p>
            ) : null}

            <Field
              label="Internal note"
              htmlFor="order-status-note"
              hint="Saved in the order history. Required when cancelling."
              error={error || undefined}
              className="mt-4"
            >
              <Textarea
                id="order-status-note"
                rows={3}
                maxLength={300}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value)
                  if (error) setError('')
                }}
                placeholder="Optional context for the team."
                invalid={Boolean(error)}
                disabled={busy}
              />
            </Field>

            <div className="mt-4 flex flex-wrap gap-2">
              {actions.map((action, index) => (
                <Button
                  key={action.status}
                  variant={index === 0 ? 'brand' : 'outline'}
                  size="sm"
                  loading={submitting === action.status}
                  disabled={busy}
                  onClick={() => changeStatus(action.status)}
                >
                  {action.label}
                </Button>
              ))}
              {canCancel ? (
                <Button
                  variant="outline"
                  size="sm"
                  icon={XCircle}
                  loading={submitting === 'CANCELLED'}
                  disabled={busy}
                  className={cn('border-danger/30 text-danger hover:border-danger hover:bg-danger hover:text-white')}
                  onClick={() => changeStatus('CANCELLED')}
                >
                  Cancel order
                </Button>
              ) : null}
            </div>
          </section>
        ) : closed ? (
          <p className="text-[0.74rem] text-muted">
            This order is closed and can no longer change status.
          </p>
        ) : null}

        {rescheduling ? (
          <RescheduleDialog
            order={order}
            windows={windows}
            onClose={() => setRescheduling(false)}
            onSaved={(message) => {
              setRescheduling(false)
              onUpdated(message)
            }}
          />
        ) : null}
      </div>
    </Dialog>
  )
}
