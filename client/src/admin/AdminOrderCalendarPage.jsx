import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, RefreshCw } from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { formatINR } from '../design-system/utilities/money'
import { addDays, formatLongDate, fromISODate, toISODate } from '../design-system/utilities/dates'
import { cn } from '../design-system/utilities/cn'
import { adminApi } from './lib/adminApi'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const STATUS_META = {
  PAYMENT_REVIEW: { label: 'Payment review', tone: 'warning' },
  CONFIRMED: { label: 'Confirmed', tone: 'info' },
  PREPARING: { label: 'Preparing', tone: 'brand' },
  READY: { label: 'Ready', tone: 'success' },
  AWAITING_BALANCE: { label: 'Balance due', tone: 'warning' },
  ON_HOLD: { label: 'On hold', tone: 'outline' },
  COMPLETED: { label: 'Completed', tone: 'success' },
}

function monthBounds(anchor) {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
  const gridStart = addDays(first, -first.getDay())
  const gridEnd = addDays(last, 6 - last.getDay())
  return {
    first,
    last,
    gridStart,
    gridEnd,
    from: toISODate(gridStart),
    to: toISODate(gridEnd),
  }
}

function monthLabel(date) {
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(date)
}

export function AdminOrderCalendarPage() {
  const navigate = useNavigate()
  const [anchor, setAnchor] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [orders, setOrders] = useState([])
  const [customRequests, setCustomRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const [detail, setDetail] = useState(null)
  const [customDetail, setCustomDetail] = useState(null)

  const bounds = useMemo(() => monthBounds(anchor), [anchor])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.getOrderCalendar({ from: bounds.from, to: bounds.to })
      setOrders(result.orders ?? [])
      setCustomRequests(result.customRequests ?? [])
    } catch (loadError) {
      setError(loadError?.message || 'The order calendar could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [bounds.from, bounds.to])

  useEffect(() => {
    load()
  }, [load])

  const byDate = useMemo(() => {
    const map = new Map()
    for (const order of orders) {
      const key = order.scheduleDate ?? order.pickup?.date ?? order.delivery?.date
      if (!key) continue
      const list = map.get(key) ?? []
      list.push(order)
      map.set(key, list)
    }
    return map
  }, [orders])

  const customByDate = useMemo(() => {
    const map = new Map()
    for (const request of customRequests) {
      const key = request.scheduleDate
      if (!key) continue
      const list = map.get(key) ?? []
      list.push(request)
      map.set(key, list)
    }
    return map
  }, [customRequests])

  const cells = useMemo(() => {
    const list = []
    for (let index = 0; index < 42; index += 1) {
      const date = addDays(bounds.gridStart, index)
      const iso = toISODate(date)
      list.push({
        date,
        iso,
        inMonth: date.getMonth() === anchor.getMonth(),
        isToday: iso === toISODate(new Date()),
        orders: byDate.get(iso) ?? [],
        customRequests: customByDate.get(iso) ?? [],
      })
    }
    return list
  }, [anchor, bounds.gridStart, byDate, customByDate])

  const selectedOrders = selectedDate ? byDate.get(selectedDate) ?? [] : []
  const selectedCustom = selectedDate ? customByDate.get(selectedDate) ?? [] : []
  const scheduledCount = orders.length + customRequests.length

  function moveMonth(direction) {
    setAnchor((current) => new Date(current.getFullYear(), current.getMonth() + direction, 1))
    setSelectedDate('')
  }

  return (
    <div className="pb-16">
      <Container className="pt-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <Eyebrow rule>Studio planning</Eyebrow>
            <h1 className="mt-4 font-display text-4xl text-ink sm:text-5xl">Order calendar</h1>
            <p className="mt-3 max-w-2xl text-[0.86rem] leading-relaxed text-muted">
              Every pickup and delivery in one month view. Select a day to see its cakes, balances
              and handoff times.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" icon={ChevronLeft} onClick={() => moveMonth(-1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={CalendarDays}
              onClick={() => {
                const now = new Date()
                setAnchor(new Date(now.getFullYear(), now.getMonth(), 1))
                setSelectedDate(toISODate(now))
              }}
            >
              Today
            </Button>
            <Button variant="outline" size="sm" onClick={() => moveMonth(1)}>
              Next
            </Button>
            <Button variant="ghost" size="sm" icon={RefreshCw} onClick={load} loading={loading}>
              Refresh
            </Button>
          </div>
        </div>

        {error ? (
          <Notice tone="warning" className="mt-6">
            {error}
          </Notice>
        ) : null}

        <div className="mt-7 rounded-md border border-line/70 bg-paper">
          <div className="flex items-center justify-between border-b border-line/60 px-4 py-3.5 sm:px-5">
            <div>
              <p className="font-display text-2xl text-ink">{monthLabel(anchor)}</p>
              <p className="mt-0.5 text-[0.68rem] uppercase tracking-[0.14em] text-muted">
                {scheduledCount} scheduled {scheduledCount === 1 ? 'cake' : 'cakes'}
                {customRequests.length > 0 ? ` · ${customRequests.length} custom` : ''}
              </p>
            </div>
            {loading ? (
              <span className="flex items-center gap-2 text-[0.66rem] uppercase tracking-[0.16em] text-muted">
                <Loader2 className="size-3.5 animate-spin text-brand" /> Loading
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-7 border-b border-line/50 bg-sand/25 text-center">
            {WEEKDAYS.map((day) => (
              <span
                key={day}
                className="py-2 text-[0.58rem] font-medium uppercase tracking-[0.14em] text-muted"
              >
                {day}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {cells.map((cell) => {
              const selected = selectedDate === cell.iso
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(selected ? '' : cell.iso)}
                  className={cn(
                    'min-h-[5.5rem] border-b border-r border-line/40 p-1.5 text-left align-top transition-colors sm:min-h-[7rem] sm:p-2',
                    !cell.inMonth && 'bg-sand/15 text-muted/60',
                    selected && 'bg-brand/[0.06] ring-1 ring-inset ring-brand/40',
                    'hover:bg-sand/25 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-6 items-center justify-center rounded-full text-[0.68rem] tabular-nums',
                      cell.isToday ? 'bg-ink text-canvas' : 'text-ink/80',
                    )}
                  >
                    {cell.date.getDate()}
                  </span>
                  <span className="mt-1 flex flex-col gap-1">
                    {cell.orders.slice(0, 2).map((order) => (
                      <span
                        key={order.id}
                        className={cn(
                          'truncate rounded-sm px-1.5 py-0.5 text-[0.56rem] leading-tight',
                          order.status === 'READY'
                            ? 'bg-success/15 text-success'
                            : order.status === 'COMPLETED'
                              ? 'bg-sand text-muted'
                              : 'bg-brand/10 text-brand',
                        )}
                      >
                        {order.customer?.name?.split(' ')[0] || order.code}
                        <span className="hidden sm:inline"> · {order.code.slice(-4)}</span>
                      </span>
                    ))}
                    {cell.customRequests.slice(0, 2).map((request) => (
                      <span
                        key={request.id}
                        className="truncate rounded-sm bg-champagne/30 px-1.5 py-0.5 text-[0.56rem] leading-tight text-ink"
                      >
                        ✦ {request.customer?.name?.split(' ')[0] || request.code}
                        <span className="hidden sm:inline"> · custom</span>
                      </span>
                    ))}
                    {(() => {
                      const shownOrders = Math.min(cell.orders.length, 2)
                      const shownCustom = Math.min(cell.customRequests.length, 2)
                      const hidden =
                        cell.orders.length + cell.customRequests.length - shownOrders - shownCustom
                      return hidden > 0 ? (
                        <span className="px-1.5 text-[0.56rem] text-muted">+{hidden} more</span>
                      ) : null
                    })()}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {selectedDate ? (
          <section className="mt-5 rounded-md border border-line/70 bg-paper p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display text-2xl text-ink">
                  {formatLongDate(fromISODate(selectedDate))}
                </p>
                <p className="mt-1 text-[0.7rem] uppercase tracking-[0.14em] text-muted">
                  {selectedOrders.length} {selectedOrders.length === 1 ? 'order' : 'orders'}
                  {selectedCustom.length
                    ? ` · ${selectedCustom.length} custom ${selectedCustom.length === 1 ? 'brief' : 'briefs'}`
                    : ''}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setSelectedDate('')}>
                Close
              </Button>
            </div>

            {selectedOrders.length === 0 && selectedCustom.length === 0 ? (
              <EmptyState
                compact
                icon={CalendarDays}
                title="No handoffs on this day"
                description="The kitchen and counter are clear for this date."
              />
            ) : (
              <ul className="mt-4 divide-y divide-line/60">
                {selectedCustom.map((request) => (
                  <li
                    key={request.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[0.82rem] font-medium text-ink">
                        {request.code} · {request.customer?.name || 'Custom cake'}
                      </p>
                      <p className="mt-0.5 text-[0.7rem] text-muted">
                        Custom cake · {request.occasion} · {request.servings} guests ·{' '}
                        {formatINR(request.budgetMinPaise)}–{formatINR(request.budgetMaxPaise)}
                        {request.pickupDate
                          ? ` · pickup ${formatLongDate(fromISODate(request.pickupDate))}${
                              request.pickupWindow ? ` ${request.pickupWindow}` : ''
                            }`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="champagne">Custom brief</Badge>
                      <Button size="sm" variant="ghost" onClick={() => setCustomDetail(request)}>
                        Details
                      </Button>
                    </div>
                  </li>
                ))}
                {selectedOrders.map((order) => {
                  const meta = STATUS_META[order.status] ?? STATUS_META.CONFIRMED
                  return (
                    <li
                      key={order.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[0.82rem] font-medium text-ink">
                          {order.code} · {order.customer.name}
                        </p>
                        <p className="mt-0.5 text-[0.7rem] text-muted">
                          {order.fulfilment === 'DELIVERY' ? 'Delivery' : 'Pickup'}
                          {order.pickup?.window?.label
                            ? ` · ${order.pickup.window.label}`
                            : order.delivery?.window?.label
                              ? ` · ${order.delivery.window.label}`
                              : ''}{' '}
                          · {order.items.reduce((sum, item) => sum + item.quantity, 0)} items ·{' '}
                          {formatINR(order.totals.totalPaise)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <Button size="sm" variant="ghost" onClick={() => setDetail(order)}>
                          Details
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        ) : null}
      </Container>

      <Dialog
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `Order ${detail.code}` : 'Order'}
        description={detail ? `${detail.customer.name} · ${detail.customer.phone}` : ''}
        size="md"
        footer={
          detail ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setDetail(null)}>
                Close
              </Button>
              <Button
                onClick={() => navigate(`/admin/orders?q=${encodeURIComponent(detail.code)}`)}
              >
                Open in order book
              </Button>
            </div>
          ) : null
        }
      >
        {detail ? (
          <div className="space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap gap-2">
              <Badge tone={(STATUS_META[detail.status] ?? STATUS_META.CONFIRMED).tone}>
                {(STATUS_META[detail.status] ?? STATUS_META.CONFIRMED).label}
              </Badge>
              <Badge tone={detail.totals.balancePaise > 0 ? 'warning' : 'success'}>
                {detail.totals.balancePaise > 0
                  ? `${formatINR(detail.totals.balancePaise)} balance`
                  : 'Paid in full'}
              </Badge>
              <Badge tone="outline">
                {detail.fulfilment === 'DELIVERY' ? 'Delivery' : 'Pickup'}
              </Badge>
            </div>

            <div>
              <h3 className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-muted">
                Cakes
              </h3>
              <ul className="mt-2 divide-y divide-line/50">
                {detail.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3 py-2 text-[0.78rem]">
                    <span className="min-w-0 text-ink">
                      {item.quantity} × {item.name}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">
                      {formatINR(item.totalPaise)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-sm bg-sand/30 p-4 text-[0.78rem] leading-relaxed text-muted">
              <p className="font-medium text-ink">
                {detail.fulfilment === 'DELIVERY'
                  ? 'Deliver to'
                  : detail.pickup?.window?.label
                    ? detail.pickup.window.label
                    : 'Studio pickup'}
              </p>
              <p className="mt-1">
                {detail.fulfilment === 'DELIVERY'
                  ? [
                      detail.delivery?.address?.line1,
                      detail.delivery?.address?.area,
                      detail.delivery?.address?.city,
                      detail.delivery?.address?.pincode,
                    ]
                      .filter(Boolean)
                      .join(', ')
                  : detail.pickup?.date
                    ? formatLongDate(fromISODate(detail.pickup.date))
                    : 'Date to be confirmed'}
              </p>
              {detail.notes ? <p className="mt-2 italic">Note: {detail.notes}</p> : null}
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(customDetail)}
        onClose={() => setCustomDetail(null)}
        title={customDetail ? `Custom cake ${customDetail.code}` : 'Custom cake'}
        description={
          customDetail
            ? `${customDetail.customer?.name || 'Customer'}${
                customDetail.customer?.phone ? ` · ${customDetail.customer.phone}` : ''
              }`
            : ''
        }
        size="md"
        footer={
          customDetail ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setCustomDetail(null)}>
                Close
              </Button>
              <Button onClick={() => navigate('/admin/custom-requests')}>
                Open custom requests
              </Button>
            </div>
          ) : null
        }
      >
        {customDetail ? (
          <div className="space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap gap-2">
              <Badge tone="champagne">Custom cake</Badge>
              <Badge tone="outline">{customDetail.status.replaceAll('_', ' ').toLowerCase()}</Badge>
              <Badge tone="neutral">{customDetail.occasion}</Badge>
            </div>

            <dl className="grid gap-x-5 gap-y-2 text-[0.78rem] sm:grid-cols-2">
              <div>
                <dt className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Event date</dt>
                <dd className="mt-0.5 text-ink">
                  {formatLongDate(fromISODate(customDetail.scheduleDate))}
                </dd>
              </div>
              <div>
                <dt className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Guests</dt>
                <dd className="mt-0.5 text-ink">{customDetail.servings}</dd>
              </div>
              <div>
                <dt className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Size & tiers</dt>
                <dd className="mt-0.5 text-ink">
                  {customDetail.size} · {customDetail.shape} · {customDetail.tiers}{' '}
                  {Number(customDetail.tiers) === 1 ? 'tier' : 'tiers'}
                </dd>
              </div>
              <div>
                <dt className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Flavour & theme</dt>
                <dd className="mt-0.5 text-ink">
                  {customDetail.flavour} · {customDetail.theme}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Budget</dt>
                <dd className="mt-0.5 text-ink">
                  {formatINR(customDetail.budgetMinPaise)} – {formatINR(customDetail.budgetMaxPaise)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Pickup</dt>
                <dd className="mt-0.5 text-ink">
                  {customDetail.pickupDate
                    ? `${formatLongDate(fromISODate(customDetail.pickupDate))}${
                        customDetail.pickupWindow ? ` · ${customDetail.pickupWindow}` : ''
                      }`
                    : 'To be confirmed'}
                </dd>
              </div>
              {customDetail.message ? (
                <div className="sm:col-span-2">
                  <dt className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">On the cake</dt>
                  <dd className="mt-0.5 italic text-ink">“{customDetail.message}”</dd>
                </div>
              ) : null}
              {customDetail.description ? (
                <div className="sm:col-span-2">
                  <dt className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">The brief</dt>
                  <dd className="mt-0.5 whitespace-pre-line text-ink/85">
                    {customDetail.description}
                  </dd>
                </div>
              ) : null}
              {customDetail.dietary ? (
                <div className="sm:col-span-2">
                  <dt className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Dietary notes</dt>
                  <dd className="mt-0.5 text-ink/85">{customDetail.dietary}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}
      </Dialog>
    </div>
  )
}
