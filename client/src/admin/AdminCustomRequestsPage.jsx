import { useCallback, useEffect, useState } from 'react'
import {
  CakeSlice,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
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
import {
  addDays,
  formatLongDate,
  fromISODate,
  relativeTime,
  toISODate,
} from '../design-system/utilities/dates'
import { formatINR } from '../design-system/utilities/money'
import { assetUrl } from '../storefront/lib/api'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const PAGE_SIZE = 20

const STATUS_META = {
  NEW: { label: 'New request', tone: 'warning' },
  UNDER_REVIEW: { label: 'Under review', tone: 'info' },
  INFO_REQUESTED: { label: 'Info requested', tone: 'warning' },
  QUOTATION_PREPARED: { label: 'Quotation prepared', tone: 'info' },
  QUOTE_SENT: { label: 'Quote sent', tone: 'info' },
  REVISION_REQUESTED: { label: 'Revision requested', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  CONVERTED: { label: 'Converted', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
}

const STATUS_OPTIONS = Object.entries(STATUS_META)
const EMPTY_FILTERS = { q: '', status: '' }

function statusMeta(status) {
  return (
    STATUS_META[status] ?? {
      label: status?.replaceAll('_', ' ').toLowerCase() || 'Unknown',
      tone: 'neutral',
    }
  )
}

function formatDateTime(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}

function rupees(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`
}

function nextActions(request) {
  const actions = []
  if (
    ['NEW', 'INFO_REQUESTED', 'QUOTATION_PREPARED', 'REVISION_REQUESTED'].includes(request.status)
  ) {
    actions.push({ status: 'UNDER_REVIEW', label: 'Mark under review' })
  }
  if (['NEW', 'UNDER_REVIEW'].includes(request.status)) {
    actions.push({ status: 'INFO_REQUESTED', label: 'Request more information' })
  }
  if (!['REJECTED', 'CONVERTED', 'CANCELLED'].includes(request.status)) {
    actions.push({ status: 'REJECTED', label: 'Reject request' })
    actions.push({ status: 'CANCELLED', label: 'Cancel request' })
  }
  return actions
}

export function AdminCustomRequestsPage() {
  const { can } = useAdminAuth()
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [draft, setDraft] = useState(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [requests, setRequests] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [selected, setSelected] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listCustomRequests({ ...filters, page, limit: PAGE_SIZE })
      setRequests(result.requests)
      setMeta(result.meta)
    } catch (loadError) {
      setError(loadError?.message || 'The custom cake queue could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [filters, page])

  useEffect(() => {
    load()
  }, [load])

  function applyFilters(event) {
    event.preventDefault()
    setPage(1)
    setFeedback('')
    setFilters({ q: draft.q.trim(), status: draft.status })
  }

  function clearFilters() {
    setDraft(EMPTY_FILTERS)
    setFilters(EMPTY_FILTERS)
    setPage(1)
    setFeedback('')
  }

  function handleUpdated(updated, message) {
    setSelected(updated)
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
            Custom cakes
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Review every bespoke brief, send versioned quotations, and convert approved designs
            into pickup orders.
          </p>
        </div>

        <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={() => load()}>
          Refresh
        </Button>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Custom cake request updated">
          {feedback}
        </Notice>
      ) : null}

      <form
        onSubmit={applyFilters}
        className="mt-8 rounded-md border border-line/75 bg-paper p-4 sm:p-5"
      >
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_15rem_auto] md:items-end">
          <Field label="Search" htmlFor="custom-request-search">
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                id="custom-request-search"
                type="search"
                value={draft.q}
                onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
                placeholder="Request code, customer or phone"
                className="pl-10"
              />
            </span>
          </Field>

          <Field label="Status" htmlFor="custom-request-status">
            <Select
              id="custom-request-status"
              value={draft.status}
              onChange={(event) =>
                setDraft((current) => ({ ...current, status: event.target.value }))
              }
            >
              <option value="">All request statuses</option>
              {STATUS_OPTIONS.map(([value, item]) => (
                <option key={value} value={value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>

          <div className="flex gap-2">
            <Button type="submit" size="sm">
              Apply
            </Button>
            {activeFilterCount > 0 ? (
              <Button type="button" size="sm" variant="ghost" onClick={clearFilters}>
                Clear
              </Button>
            ) : null}
          </div>
        </div>
      </form>

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-3">
        <p className="text-[0.68rem] uppercase tracking-[0.16em] text-muted">
          {meta ? (
            <>
              <span className="text-ink">{meta.total}</span>{' '}
              {meta.total === 1 ? 'request' : 'requests'}
              {activeFilterCount > 0 ? ' matching' : ''}
            </>
          ) : (
            'Loading requests'
          )}
        </p>
        <Button to="/admin/orders" size="sm" variant="link">
          Open order book
        </Button>
      </div>

      {error ? (
        <div className="mt-6">
          <Notice tone="warning" title="The custom cake queue is unavailable">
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
            Loading requests
          </div>
        </div>
      ) : !error && requests.length === 0 ? (
        <div className="mt-6 rounded-md border border-line/75 bg-paper">
          <EmptyState
            icon={CakeSlice}
            title={activeFilterCount > 0 ? 'No requests match these filters' : 'No custom cakes yet'}
            description={
              activeFilterCount > 0
                ? 'Try a different status or clear the search.'
                : 'New briefs from the custom atelier will appear here.'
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
            {requests.map((request) => (
              <RequestCard key={request.id} request={request} onOpen={() => setSelected(request)} />
            ))}
          </ul>

          {meta && meta.pages > 1 ? (
            <nav
              aria-label="Custom cake request pages"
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

      {selected ? (
        <RequestDialog
          key={selected.id}
          request={selected}
          canQuote={can('custom_cakes.quote')}
          onClose={() => setSelected(null)}
          onUpdated={handleUpdated}
        />
      ) : null}
    </Container>
  )
}

function RequestCard({ request, onOpen }) {
  const meta = statusMeta(request.status)
  const quote = request.quotation

  return (
    <li className="rounded-md border border-line/75 bg-paper">
      <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={meta.tone} dot>
              {meta.label}
            </Badge>
            {quote ? (
              <Badge tone="champagne">
                v{quote.version} · {formatINR(quote.totalPaise)}
              </Badge>
            ) : (
              <span className="text-[0.64rem] uppercase tracking-[0.13em] text-muted">
                No quotation
              </span>
            )}
            <span className="text-[0.64rem] uppercase tracking-[0.13em] text-muted">
              {request.images?.length || 0} refs
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="font-display text-[1.55rem] leading-none text-ink">{request.code}</p>
            <p className="text-[0.72rem] text-muted">
              Received {formatDateTime(request.createdAt)}
            </p>
          </div>

          <p className="mt-2 text-[0.84rem] text-ink">
            {request.customer?.name || 'Customer'} · {request.occasion || 'Custom cake'}
            <span className="text-muted">
              {request.customer?.phone ? ` · ${request.customer.phone}` : ''}
            </span>
          </p>
        </div>

        <dl className="grid grid-cols-3 gap-4 border-t border-line/55 pt-4 lg:w-[28rem] lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div>
            <dt className="text-[0.55rem] font-medium uppercase tracking-[0.15em] text-muted">
              Event
            </dt>
            <dd className="mt-1 text-[0.76rem] text-ink">
              {request.eventDate ? formatLongDate(fromISODate(request.eventDate)) : '—'}
            </dd>
            <dd className="mt-0.5 text-[0.62rem] text-muted">{request.servings || 0} servings</dd>
          </div>
          <div>
            <dt className="text-[0.55rem] font-medium uppercase tracking-[0.15em] text-muted">
              Pickup
            </dt>
            <dd className="mt-1 text-[0.76rem] text-ink">
              {request.pickup?.date ? formatLongDate(fromISODate(request.pickup.date)) : '—'}
            </dd>
            <dd className="mt-0.5 text-[0.62rem] text-muted">{request.pickup?.window || '—'}</dd>
          </div>
          <div>
            <dt className="text-[0.55rem] font-medium uppercase tracking-[0.15em] text-muted">
              Budget
            </dt>
            <dd className="mt-1 text-[0.76rem] tabular-nums text-ink">
              {request.budget?.minPaise != null
                ? `${rupees(request.budget.minPaise / 100)} – ${rupees(
                    request.budget.maxPaise / 100,
                  )}`
                : '—'}
            </dd>
            <dd className="mt-0.5 text-[0.62rem] text-muted">
              {quote ? formatINR(quote.totalPaise) : 'Not quoted'}
            </dd>
          </div>
        </dl>

        <div className="flex shrink-0 items-center gap-2 lg:pl-4">
          <Button variant="outline" size="sm" onClick={onOpen}>
            Manage
          </Button>
        </div>
      </div>
    </li>
  )
}

function RequestDialog({ request, canQuote, onClose, onUpdated }) {
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState('')
  const [statusBusy, setStatusBusy] = useState('')
  const [draftBusy, setDraftBusy] = useState(false)
  const [convertChoice, setConvertChoice] = useState('ADVANCE')
  const [converting, setConverting] = useState(false)
  const [conversion, setConversion] = useState(null)

  const meta = statusMeta(request.status)
  const quotation = request.quotation
  const quotations = request.quotations ?? []
  const approvedQuote = quotations.find((quote) => quote.status === 'APPROVED')
  const actions = canQuote ? nextActions(request) : []
  const closed = ['CONVERTED', 'REJECTED', 'CANCELLED'].includes(request.status)
  const canBuildQuote = canQuote && !closed && request.status !== 'APPROVED'
  const canConvert =
    canQuote && request.status === 'APPROVED' && Boolean(approvedQuote) && !request.order

  async function changeStatus(status) {
    if (['INFO_REQUESTED', 'REJECTED', 'CANCELLED'].includes(status) && note.trim().length < 3) {
      setNoteError('Add a short note before making this change.')
      return
    }

    setNoteError('')
    setStatusBusy(status)
    try {
      const updated = await adminApi.updateCustomRequestStatus(request.code, status, note.trim())
      setNote('')
      onUpdated(updated, `${request.code} is now ${statusMeta(status).label.toLowerCase()}.`)
    } catch (error) {
      setNoteError(error?.message || 'We could not update this request.')
    } finally {
      setStatusBusy('')
    }
  }

  async function sendDraft() {
    if (!quotation || quotation.status !== 'DRAFT') return
    setDraftBusy(true)
    try {
      const updated = await adminApi.sendCustomQuotation(request.code, quotation.id)
      onUpdated(updated, `Quotation v${quotation.version} sent to the customer.`)
    } catch (error) {
      setNoteError(error?.message || 'We could not send that quotation.')
    } finally {
      setDraftBusy(false)
    }
  }

  async function convert() {
    setConverting(true)
    setNoteError('')
    try {
      const result = await adminApi.convertCustomRequest(request.code, convertChoice)
      setConversion(result)
      onUpdated(
        result.request,
        `Order ${result.order.code} created from ${request.code}.`,
      )
    } catch (error) {
      setNoteError(error?.message || 'We could not convert this request.')
    } finally {
      setConverting(false)
    }
  }

  return (
    <Dialog
      open
      size="lg"
      onClose={converting ? () => {} : onClose}
      title={`${request.code} · ${request.occasion || 'Custom cake'}`}
      description={`${request.customer?.name || 'Customer'} · received ${formatDateTime(
        request.createdAt,
      )}`}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={converting}>
            Close
          </Button>
          <div className="flex flex-wrap gap-2">
            {canConvert ? (
              <>
                <Select
                  aria-label="Payment choice"
                  value={convertChoice}
                  onChange={(event) => setConvertChoice(event.target.value)}
                  className="w-auto min-w-[10rem]"
                >
                  <option value="ADVANCE">Advance payment</option>
                  <option value="FULL">Full payment</option>
                </Select>
                <Button size="sm" onClick={convert} loading={converting}>
                  Convert to order
                </Button>
              </>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="space-y-6 p-5 sm:p-6">
        {conversion ? (
          <Notice tone="success" title={`Order ${conversion.order.code} created`}>
            The approved quotation is frozen, pickup capacity is reserved, and the customer can now
            pay{' '}
            {conversion.payment?.kind === 'FULL' ? 'the full amount' : 'the advance'}{' '}
            {formatINR(conversion.payment?.amountPaise || 0)}. {conversion.payment?.upiUri
              ? 'The UPI payment request is ready in the order ledger.'
              : 'Add a UPI ID to the shop before sharing payment details.'}
          </Notice>
        ) : null}

        {request.order ? (
          <Notice tone="success" title={`Converted to order ${request.order.code}`}>
            This request is now an order. Continue fulfilment and payment review in the order book.
          </Notice>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Summary label="Status" value={meta.label} />
          <Summary
            label="Event"
            value={request.eventDate ? formatLongDate(fromISODate(request.eventDate)) : '—'}
          />
          <Summary
            label="Pickup"
            value={
              request.pickup?.date
                ? `${formatLongDate(fromISODate(request.pickup.date))} · ${
                    request.pickup.window || ''
                  }`
                : '—'
            }
          />
          <Summary
            label="Budget"
            value={
              request.budget?.minPaise != null
                ? `${rupees(request.budget.minPaise / 100)} – ${rupees(
                    request.budget.maxPaise / 100,
                  )}`
                : '—'
            }
          />
        </div>

        <section>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[0.6rem] uppercase tracking-[0.16em] text-muted">Customer</p>
              <p className="mt-1 text-[0.9rem] text-ink">{request.customer?.name || 'Customer'}</p>
              <p className="mt-0.5 text-[0.74rem] text-muted">
                {request.customer?.phone || 'No phone'}
                {request.customer?.email ? ` · ${request.customer.email}` : ''}
              </p>
            </div>
            {request.customer?.phone ? (
              <Button
                href={`https://wa.me/91${request.customer.phone}`}
                target="_blank"
                rel="noreferrer"
                variant="outline"
                size="sm"
                icon={MessageCircle}
              >
                WhatsApp
              </Button>
            ) : null}
          </div>
        </section>

        <section className="rounded-md border border-line/70 p-4">
          <p className="text-[0.6rem] uppercase tracking-[0.16em] text-muted">The brief</p>
          <dl className="mt-3 grid gap-x-5 gap-y-3 sm:grid-cols-2">
            {[
              ['Size & shape', [request.size, request.shape].filter(Boolean).join(' · ')],
              ['Flavour', [request.flavour, request.egg].filter(Boolean).join(' · ')],
              ['Theme', request.theme],
              ['Palette', request.colours?.join(', ')],
              ['Servings', request.servings ? `${request.servings} servings` : null],
              ['Tiers', request.tiers],
              ['Message', request.message],
              ['Pickup window', request.pickup?.window],
            ]
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">{label}</dt>
                  <dd className="mt-0.5 text-[0.76rem] leading-relaxed text-ink">{value}</dd>
                </div>
              ))}
          </dl>

          {request.description ? (
            <div className="mt-4 border-t border-line/60 pt-3">
              <p className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">The story</p>
              <p className="mt-1 whitespace-pre-line text-[0.76rem] leading-relaxed text-ink/80">
                {request.description}
              </p>
            </div>
          ) : null}

          {request.dietary ? (
            <div className="mt-3">
              <p className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">Dietary</p>
              <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">{request.dietary}</p>
            </div>
          ) : null}

          {request.notes ? (
            <div className="mt-3">
              <p className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">
                Customer notes
              </p>
              <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">{request.notes}</p>
            </div>
          ) : null}

          {request.revisionNote ? (
            <div className="mt-3">
              <p className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">
                Revision request
              </p>
              <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">
                {request.revisionNote}
              </p>
            </div>
          ) : null}

          {request.adminNote ? (
            <div className="mt-3">
              <p className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">Studio note</p>
              <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">{request.adminNote}</p>
            </div>
          ) : null}

          {request.images?.length ? (
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line/60 pt-4">
              {request.images.map((image, index) => (
                <a
                  key={image.id}
                  href={assetUrl(image.url)}
                  target="_blank"
                  rel="noreferrer"
                  className="overflow-hidden rounded-sm border border-line"
                >
                  <img
                    src={assetUrl(image.url)}
                    alt={image.alt || `Reference ${index + 1}`}
                    className="aspect-square w-full object-cover"
                  />
                </a>
              ))}
            </div>
          ) : null}
        </section>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-xl text-ink">Quotation</h3>
            {quotation?.status === 'DRAFT' && canQuote ? (
              <Button size="sm" icon={Send} loading={draftBusy} onClick={sendDraft}>
                Send draft v{quotation.version}
              </Button>
            ) : null}
          </div>

          {quotation ? (
            <div className="mt-3 rounded-md border border-brand/25 bg-sand/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[0.58rem] uppercase tracking-[0.15em] text-brand">
                    Version {quotation.version} · {String(quotation.status).toLowerCase()}
                  </p>
                  <p className="mt-1 font-display text-2xl text-ink">
                    {formatINR(quotation.totalPaise)}
                  </p>
                </div>
                <div className="text-right text-[0.68rem] text-muted">
                  <p>Advance {formatINR(quotation.advancePaise)}</p>
                  <p className="mt-1">
                    Valid until {formatLongDate(new Date(quotation.validUntil))}
                  </p>
                </div>
              </div>

              <ul className="mt-3 divide-y divide-line/50">
                {quotation.items?.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-4 py-2 text-[0.74rem]"
                  >
                    <span className="text-ink/85">{item.label}</span>
                    <span className="tabular-nums text-ink">{formatINR(item.amountPaise)}</span>
                  </li>
                ))}
              </ul>

              {quotation.notes ? (
                <p className="mt-3 border-t border-line/60 pt-3 text-[0.7rem] leading-relaxed text-muted">
                  {quotation.notes}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-[0.76rem] text-muted">
              No quotation yet. Build the first version below.
            </p>
          )}

          {quotations.length > 1 ? (
            <div className="mt-3 rounded-md border border-line/60 px-3 py-2">
              <p className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">
                Version history
              </p>
              <ul className="mt-1 divide-y divide-line/45">
                {quotations.map((version) => (
                  <li
                    key={version.id}
                    className="flex items-center justify-between gap-3 py-1.5 text-[0.68rem]"
                  >
                    <span className="text-ink">
                      v{version.version} · {String(version.status).toLowerCase()}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-muted">
                        {formatLongDate(new Date(version.issuedAt))}
                      </span>
                      <span className="tabular-nums text-ink">
                        {formatINR(version.totalPaise)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        {canBuildQuote ? (
          <QuotationBuilder
            key={`${request.id}-${quotation?.version ?? 0}-${quotation?.status ?? 'none'}`}
            request={request}
            onUpdated={onUpdated}
          />
        ) : null}

        <section className="rounded-md border border-line/70 p-4">
          <p className="text-[0.6rem] uppercase tracking-[0.16em] text-muted">Request timeline</p>
          <ol className="mt-3 space-y-2.5">
            {(request.events ?? []).map((event) => (
              <li key={event.id} className="flex gap-3 text-[0.72rem]">
                <span className="mt-1 size-1.5 shrink-0 rounded-full bg-brand" />
                <div className="min-w-0">
                  <p className="text-ink">
                    {statusMeta(event.status).label}
                    <span className="ml-2 text-muted">{relativeTime(event.at)}</span>
                  </p>
                  {event.note ? <p className="mt-0.5 text-muted">{event.note}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </section>

        {canQuote && actions.length > 0 ? (
          <section className="rounded-md border border-line/70 p-4">
            <p className="text-[0.6rem] uppercase tracking-[0.16em] text-muted">Update request</p>
            <Field
              label="Internal note"
              htmlFor="custom-request-note"
              optional
              hint="Required when requesting information, rejecting or cancelling."
              error={noteError}
              className="mt-3"
            >
              <Textarea
                id="custom-request-note"
                rows={2}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value)
                  if (noteError) setNoteError('')
                }}
              />
            </Field>
            <div className="mt-3 flex flex-wrap gap-2">
              {actions.map((action) => (
                <Button
                  key={action.status}
                  variant={action.status === 'REJECTED' || action.status === 'CANCELLED' ? 'ghost' : 'outline'}
                  size="sm"
                  onClick={() => changeStatus(action.status)}
                  loading={statusBusy === action.status}
                  disabled={Boolean(statusBusy)}
                  icon={
                    action.status === 'INFO_REQUESTED'
                      ? FileText
                      : action.status === 'REJECTED' || action.status === 'CANCELLED'
                        ? XCircle
                        : Check
                  }
                >
                  {action.label}
                </Button>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </Dialog>
  )
}

function Summary({ label, value }) {
  return (
    <div className="rounded-md border border-line/60 bg-sand/20 px-3 py-2.5">
      <p className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="mt-1 text-[0.72rem] leading-snug text-ink">{value}</p>
    </div>
  )
}

function quotationItemRows(request) {
  const source = request.quotation
  if (source?.items?.length) {
    return source.items.map((item) => ({
      label: item.label,
      amount: String(item.amountPaise / 100),
    }))
  }
  return [{ label: 'Cake base', amount: '' }]
}


function QuotationBuilder({ request, onUpdated }) {
  const [items, setItems] = useState(() => quotationItemRows(request))
  const advancePercent =
    request.quotation?.totalPaise > 0
      ? Math.round((request.quotation.advancePaise / request.quotation.totalPaise) * 100)
      : 30
  const [percent, setPercent] = useState(String(advancePercent))
  const [validUntil, setValidUntil] = useState(() =>
    request.quotation?.validUntil
      ? request.quotation.validUntil.slice(0, 10)
      : toISODate(addDays(new Date(), 7)),
  )
  const [notes, setNotes] = useState(request.quotation?.notes ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState('')

  const totalRupees = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const totalPaise = Math.round(totalRupees * 100)
  const advancePaise = Math.round((totalPaise * (Number(percent) || 0)) / 100)

  function updateItem(index, key, value) {
    setItems((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: value } : item)),
    )
  }

  function removeItem(index) {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  async function save(send) {
    const cleaned = items
      .map((item) => ({ label: item.label.trim(), amount: Number(item.amount) }))
      .filter((item) => item.label && item.amount > 0)

    if (!cleaned.length) {
      setError('Add at least one priced line.')
      return
    }
    if (totalPaise <= 0) {
      setError('The quotation total must be greater than zero.')
      return
    }

    setError('')
    setSaving(send ? 'send' : 'draft')
    try {
      const updated = await adminApi.createCustomQuotation(request.code, {
        items: cleaned.map((item) => ({
          label: item.label,
          amountPaise: Math.round(item.amount * 100),
        })),
        advancePaise,
        validUntil,
        notes: notes.trim() || undefined,
        send,
      })
      onUpdated(
        updated,
        send
          ? `Quotation v${updated.quotation?.version} sent to ${request.customer?.name || 'the customer'}.`
          : `Quotation v${updated.quotation?.version} saved as a draft.`,
      )
    } catch (saveError) {
      setError(saveError?.message || 'We could not save that quotation.')
    } finally {
      setSaving('')
    }
  }

  return (
    <section className="rounded-md border border-line/70 bg-sand/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[0.6rem] uppercase tracking-[0.16em] text-brand">Quotation builder</p>
          <p className="mt-1 text-[0.74rem] text-muted">
            {request.quotation
              ? 'Create a new version. Sending supersedes the active quotation.'
              : 'Price the design, set validity, and send it to the customer.'}
          </p>
        </div>
        <p className="font-display text-2xl tabular-nums text-ink">{rupees(totalRupees)}</p>
      </div>

      <div className="mt-4 space-y-2">
        {items.map((item, index) => (
          <div key={index} className="flex gap-2">
            <Input
              aria-label={`Quotation line ${index + 1} label`}
              value={item.label}
              onChange={(event) => updateItem(index, 'label', event.target.value)}
              placeholder="Cake base — 2 kg, eggless"
              className="min-w-0 flex-1"
            />
            <span className="relative w-32 shrink-0">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[0.8rem] text-muted">
                ₹
              </span>
              <Input
                aria-label={`Quotation line ${index + 1} amount`}
                type="number"
                min="0"
                step="1"
                value={item.amount}
                onChange={(event) => updateItem(index, 'amount', event.target.value)}
                placeholder="1000"
                className="pl-7"
              />
            </span>
            <button
              type="button"
              onClick={() => removeItem(index)}
              disabled={items.length === 1}
              aria-label={`Remove quotation line ${index + 1}`}
              className="flex size-10 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:text-danger disabled:opacity-30"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={Plus}
        className="mt-1"
        onClick={() => setItems((current) => [...current, { label: '', amount: '' }])}
      >
        Add line
      </Button>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Advance" htmlFor="quote-advance" hint={`${rupees(advancePaise / 100)} due to begin.`}>
          <span className="flex items-center gap-2">
            <Input
              id="quote-advance"
              type="number"
              min="0"
              max="100"
              value={percent}
              onChange={(event) => setPercent(event.target.value)}
              className="w-24"
            />
            <span className="text-[0.74rem] text-muted">% of total</span>
          </span>
        </Field>
        <Field label="Valid until" htmlFor="quote-valid-until">
          <Input
            id="quote-valid-until"
            type="date"
            value={validUntil}
            min={toISODate(new Date())}
            onChange={(event) => setValidUntil(event.target.value)}
          />
        </Field>
      </div>

      <Field label="Notes for the customer" htmlFor="quote-notes" optional className="mt-3">
        <Textarea
          id="quote-notes"
          rows={2}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Includes design consultation, fresh flowers and a keepsake box."
        />
      </Field>

      {error ? (
        <p role="alert" className="mt-2 text-[0.72rem] text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => save(true)}
          loading={saving === 'send'}
          disabled={Boolean(saving)}
          icon={Send}
        >
          Send quotation
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => save(false)}
          loading={saving === 'draft'}
          disabled={Boolean(saving)}
        >
          Save draft
        </Button>
      </div>
    </section>
  )
}
