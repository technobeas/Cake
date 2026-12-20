import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  Inbox,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Field } from '../design-system/components/forms/Field'
import { Textarea } from '../design-system/components/forms/Textarea'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { formatLongDate, fromISODate, relativeTime } from '../design-system/utilities/dates'
import { formatINR } from '../design-system/utilities/money'
import { orderStatusMeta } from '../storefront/lib/status'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const PAGE_SIZE = 20

const TABS = [
  { value: 'AWAITING_VERIFICATION', label: 'Awaiting review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
]

const PAYMENT_STATUS = {
  AWAITING_VERIFICATION: { label: 'Awaiting review', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  PENDING: { label: 'Not submitted', tone: 'outline' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
}

const PAYMENT_KIND = {
  ADVANCE: 'Advance payment',
  BALANCE: 'Balance payment',
  FULL: 'Full payment',
}

const summaryCopy = {
  AWAITING_VERIFICATION: {
    emptyTitle: 'The review queue is clear',
    emptyDescription: 'New UPI proofs submitted from the storefront will appear here.',
    countLabel: 'awaiting your review',
  },
  APPROVED: {
    emptyTitle: 'No approved payments yet',
    emptyDescription: 'Payments you approve will stay here as a record for your team.',
    countLabel: 'approved',
  },
  REJECTED: {
    emptyTitle: 'No rejected payments',
    emptyDescription: 'Proofs returned to customers will appear here with your review note.',
    countLabel: 'rejected',
  },
}

function paymentStatusMeta(status) {
  return PAYMENT_STATUS[status] ?? {
    label: status?.replaceAll('_', ' ').toLowerCase() || 'Unknown',
    tone: 'neutral',
  }
}

function orderStatusLabel(status) {
  return (
    orderStatusMeta[status]?.label ||
    status?.replaceAll('_', ' ').toLowerCase() ||
    'Order status unavailable'
  )
}

function submittedLabel(value) {
  if (!value) return 'Not submitted'
  return `Submitted ${relativeTime(value)}`
}

function parsePickupDate(value) {
  if (!value) return null
  const calendarDate = String(value).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(calendarDate)) return null
  return fromISODate(calendarDate)
}

function fulfilmentSchedule(order) {
  const isDelivery = order.fulfilment === 'DELIVERY'
  const date = parsePickupDate(isDelivery ? order.deliveryDate : order.pickupDate)

  return {
    isDelivery,
    date,
    label: isDelivery ? 'Delivery' : 'Pickup',
    window: isDelivery ? order.deliveryWindow : null,
  }
}

export function AdminPaymentsPage() {
  const { can } = useAdminAuth()

  if (!can('payments.view')) {
    return (
      <Container>
        <Notice tone="warning" title="Payment access is limited">
          Your role does not include payment review. Ask the bakery owner if you need access.
        </Notice>
      </Container>
    )
  }

  return <PaymentsWorkspace />
}

function PaymentsWorkspace() {
  const [status, setStatus] = useState('AWAITING_VERIFICATION')
  const [history, setHistory] = useState(false)
  const [page, setPage] = useState(1)
  const [payments, setPayments] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [selected, setSelected] = useState(null)

  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setLoading(true)
      setError('')
      try {
        const result = await adminApi.listPayments({ status, history, page, limit: PAGE_SIZE })
        setPayments(result.payments)
        setMeta(result.meta)
      } catch (nextError) {
        if (nextError.status !== 401) {
          setError(nextError.message || 'We could not load the payment queue.')
        }
      } finally {
        if (!quiet) setLoading(false)
      }
    },
    [status, history, page],
  )

  useEffect(() => {
    load()
  }, [load])

  function changeStatus(nextStatus) {
    setStatus(nextStatus)
    setPage(1)
    setFeedback(null)
  }

  function changeHistory(nextHistory) {
    setHistory(nextHistory)
    setPage(1)
    setFeedback(null)
  }

  function handleReviewed(message) {
    setSelected(null)
    setFeedback(message)
    load()
  }

  const copy = summaryCopy[status]
  const pending = status === 'AWAITING_VERIFICATION'

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Payment review
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Check each UPI reference against the order, then approve the advance or return it with
            a clear note. Approvals are recorded in the order ledger.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          icon={RefreshCw}
          loading={loading}
          onClick={() => load()}
        >
          Refresh
        </Button>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title={feedback.title}>
          {feedback.body}
        </Notice>
      ) : null}

      <div className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-line/75">
        <div role="tablist" aria-label="Payment review status" className="flex flex-wrap gap-1">
          {TABS.map((tab) => {
            const active = tab.value === status
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => changeStatus(tab.value)}
                className={cn(
                  'relative px-3.5 pb-3 pt-2 text-[0.66rem] font-medium uppercase tracking-[0.16em] transition-colors sm:px-5',
                  active ? 'text-brand' : 'text-muted hover:text-ink',
                )}
              >
                {tab.label}
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0 h-0.5 bg-brand"
                  />
                ) : null}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 pb-3">
          <label className="flex cursor-pointer items-center gap-2 text-[0.66rem] text-muted">
            <input
              type="checkbox"
              checked={history}
              onChange={(event) => changeHistory(event.target.checked)}
              className="size-3.5 accent-[var(--color-brand)]"
            />
            Older completed
          </label>
          <p className="text-[0.68rem] uppercase tracking-[0.15em] text-muted">
            {meta ? (
              <>
                <span className="text-ink">{meta.total}</span> {copy.countLabel}
              </>
            ) : (
              'Loading queue'
            )}
          </p>
        </div>
      </div>

      {error ? (
        <div className="mt-6">
          <Notice tone="warning" title="The payment queue is unavailable">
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
            Loading payments
          </div>
        </div>
      ) : !error && payments.length === 0 ? (
        <div className="mt-6 rounded-md border border-line/75 bg-paper">
          <EmptyState
            icon={pending ? CheckCircle2 : Inbox}
            title={copy.emptyTitle}
            description={copy.emptyDescription}
            action={
              pending ? (
                <Button variant="outline" size="sm" icon={RefreshCw} onClick={() => load()}>
                  Check again
                </Button>
              ) : null
            }
          />
        </div>
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {payments.map((payment) => (
              <PaymentCard
                key={payment.id}
                payment={payment}
                pending={pending}
                onOpen={() => setSelected(payment)}
              />
            ))}
          </ul>

          {meta && meta.pages > 1 ? (
            <nav
              aria-label="Payment queue pages"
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

      <ReviewPaymentDialog
        key={selected?.id || 'empty'}
        payment={selected}
        onClose={() => setSelected(null)}
        onReviewed={handleReviewed}
      />
    </Container>
  )
}

function PaymentCard({ payment, pending, onOpen }) {
  const paymentMeta = paymentStatusMeta(payment.status)
  const order = payment.order ?? {}
  const schedule = fulfilmentSchedule(order)

  return (
    <li className="overflow-hidden rounded-md border border-line/75 bg-paper">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={paymentMeta.tone} dot>
                {paymentMeta.label}
              </Badge>
              <Badge tone="outline">{PAYMENT_KIND[payment.kind] || payment.kind}</Badge>
            </div>
            <p className="mt-3 font-display text-[2rem] leading-none tracking-[-0.02em] text-ink">
              {formatINR(payment.amountPaise)}
            </p>
            <p className="mt-2 text-[0.7rem] uppercase tracking-[0.14em] text-muted">
              {submittedLabel(payment.submittedAt)}
            </p>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-[0.6rem] font-medium uppercase tracking-[0.17em] text-muted">
              Customer
            </p>
            <p className="mt-1 text-[0.9rem] font-medium text-ink">
              {order.customerName || 'Customer name unavailable'}
            </p>
            <p className="mt-0.5 text-[0.75rem] text-muted">{order.customerPhone || '—'}</p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 border-t border-line/55 pt-5 sm:grid-cols-4">
          <div>
            <dt className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              Order
            </dt>
            <dd className="mt-1 text-[0.8rem] font-medium text-ink">{order.code || '—'}</dd>
          </div>
          <div>
            <dt className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              UTR reference
            </dt>
            <dd className="mt-1 break-all text-[0.8rem] font-medium tracking-wide text-ink">
              {payment.utr || 'Not provided'}
            </dd>
          </div>
          <div>
            <dt className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              {schedule.label}
            </dt>
            <dd className="mt-1 text-[0.8rem] text-ink">
              {schedule.date ? formatLongDate(schedule.date) : 'To be confirmed'}
              {schedule.window ? (
                <span className="block text-[0.68rem] text-muted">{schedule.window}</span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              Order total
            </dt>
            <dd className="mt-1 text-[0.8rem] text-ink">
              {formatINR(order.totalPaise)}
              <span className="block text-[0.68rem] text-muted">
                {formatINR(order.paidPaise)} paid · {formatINR(order.balancePaise)} due
              </span>
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line/55 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={orderStatusMeta[order.status]?.tone || 'neutral'}>
              Order: {orderStatusLabel(order.status)}
            </Badge>
            {payment.proofUrl ? (
              <a
                href={payment.proofUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[0.66rem] font-medium uppercase tracking-[0.13em] text-muted transition-colors hover:text-brand"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                View proof
              </a>
            ) : (
              <span className="text-[0.66rem] uppercase tracking-[0.13em] text-muted/75">
                No proof image
              </span>
            )}
          </div>

          <Button variant={pending ? 'brand' : 'outline'} size="sm" onClick={onOpen}>
            {pending ? 'Review payment' : 'View details'}
          </Button>
        </div>

        {payment.note ? (
          <p className="mt-4 border-l-2 border-line pl-3 text-[0.75rem] leading-relaxed text-muted">
            <span className="font-medium uppercase tracking-[0.12em] text-ink/70">Review note </span>
            {payment.note}
          </p>
        ) : null}
      </div>
    </li>
  )
}

function ReviewPaymentDialog({ payment, onClose, onReviewed }) {
  const [note, setNote] = useState('')
  const [action, setAction] = useState(null)
  const [error, setError] = useState('')

  if (!payment) {
    return <Dialog open={false} onClose={onClose} />
  }

  const order = payment.order ?? {}
  const paymentMeta = paymentStatusMeta(payment.status)
  const isPending = payment.status === 'AWAITING_VERIFICATION'
  const schedule = fulfilmentSchedule(order)
  const busy = Boolean(action)

  async function review(nextAction) {
    const trimmed = note.trim()

    if (nextAction === 'reject' && trimmed.length < 3) {
      setError('Add a short reason so the team knows why this proof was returned.')
      return
    }

    setError('')
    setAction(nextAction)

    try {
      if (nextAction === 'approve') {
        await adminApi.approvePayment(payment.id, trimmed || undefined)
        onReviewed({
          title: 'Payment approved',
          body: `${formatINR(payment.amountPaise)} for ${order.code} is now recorded. The order ledger has been updated.`,
        })
      } else {
        await adminApi.rejectPayment(payment.id, trimmed)
        onReviewed({
          title: 'Payment returned',
          body: `The proof for ${order.code} was rejected and your note was saved.`,
        })
      }
    } catch (nextError) {
      setError(nextError.message || 'We could not update this payment. Please try again.')
      setAction(null)
    }
  }

  return (
    <Dialog
      open
      onClose={busy ? () => {} : onClose}
      title={isPending ? 'Review payment proof' : 'Payment details'}
      description={`${order.code || 'Order'} · ${order.customerName || 'Customer'}`}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Close
          </Button>
          {isPending ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                size="sm"
                icon={XCircle}
                loading={action === 'reject'}
                disabled={busy}
                onClick={() => review('reject')}
              >
                Reject with note
              </Button>
              <Button
                variant="brand"
                size="sm"
                icon={ShieldCheck}
                loading={action === 'approve'}
                disabled={busy}
                onClick={() => review('approve')}
              >
                Approve payment
              </Button>
            </div>
          ) : null}
        </div>
      }
    >
      <div className="space-y-5 px-6 py-6">
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-line/70 bg-sand/30 px-4 py-4">
          <div>
            <p className="text-[0.58rem] font-medium uppercase tracking-[0.17em] text-muted">
              Amount submitted
            </p>
            <p className="mt-1 font-display text-3xl leading-none text-ink">
              {formatINR(payment.amountPaise)}
            </p>
            <p className="mt-2 text-[0.7rem] text-muted">
              {PAYMENT_KIND[payment.kind] || payment.kind} · {submittedLabel(payment.submittedAt)}
            </p>
          </div>
          <Badge tone={paymentMeta.tone} dot>
            {paymentMeta.label}
          </Badge>
        </div>

        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              UTR reference
            </dt>
            <dd className="mt-1 break-all text-[0.9rem] font-medium tracking-wide text-ink">
              {payment.utr || 'Not provided'}
            </dd>
          </div>
          <div>
            <dt className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              Payment reference
            </dt>
            <dd className="mt-1 text-[0.9rem] text-ink">{payment.reference || '—'}</dd>
          </div>
          <div>
            <dt className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              Order total
            </dt>
            <dd className="mt-1 text-[0.9rem] text-ink">
              {formatINR(order.totalPaise)}
              <span className="block text-[0.72rem] text-muted">
                {formatINR(order.paidPaise)} already paid · {formatINR(order.balancePaise)} balance
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              {schedule.label} date
            </dt>
            <dd className="mt-1 text-[0.9rem] text-ink">
              {schedule.date ? formatLongDate(schedule.date) : 'To be confirmed'}
              {schedule.window ? (
                <span className="block text-[0.72rem] text-muted">{schedule.window}</span>
              ) : null}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line/60 px-4 py-3">
          <div>
            <p className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
              Customer
            </p>
            <p className="mt-1 text-[0.82rem] text-ink">
              {order.customerName || 'Name unavailable'}
              {order.customerPhone ? ` · ${order.customerPhone}` : ''}
            </p>
          </div>
          {payment.proofUrl ? (
            <a
              href={payment.proofUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[0.65rem] font-medium uppercase tracking-[0.13em] text-brand underline decoration-brand/35 underline-offset-4"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              Open proof
            </a>
          ) : (
            <span className="text-[0.65rem] uppercase tracking-[0.13em] text-muted/75">
              No proof image attached
            </span>
          )}
        </div>

        {isPending ? (
          <>
            <Notice tone="warning" title="Check before you approve">
              Confirm the UTR in your bank or UPI app matches this amount. Approval records the
              payment in the ledger and advances the order.
            </Notice>

            <Field
              label="Review note"
              htmlFor="review-note"
              optional={false}
              hint="Required when rejecting. Saved on the payment record."
              error={error || undefined}
            >
              <Textarea
                id="review-note"
                value={note}
                onChange={(event) => {
                  setNote(event.target.value)
                  if (error) setError('')
                }}
                placeholder="e.g. UTR matched in the bank statement, or amount differs from the advance due."
                maxLength={300}
                invalid={Boolean(error)}
                disabled={busy}
              />
            </Field>
            <p className="-mt-2 text-right text-[0.65rem] text-muted">{note.length}/300</p>
          </>
        ) : (
          <>
            {payment.reviewedAt ? (
              <p className="flex items-center gap-2 text-[0.72rem] text-muted">
                <Clock3 className="size-3.5" aria-hidden="true" />
                Reviewed {relativeTime(payment.reviewedAt)}
              </p>
            ) : null}
            {payment.note ? (
              <div className="rounded-md border border-line/60 bg-sand/25 px-4 py-3">
                <p className="text-[0.58rem] font-medium uppercase tracking-[0.16em] text-muted">
                  Review note
                </p>
                <p className="mt-1.5 text-[0.82rem] leading-relaxed text-ink">{payment.note}</p>
              </div>
            ) : null}
          </>
        )}
      </div>
    </Dialog>
  )
}
