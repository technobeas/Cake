import { useCallback, useEffect, useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { useConfirm } from '../design-system/components/feedback/ConfirmProvider'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { addDays, formatLongDate, formatShortDate, fromISODate, toISODate } from '../design-system/utilities/dates'
import { cn } from '../design-system/utilities/cn'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const TABS = [
  { value: 'calendar', label: 'Booking calendar', icon: CalendarDays },
  { value: 'windows', label: 'Windows & dates', icon: Clock3 },
  { value: 'policy', label: 'Policy & closed days', icon: Settings2 },
]

const VIEWS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
]

const STATUS_TONES = {
  pending: 'warning',
  confirmed: 'brand',
  completed: 'success',
  cancelled: 'neutral',
}

const STATUS_LABELS = {
  PAYMENT_REVIEW: 'Payment review',
  AWAITING_BALANCE: 'Balance due',
  ON_HOLD: 'On hold',
  CONFIRMED: 'Confirmed',
  PREPARING: 'Preparing',
  READY: 'Ready',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
}

function todayISO() {
  return toISODate(new Date())
}

function toMinutes(value) {
  const [hours, minutes] = String(value || '')
    .split(':')
    .map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  return hours * 60 + minutes
}

function toTimeInput(minute) {
  const value = Math.max(0, Math.min(1439, Number(minute) || 0))
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function shiftAnchor(iso, view, direction) {
  const date = fromISODate(iso) || new Date()
  if (view === 'day') return toISODate(addDays(date, direction))
  if (view === 'week') return toISODate(addDays(date, direction * 7))
  const next = new Date(date)
  next.setDate(1)
  next.setMonth(next.getMonth() + direction)
  return toISODate(next)
}

function rangeLabel(calendar) {
  if (!calendar) return ''
  if (calendar.view === 'day') return formatLongDate(fromISODate(calendar.from))
  const from = fromISODate(calendar.from)
  const to = fromISODate(calendar.to)
  if (!from || !to) return ''
  return `${formatShortDate(from)} – ${formatShortDate(to)} ${to.getFullYear()}`
}

export function AdminPickupPage() {
  const { can } = useAdminAuth()
  const confirm = useConfirm()
  const canManage = can('pickup.manage')

  const [tab, setTab] = useState('calendar')
  const [view, setView] = useState('week')
  const [anchor, setAnchor] = useState(todayISO)
  const [calendar, setCalendar] = useState(null)
  const [windows, setWindows] = useState([])
  const [summary, setSummary] = useState(null)
  const [blocked, setBlocked] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [windowDialog, setWindowDialog] = useState(null)
  const [dateDialog, setDateDialog] = useState('')

  const loadSettings = useCallback(async () => {
    const [windowResult, blockedDates] = await Promise.all([
      adminApi.listPickupWindows(),
      adminApi.listPickupBlockedDates(),
    ])
    setWindows(windowResult?.windows ?? [])
    setSummary(windowResult?.summary ?? null)
    setBlocked(blockedDates)
  }, [])

  const loadCalendar = useCallback(async () => {
    const result = await adminApi.getPickupCalendar({ view, date: anchor })
    setCalendar(result)
  }, [view, anchor])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      await Promise.all([loadSettings(), loadCalendar()])
    } catch (loadError) {
      setError(loadError?.message || 'Pickup availability could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [loadSettings, loadCalendar])

  useEffect(() => {
    load()
  }, [load])

  async function refreshCalendar() {
    try {
      await loadCalendar()
    } catch (refreshError) {
      setError(refreshError?.message || 'The calendar could not be refreshed.')
    }
  }

  function move(direction) {
    setAnchor((current) => shiftAnchor(current, view, direction))
  }

  async function toggleWindow(window) {
    if (!canManage) return
    setBusyId(window.id)
    setError('')
    setFeedback('')
    try {
      const updated = await adminApi.updatePickupWindow(window.id, { isActive: !window.isActive })
      setFeedback(
        updated.isActive
          ? `${updated.label} is open for new bookings again.`
          : `${updated.label} is closed for new bookings. Existing reservations are untouched.`,
      )
      await Promise.all([loadSettings(), refreshCalendar()])
    } catch (toggleError) {
      setError(toggleError?.message || 'That pickup window could not be updated.')
    } finally {
      setBusyId('')
    }
  }

  async function deleteWindow(window) {
    if (!canManage) return
    const confirmed = await confirm({
      title: `Delete “${window.label}”?`,
      description:
        'Past bookings keep their details. If this window already has reservations, close it instead of deleting it.',
      confirmLabel: 'Delete window',
    })
    if (!confirmed) return
    setBusyId(window.id)
    setError('')
    setFeedback('')
    try {
      await adminApi.deletePickupWindow(window.id)
      setFeedback(`${window.label} was deleted.`)
      await load()
    } catch (deleteError) {
      setError(deleteError?.message || 'That pickup window could not be deleted.')
    } finally {
      setBusyId('')
    }
  }

  function handleWindowSaved(saved, created) {
    setWindowDialog(null)
    setFeedback(created ? `${saved.label} is now bookable.` : `${saved.label} was updated.`)
    load()
  }

  function handleDateSaved(date) {
    setDateDialog('')
    setFeedback(`Pickup capacity for ${formatLongDate(fromISODate(date))} was updated.`)
    load()
  }

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Pickup
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Plan the studio’s pickup windows, date-specific capacity and closed days, and read the
            booking calendar the kitchen works from.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={load}>
            Refresh
          </Button>
          {canManage && tab !== 'calendar' ? (
            <Button
              size="sm"
              icon={tab === 'windows' ? Plus : undefined}
              onClick={() => {
                if (tab === 'windows') setWindowDialog({ window: null })
                else setTab('windows')
              }}
            >
              {tab === 'windows' ? 'New window' : 'Manage windows'}
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Pickup updated">
          {feedback}
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="warning" className="mt-6" title="Pickup update failed">
          {error}
        </Notice>
      ) : null}

      <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Pickup sections">
        {TABS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-sm border px-4 text-[0.66rem] font-medium uppercase tracking-[0.15em] transition-colors',
              tab === value
                ? 'border-ink bg-ink text-canvas'
                : 'border-line bg-paper text-ink hover:border-ink',
            )}
          >
            <Icon className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Windows"
          value={`${summary?.active ?? 0}/${summary?.windows ?? windows.length}`}
          hint="Active of total"
        />
        <Stat
          label="Daily caps"
          value={`${summary?.dailyCapacity ?? '∞'} / ${summary?.deliveryDailyCapacity ?? '∞'}`}
          hint="Pickup / delivery"
        />
        <Stat
          label="Unpaid hold"
          value={`${summary?.pickupHoldMinutes ?? 30} min`}
          hint="Slot released after"
        />
        <Stat
          label="Booking horizon"
          value={`${summary?.preparationLeadDays ?? 0}–${summary?.maxAdvanceDays ?? 0} d`}
          hint="Notice to advance limit"
        />
      </dl>

      {loading && !calendar ? (
        <div className="flex min-h-64 items-center justify-center">
          <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Loading the pickup book
          </div>
        </div>
      ) : tab === 'calendar' ? (
        <CalendarPanel
          calendar={calendar}
          view={view}
          canManage={canManage}
          onView={setView}
          onShift={move}
          onToday={() => setAnchor(todayISO())}
          onOpenDate={setDateDialog}
        />
      ) : tab === 'windows' ? (
        <WindowsPanel
          windows={windows}
          canManage={canManage}
          busyId={busyId}
          onCreate={() => setWindowDialog({ window: null })}
          onEdit={(window) => setWindowDialog({ window })}
          onToggle={toggleWindow}
          onDelete={deleteWindow}
        />
      ) : (
        <PolicyPanel
          summary={summary}
          blocked={blocked}
          canManage={canManage}
          onPolicySaved={(policy) => {
            setSummary((current) => ({ ...current, ...policy }))
            setFeedback('Pickup policy updated.')
            load()
          }}
          onBlockedChanged={() => {
            setFeedback('Closed dates updated.')
            load()
          }}
        />
      )}

      {windowDialog ? (
        <PickupWindowDialog
          key={windowDialog.window?.id || 'new-pickup-window'}
          window={windowDialog.window}
          onClose={() => setWindowDialog(null)}
          onSaved={handleWindowSaved}
        />
      ) : null}

      {dateDialog ? (
        <PickupDateDialog
          key={dateDialog}
          date={dateDialog}
          canManage={canManage}
          onClose={() => setDateDialog('')}
          onSaved={handleDateSaved}
        />
      ) : null}
    </Container>
  )
}

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-md border border-line/70 bg-paper px-4 py-4">
      <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">{label}</dt>
      <dd className="mt-2 font-display text-2xl leading-none tabular-nums text-ink">{value}</dd>
      <dd className="mt-2 text-[0.64rem] text-muted">{hint}</dd>
    </div>
  )
}

function CalendarPanel({ calendar, view, canManage, onView, onShift, onToday, onOpenDate }) {
  const days = calendar?.days ?? []
  const compact = view === 'month'

  return (
    <section className="mt-7 rounded-md border border-line/75 bg-paper">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" icon={ChevronLeft} onClick={() => onShift(-1)}>
            <span className="sr-only">Previous</span>
          </Button>
          <Button variant="outline" size="sm" onClick={onToday}>
            Today
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onShift(1)}>
            <ChevronRight className="size-4" aria-hidden="true" />
            <span className="sr-only">Next</span>
          </Button>
          <p className="ml-1 text-[0.8rem] font-medium text-ink">{rangeLabel(calendar)}</p>
        </div>

        <div className="flex items-center gap-1 rounded-sm border border-line bg-canvas p-1">
          {VIEWS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => onView(option.value)}
              aria-pressed={view === option.value}
              className={cn(
                'h-8 rounded-sm px-3 text-[0.62rem] font-medium uppercase tracking-[0.14em] transition-colors',
                view === option.value ? 'bg-ink text-canvas' : 'text-muted hover:text-ink',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {calendar ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line/60 px-4 py-3 text-[0.64rem] text-muted sm:px-5">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" /> Pending payment
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" /> Confirmed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-success" aria-hidden="true" /> Completed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-ink/30" aria-hidden="true" /> Cancelled
          </span>
          <span className="ml-auto tabular-nums">
            {calendar.summary.orders} orders · {calendar.summary.pending} awaiting payment
          </span>
        </div>
      ) : null}

      {days.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Nothing in this range"
          description="Move to another day, week or month to see booked pickups."
        />
      ) : (
        <div
          className={cn(
            'grid gap-px bg-line/60',
            compact ? 'sm:grid-cols-3 lg:grid-cols-7' : view === 'day' ? '' : 'sm:grid-cols-2 lg:grid-cols-7',
          )}
        >
          {days.map((day) => (
            <DayCell
              key={day.date}
              day={day}
              compact={compact}
              canManage={canManage}
              onOpen={() => onOpenDate(day.date)}
            />
          ))}
        </div>
      )}
    </section>
  )
}

function DayCell({ day, compact, canManage, onOpen }) {
  const date = fromISODate(day.date)
  const slots = day.slots.filter((slot) => slot.isOpenOnDate)
  const closed = !day.isWorkingDay || day.isHoliday
  const totalOrders = day.counts.pending + day.counts.confirmed + day.counts.completed + day.counts.cancelled

  return (
    <div
      className={cn(
        'flex flex-col bg-paper p-3.5',
        compact ? 'min-h-[10.5rem]' : 'min-h-[14rem]',
        day.isPast && 'bg-canvas/60',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
            {date ? formatShortDate(date) : day.date}
          </p>
          <p className="mt-0.5 text-[0.72rem] font-medium text-ink">
            {date ? new Intl.DateTimeFormat('en-IN', { weekday: 'long' }).format(date) : ''}
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={onOpen}
            aria-label={`Edit capacity for ${day.date}`}
            className="flex size-7 items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap gap-1">
        {day.isHoliday ? <Badge tone="danger">Closed</Badge> : null}
        {!day.isHoliday && !day.isWorkingDay ? <Badge tone="neutral">Rest day</Badge> : null}
        {day.dayCapacity != null ? (
          <Badge tone="outline">
            {day.dayReserved}/{day.dayCapacity} day
          </Badge>
        ) : null}
      </div>

      <div className="mt-3 space-y-1">
        {closed ? (
          <p className="text-[0.66rem] text-muted">
            {day.isHoliday ? day.holiday?.label || 'Studio holiday' : 'Not a working day'}
          </p>
        ) : slots.length === 0 ? (
          <p className="text-[0.66rem] text-muted">No open windows</p>
        ) : (
          slots.map((slot) => (
            <div
              key={slot.id}
              className="flex items-center justify-between gap-2 rounded-sm bg-canvas px-2 py-1 text-[0.62rem]"
            >
              <span className="truncate text-ink/80">{slot.timeLabel}</span>
              <span
                className={cn(
                  'shrink-0 tabular-nums',
                  slot.left === 0 ? 'text-danger' : slot.left <= 1 ? 'text-warning' : 'text-muted',
                )}
              >
                {slot.reserved}/{slot.capacity}
              </span>
            </div>
          ))
        )}
      </div>

      <div className="mt-auto pt-3">
        {totalOrders === 0 ? (
          <p className="text-[0.62rem] text-muted/80">No pickups</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1">
              {day.counts.pending > 0 ? (
                <Badge tone="warning">{day.counts.pending} pending</Badge>
              ) : null}
              {day.counts.confirmed > 0 ? (
                <Badge tone="brand">{day.counts.confirmed} confirmed</Badge>
              ) : null}
              {day.counts.completed > 0 ? (
                <Badge tone="success">{day.counts.completed} done</Badge>
              ) : null}
              {day.counts.cancelled > 0 ? (
                <Badge tone="neutral">{day.counts.cancelled} cancelled</Badge>
              ) : null}
            </div>

            <ul className="mt-2 space-y-1">
              {day.orders.slice(0, compact ? 2 : 6).map((order) => (
                <li key={order.id} className="flex items-center justify-between gap-2 text-[0.62rem]">
                  <span className="min-w-0 truncate text-muted">
                    {order.pickupTime ? `${order.pickupTime} · ` : ''}
                    {order.customerName}
                  </span>
                  <Badge tone={STATUS_TONES[order.statusGroup]} className="shrink-0">
                    {STATUS_LABELS[order.status] ?? order.status}
                  </Badge>
                </li>
              ))}
              {day.orders.length > (compact ? 2 : 6) ? (
                <li className="text-[0.6rem] text-muted">
                  +{day.orders.length - (compact ? 2 : 6)} more
                </li>
              ) : null}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

function WindowsPanel({ windows, canManage, busyId, onCreate, onEdit, onToggle, onDelete }) {
  if (windows.length === 0) {
    return (
      <div className="mt-7 rounded-md border border-line/75 bg-paper">
        <EmptyState
          icon={Clock3}
          title="No pickup windows yet"
          description="Add the time ranges customers can collect their cakes in, with a capacity for each."
          action={
            canManage ? (
              <Button icon={Plus} onClick={onCreate}>
                Add the first window
              </Button>
            ) : null
          }
        />
      </div>
    )
  }

  return (
    <section className="mt-7 grid gap-3 xl:grid-cols-2">
      {windows.map((window) => (
        <article key={window.id} className="rounded-md border border-line/75 bg-paper p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={window.isActive ? 'success' : 'neutral'} dot>
                  {window.isActive ? 'Bookable' : 'Closed'}
                </Badge>
                <span className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">
                  {window.capacity} pickup · {window.deliveryEnabled ? `${window.deliveryCapacity} delivery` : 'no delivery'}
                </span>
              </div>
              <p className="mt-3 font-display text-2xl leading-none text-ink">{window.label}</p>
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-[0.78rem] text-muted">
                <Clock3 className="size-3.5" aria-hidden="true" />
                {window.timeLabel}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {canManage ? (
                <Toggle
                  checked={window.isActive}
                  onChange={() => onToggle(window)}
                  label={`${window.isActive ? 'Close' : 'Open'} ${window.label}`}
                  disabled={busyId === window.id}
                />
              ) : null}
            </div>
          </div>

          {canManage ? (
            <div className="mt-5 flex flex-wrap gap-2 border-t border-line/60 pt-4">
              <Button
                variant="outline"
                size="sm"
                icon={Pencil}
                onClick={() => onEdit(window)}
                disabled={busyId === window.id}
              >
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={Trash2}
                onClick={() => onDelete(window)}
                disabled={busyId === window.id}
              >
                Delete
              </Button>
            </div>
          ) : null}
        </article>
      ))}
    </section>
  )
}

function PolicyPanel({ summary, blocked, canManage, onPolicySaved, onBlockedChanged }) {
  const [form, setForm] = useState({
    pickupHoldMinutes: String(summary?.pickupHoldMinutes ?? 30),
    pickupDailyCapacity:
      summary?.dailyCapacity == null ? '' : String(summary.dailyCapacity),
    deliveryDailyCapacity:
      summary?.deliveryDailyCapacity == null ? '' : String(summary.deliveryDailyCapacity),
  })
  const [saving, setSaving] = useState(false)
  const [blockDate, setBlockDate] = useState('')
  const [blockLabel, setBlockLabel] = useState('')
  const [blocking, setBlocking] = useState(false)
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    setForm({
      pickupHoldMinutes: String(summary?.pickupHoldMinutes ?? 30),
      pickupDailyCapacity:
        summary?.dailyCapacity == null ? '' : String(summary.dailyCapacity),
      deliveryDailyCapacity:
        summary?.deliveryDailyCapacity == null ? '' : String(summary.deliveryDailyCapacity),
    })
  }, [summary?.pickupHoldMinutes, summary?.dailyCapacity, summary?.deliveryDailyCapacity])

  async function savePolicy(event) {
    event.preventDefault()
    setSaving(true)
    setLocalError('')
    try {
      const policy = await adminApi.updatePickupPolicy({
        pickupHoldMinutes: Number(form.pickupHoldMinutes),
        pickupDailyCapacity:
          form.pickupDailyCapacity.trim() === '' ? null : Number(form.pickupDailyCapacity),
        deliveryDailyCapacity:
          form.deliveryDailyCapacity.trim() === '' ? null : Number(form.deliveryDailyCapacity),
      })
      onPolicySaved(policy)
    } catch (saveError) {
      setLocalError(saveError?.message || 'The pickup policy could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function addBlockedDate(event) {
    event.preventDefault()
    if (!blockDate) return
    setBlocking(true)
    setLocalError('')
    try {
      await adminApi.addPickupBlockedDate({ date: blockDate, label: blockLabel.trim() })
      setBlockDate('')
      setBlockLabel('')
      onBlockedChanged()
    } catch (blockError) {
      setLocalError(blockError?.message || 'That date could not be blocked.')
    } finally {
      setBlocking(false)
    }
  }

  async function removeBlocked(entry) {
    setLocalError('')
    try {
      await adminApi.removePickupBlockedDate(entry.id)
      onBlockedChanged()
    } catch (removeError) {
      setLocalError(removeError?.message || 'That closed date could not be reopened.')
    }
  }

  const upcoming = blocked.slice(0, 24)

  return (
    <div className="mt-7 grid gap-4 xl:grid-cols-2">
      <form onSubmit={savePolicy} className="rounded-md border border-line/75 bg-paper p-5">
        <h2 className="font-display text-xl text-ink">Reservation policy</h2>
        <p className="mt-1.5 text-[0.78rem] leading-relaxed text-muted">
          Unpaid orders hold their pickup slot for a limited time. The hold starts at checkout, is
          renewed when payment proof is submitted, and releases the slot automatically when it
          expires.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field
            label="Hold minutes"
            htmlFor="pickup-hold"
            hint="5–1440 minutes before an unpaid slot is released."
          >
            <Input
              id="pickup-hold"
              type="number"
              min="5"
              max="1440"
              step="5"
              value={form.pickupHoldMinutes}
              onChange={(event) =>
                setForm((current) => ({ ...current, pickupHoldMinutes: event.target.value }))
              }
              disabled={!canManage || saving}
            />
          </Field>
          <Field
            label="Daily pickup capacity"
            htmlFor="pickup-daily-capacity"
            hint="Blank for no day-level ceiling."
          >
            <Input
              id="pickup-daily-capacity"
              type="number"
              min="1"
              max="500"
              placeholder="No cap"
              value={form.pickupDailyCapacity}
              onChange={(event) =>
                setForm((current) => ({ ...current, pickupDailyCapacity: event.target.value }))
              }
              disabled={!canManage || saving}
            />
          </Field>
          <Field
            label="Daily delivery capacity"
            htmlFor="delivery-daily-capacity"
            hint="Limits delivery orders per day across every window."
          >
            <Input
              id="delivery-daily-capacity"
              type="number"
              min="1"
              max="500"
              placeholder="No cap"
              value={form.deliveryDailyCapacity}
              onChange={(event) =>
                setForm((current) => ({ ...current, deliveryDailyCapacity: event.target.value }))
              }
              disabled={!canManage || saving}
            />
          </Field>
        </div>

        <div className="mt-4 rounded-sm border border-line/60 bg-canvas px-3.5 py-3 text-[0.7rem] leading-relaxed text-muted">
          Preparation notice is {summary?.preparationLeadDays ?? 0} days and customers can book up
          to {summary?.maxAdvanceDays ?? 0} days ahead. Both are managed in{' '}
          <a
            href="/admin/settings"
            className="text-ink underline decoration-brand/40 underline-offset-4 hover:text-brand"
          >
            bakery settings
          </a>
          .
        </div>

        {localError ? (
          <p role="alert" className="mt-4 text-[0.75rem] text-danger">
            {localError}
          </p>
        ) : null}

        {canManage ? (
          <Button type="submit" className="mt-5" loading={saving}>
            Save policy
          </Button>
        ) : null}
      </form>

      <section className="rounded-md border border-line/75 bg-paper p-5">
        <h2 className="font-display text-xl text-ink">Closed days</h2>
        <p className="mt-1.5 text-[0.78rem] leading-relaxed text-muted">
          Holidays and blocked dates remove every pickup window for that date — including custom
          cake pickups.
        </p>

        {canManage ? (
          <form onSubmit={addBlockedDate} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Field label="Date" htmlFor="blocked-date">
              <Input
                id="blocked-date"
                type="date"
                value={blockDate}
                min={todayISO()}
                onChange={(event) => setBlockDate(event.target.value)}
                required
              />
            </Field>
            <Field label="Label" htmlFor="blocked-label" optional>
              <Input
                id="blocked-label"
                value={blockLabel}
                placeholder="Diwali"
                maxLength={80}
                onChange={(event) => setBlockLabel(event.target.value)}
              />
            </Field>
            <div className="flex items-end">
              <Button type="submit" icon={Lock} loading={blocking}>
                Block
              </Button>
            </div>
          </form>
        ) : null}

        {upcoming.length === 0 ? (
          <p className="mt-5 rounded-sm border border-dashed border-line bg-canvas px-4 py-6 text-center text-[0.75rem] text-muted">
            No closed dates scheduled.
          </p>
        ) : (
          <ul className="mt-5 divide-y divide-line/60">
            {upcoming.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-[0.78rem] font-medium text-ink">
                    {formatLongDate(fromISODate(entry.date))}
                  </p>
                  <p className="text-[0.64rem] text-muted">{entry.label || 'Studio closed'}</p>
                </div>
                {canManage ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeBlocked(entry)}
                    aria-label={`Reopen ${entry.date}`}
                  >
                    Reopen
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function PickupWindowDialog({ window, onClose, onSaved }) {
  const [form, setForm] = useState({
    label: window?.label ?? '',
    start: window ? toTimeInput(window.startMinute) : '10:00',
    end: window ? toTimeInput(window.endMinute) : '12:00',
    capacity: String(window?.capacity ?? 4),
    isActive: window?.isActive ?? true,
    deliveryCapacity: String(window?.deliveryCapacity ?? 2),
    deliveryEnabled: window?.deliveryEnabled ?? true,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const startMinute = toMinutes(form.start)
  const endMinute = toMinutes(form.end)
  const timeError =
    startMinute != null && endMinute != null && startMinute >= endMinute
      ? 'The window must start before it ends.'
      : ''

  async function submit(event) {
    event.preventDefault()
    if (timeError) return
    setSaving(true)
    setError('')
    try {
      const payload = {
        label: form.label.trim(),
        startMinute,
        endMinute,
        capacity: Number(form.capacity),
        isActive: form.isActive,
        deliveryCapacity: Number(form.deliveryCapacity),
        deliveryEnabled: form.deliveryEnabled,
      }
      const saved = window
        ? await adminApi.updatePickupWindow(window.id, payload)
        : await adminApi.createPickupWindow(payload)
      onSaved(saved, !window)
    } catch (saveError) {
      setError(saveError?.message || 'That pickup window could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={window ? 'Edit pickup window' : 'New pickup window'}
      description="This window repeats on every working day until a date-specific override closes it."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="pickup-window-form" loading={saving} disabled={Boolean(timeError)}>
            {window ? 'Save window' : 'Create window'}
          </Button>
        </div>
      }
    >
      <form id="pickup-window-form" onSubmit={submit} className="grid gap-4 px-6 py-5">
        <Field label="Name" htmlFor="pickup-window-label" required hint="Shown on the storefront and kitchen ticket.">
          <Input
            id="pickup-window-label"
            value={form.label}
            onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))}
            placeholder="Morning"
            maxLength={40}
            required
            autoFocus
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts" htmlFor="pickup-window-start" required>
            <Input
              id="pickup-window-start"
              type="time"
              value={form.start}
              onChange={(event) => setForm((current) => ({ ...current, start: event.target.value }))}
              required
            />
          </Field>
          <Field label="Ends" htmlFor="pickup-window-end" required error={timeError}>
            <Input
              id="pickup-window-end"
              type="time"
              value={form.end}
              onChange={(event) => setForm((current) => ({ ...current, end: event.target.value }))}
              required
            />
          </Field>
        </div>

        <Field label="Slots per day" htmlFor="pickup-window-capacity" required hint="Orders, including paid ones, that can collect in this window.">
          <Input
            id="pickup-window-capacity"
            type="number"
            min="1"
            max="200"
            value={form.capacity}
            onChange={(event) =>
              setForm((current) => ({ ...current, capacity: event.target.value }))
            }
            required
          />
        </Field>

        <Field
          label="Delivery slots per day"
          htmlFor="pickup-window-delivery-capacity"
          required
          hint="Delivery keeps its own capacity, separate from pickup."
        >
          <Input
            id="pickup-window-delivery-capacity"
            type="number"
            min="0"
            max="200"
            value={form.deliveryCapacity}
            onChange={(event) =>
              setForm((current) => ({ ...current, deliveryCapacity: event.target.value }))
            }
            required
            disabled={!form.deliveryEnabled}
          />
        </Field>

        <label className="flex items-center justify-between gap-4 rounded-sm border border-line/70 bg-canvas px-4 py-3">
          <span>
            <span className="block text-[0.7rem] font-medium uppercase tracking-[0.14em] text-ink">
              Offer delivery
            </span>
            <span className="mt-1 block text-[0.72rem] text-muted">
              Deliveries in this window switch off without closing pickup.
            </span>
          </span>
          <Toggle
            checked={form.deliveryEnabled}
            onChange={(next) => setForm((current) => ({ ...current, deliveryEnabled: next }))}
            label="Offer delivery"
          />
        </label>

        <label className="flex items-center justify-between gap-4 rounded-sm border border-line/70 bg-canvas px-4 py-3">
          <span>
            <span className="block text-[0.7rem] font-medium uppercase tracking-[0.14em] text-ink">
              Bookable
            </span>
            <span className="mt-1 block text-[0.72rem] text-muted">
              Close the window without deleting its history.
            </span>
          </span>
          <Toggle
            checked={form.isActive}
            onChange={(next) => setForm((current) => ({ ...current, isActive: next }))}
            label="Bookable"
          />
        </label>

        {error ? (
          <Notice tone="warning" title="Could not save">
            {error}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  )
}

function PickupDateDialog({ date, canManage, onClose, onSaved }) {
  const [day, setDay] = useState(null)
  const [rows, setRows] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.getPickupDate(date)
      setDay(result)
      const next = {}
      for (const window of result?.windows ?? []) {
        next[window.id] = {
          capacity: window.overrideCapacity == null ? '' : String(window.overrideCapacity),
          isActive: window.overrideIsActive ?? window.isActive,
        }
      }
      setRows(next)
    } catch (loadError) {
      setError(loadError?.message || 'That date could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [date])

  useEffect(() => {
    load()
  }, [load])

  async function save() {
    if (!day) return
    setSaving(true)
    setError('')
    try {
      const slots = day.windows.map((window) => {
        const row = rows[window.id] ?? { capacity: '', isActive: window.isActive }
        return {
          windowId: window.id,
          capacity: String(row.capacity).trim() === '' ? null : Number(row.capacity),
          // A window closed in the weekly template stays closed regardless of
          // this date, so do not write a redundant override for it.
          isActive: window.isActive ? Boolean(row.isActive) : true,
        }
      })
      await adminApi.savePickupDate(date, slots)
      onSaved(date)
    } catch (saveError) {
      setError(saveError?.message || 'The date could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const heading = date ? formatLongDate(fromISODate(date)) : ''

  return (
    <Dialog
      open
      onClose={onClose}
      title={heading}
      description="Date-specific capacity replaces the recurring window for this day only. Closing a slot stops new bookings but leaves existing orders alone."
      size="lg"
      footer={
        canManage ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[0.66rem] text-muted">
              {day?.dayCapacity != null
                ? `${day.dayReserved} of ${day.dayCapacity} day slots reserved`
                : `${day?.dayReserved ?? 0} slots reserved`}
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={save} loading={saving} disabled={!day || day.isPast}>
                Save this date
              </Button>
            </div>
          </div>
        ) : null
      }
    >
      {loading ? (
        <div className="flex min-h-40 items-center justify-center">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
        </div>
      ) : !day ? (
        <div className="px-6 py-6">
          <Notice tone="warning">{error || 'That date could not be loaded.'}</Notice>
        </div>
      ) : (
        <div className="px-6 py-5">
          <div className="flex flex-wrap items-center gap-2">
            {day.isPast ? <Badge tone="neutral">Past date</Badge> : null}
            {day.isHoliday ? <Badge tone="danger">Closed · {day.holiday?.label || 'Holiday'}</Badge> : null}
            {!day.isHoliday && !day.isWorkingDay ? <Badge tone="neutral">Rest day</Badge> : null}
            {day.dayCapacity != null ? (
              <Badge tone="outline">
                Day capacity {day.dayReserved}/{day.dayCapacity}
              </Badge>
            ) : null}
          </div>

          {day.windows.length === 0 ? (
            <p className="mt-5 rounded-sm border border-dashed border-line px-4 py-6 text-center text-[0.75rem] text-muted">
              Add a pickup window first, then set capacity for this date.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-line/60">
              {day.windows.map((window) => {
                const row = rows[window.id] ?? { capacity: '', isActive: window.isActive }
                const nextCapacity =
                  String(row.capacity).trim() === '' ? window.capacity : Number(row.capacity)
                const overbooked = nextCapacity < window.reserved
                const globallyClosed = !window.isActive
                return (
                  <li key={window.id} className="grid gap-3 py-3.5 sm:grid-cols-[1fr_9rem_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="text-[0.8rem] font-medium text-ink">{window.label}</p>
                      <p className="mt-0.5 inline-flex items-center gap-1.5 text-[0.68rem] text-muted">
                        <Clock3 className="size-3" aria-hidden="true" />
                        {window.timeLabel} · {window.reserved} reserved · {window.left} left
                        {window.capacityOverridden ? ' · custom capacity' : ''}
                      </p>
                      {overbooked ? (
                        <p className="mt-1 text-[0.64rem] text-danger">
                          Capacity is below the {window.reserved} reservations already taken.
                        </p>
                      ) : null}
                    </div>

                    <Field label="Capacity" htmlFor={`capacity-${window.id}`} className="sm:mt-0">
                      <Input
                        id={`capacity-${window.id}`}
                        type="number"
                        min="1"
                        max="200"
                        placeholder={String(window.capacity)}
                        value={row.capacity}
                        onChange={(event) =>
                          setRows((current) => ({
                            ...current,
                            [window.id]: { ...row, capacity: event.target.value },
                          }))
                        }
                        disabled={!canManage || day.isPast}
                      />
                    </Field>

                    <div className="flex items-center gap-2 sm:justify-end">
                      <Toggle
                        checked={row.isActive}
                        onChange={(next) =>
                          setRows((current) => ({
                            ...current,
                            [window.id]: { ...row, isActive: next },
                          }))
                        }
                        label={`${window.label} open on ${date}`}
                        disabled={!canManage || day.isPast || globallyClosed}
                      />
                      <span className="text-[0.62rem] text-muted">
                        {globallyClosed ? 'Window closed' : row.isActive ? 'Open' : 'Closed'}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {error ? (
            <Notice tone="warning" className="mt-4">
              {error}
            </Notice>
          ) : null}

          <p className="mt-4 rounded-sm border border-line/60 bg-canvas px-3.5 py-3 text-[0.68rem] leading-relaxed text-muted">
            To close the whole day — a holiday, for example — use{' '}
            <span className="text-ink">Policy &amp; closed days</span>. Closing a single window here
            only affects this date.
          </p>
        </div>
      )}
    </Dialog>
  )
}
