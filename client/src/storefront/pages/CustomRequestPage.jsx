import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  FileText,
  Loader2,
  PenLine,
  Phone,
  Sparkles,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { Container } from '../../design-system/components/layout/Container'
import { Breadcrumbs } from '../../design-system/components/navigation/Breadcrumbs'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Badge } from '../../design-system/components/badges/Badge'
import { Button } from '../../design-system/components/buttons/Button'
import { Notice } from '../../design-system/components/feedback/Notice'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { Dialog } from '../../design-system/components/overlays/Dialog'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Textarea } from '../../design-system/components/forms/Textarea'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { formatINR } from '../../design-system/utilities/money'
import {
  formatLongDate,
  formatShortDate,
  fromISODate,
  relativeTime,
} from '../../design-system/utilities/dates'
import { cn } from '../../design-system/utilities/cn'
import {
  approveQuotation,
  getDemoCustomRequest,
  getRememberedRequestPhone,
  lookupCustomRequest,
  rejectQuotation,
  requestRevision,
  DEMO_REQUEST_CODE,
} from '../lib/customRequests'
import { requestStatusMeta, requestTimeline } from '../lib/status'

const timelineLabels = [
  { status: 'NEW', label: 'Brief received' },
  { status: 'QUOTE_SENT', label: 'Quotation prepared' },
  { status: 'APPROVED', label: 'Design approved' },
  { status: 'CONVERTED', label: 'Order confirmed' },
]

function statusIndex(status) {
  if (status === 'CONVERTED') return 3
  if (status === 'APPROVED') return 2
  if (['QUOTATION_PREPARED', 'QUOTE_SENT', 'REVISION_REQUESTED'].includes(status)) return 1
  if (status === 'NEW' || status === 'UNDER_REVIEW') return 0
  return -1
}

function RequestTimeline({ request }) {
  if (['CANCELLED', 'REJECTED'].includes(request.status)) {
    return (
      <Notice tone="warning">This request has been closed. Contact the studio if you need help.</Notice>
    )
  }

  const current = statusIndex(request.status)

  return (
    <ol className="grid gap-0 sm:grid-cols-4">
      {requestTimeline.map((status, index) => {
        const entry = timelineLabels.find((item) => item.status === status)
        const complete = index < current || request.status === 'CONVERTED'
        const active = index === current
        const record = request.timeline?.find((item) => item.status === status)
        const last = index === timelineLabels.length - 1

        return (
          <li key={status} className="relative flex gap-3 pb-5 sm:block sm:pb-0">
            {!last ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute bottom-0 left-[0.6875rem] top-6 w-px sm:bottom-auto sm:left-6 sm:right-0 sm:top-[0.6875rem] sm:h-px sm:w-auto',
                  complete ? 'bg-brand/45' : 'bg-line',
                )}
              />
            ) : null}
            <span
              className={cn(
                'relative z-10 flex size-[1.4rem] shrink-0 items-center justify-center rounded-full border text-[0.55rem]',
                complete
                  ? 'border-brand bg-brand text-white'
                  : active
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-line bg-paper text-muted',
              )}
            >
              {complete ? <Check className="size-3" strokeWidth={3} /> : index + 1}
            </span>
            <div className="sm:mt-2.5 sm:pr-3">
              <p
                className={cn(
                  'text-[0.74rem]',
                  active ? 'font-medium text-ink' : complete ? 'text-ink/75' : 'text-muted/65',
                )}
              >
                {entry?.label}
              </p>
              {record ? (
                <p className="mt-0.5 text-[0.6rem] text-muted/65">{formatShortDate(new Date(record.at))}</p>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function rupees(value) {
  return `₹${Number(value).toLocaleString('en-IN')}`
}

export function CustomRequestPage() {
  const { code } = useParams()
  const location = useLocation()
  const [request, setRequest] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [accessPhone, setAccessPhone] = useState('')
  const [accessError, setAccessError] = useState('')
  const [accessLoading, setAccessLoading] = useState(false)
  const [approveOpen, setApproveOpen] = useState(false)
  const [approving, setApproving] = useState(false)
  const [revisionOpen, setRevisionOpen] = useState(false)
  const [revisionNote, setRevisionNote] = useState('')
  const [revisionError, setRevisionError] = useState('')
  const [revisionSubmitting, setRevisionSubmitting] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectNote, setRejectNote] = useState('')
  const [rejecting, setRejecting] = useState(false)

  useDocumentMeta(
    request
      ? `Custom request ${request.code} — The Cake Atelier`
      : 'Custom request — The Cake Atelier',
  )

  useEffect(() => {
    let active = true
    const normalized = String(code ?? '').trim().toUpperCase()
    setLoading(true)
    setLoadError('')
    setRequest(null)

    if (normalized === DEMO_REQUEST_CODE) {
      setRequest(getDemoCustomRequest())
      setLoading(false)
      return () => {
        active = false
      }
    }

    const rememberedPhone = getRememberedRequestPhone(normalized)
    if (!rememberedPhone) {
      setAccessPhone('')
      setLoading(false)
      return () => {
        active = false
      }
    }

    lookupCustomRequest(normalized, rememberedPhone)
      .then((loaded) => {
        if (active) setRequest(loaded)
      })
      .catch((error) => {
        if (active) setLoadError(error?.message || 'This request could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [code])

  async function openRequest(event) {
    event.preventDefault()
    const digits = accessPhone.replace(/\D/g, '').slice(-10)
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setAccessError('Enter the 10-digit mobile number used for this request.')
      return
    }
    setAccessLoading(true)
    setAccessError('')
    try {
      const loaded = await lookupCustomRequest(code, digits)
      setRequest(loaded)
      setLoadError('')
    } catch (error) {
      setAccessError(error?.message || 'We could not open that request.')
    } finally {
      setAccessLoading(false)
    }
  }

  if (loading) {
    return (
      <Container className="flex min-h-[50vh] items-center justify-center py-20">
        <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Opening your request
        </div>
      </Container>
    )
  }

  if (!request) {
    return (
      <Container className="py-16 sm:py-20">
        <div className="mx-auto max-w-xl">
          <Breadcrumbs
            items={[
              { label: 'Custom atelier', to: '/custom-cakes' },
              { label: String(code ?? '').toUpperCase() },
            ]}
          />
          <div className="mt-8 rounded-md border border-line/70 bg-paper p-6 sm:p-8">
            <EmptyState
              icon={FileText}
              title="Open this custom request"
              description="Enter the mobile number used on the brief. We use it to keep your design and quotation private."
            />
            <form onSubmit={openRequest} className="mt-5 space-y-4" noValidate>
              <Field
                label="Mobile number"
                htmlFor="request-phone"
                required
                error={accessError || loadError}
              >
                <Input
                  id="request-phone"
                  type="tel"
                  inputMode="tel"
                  value={accessPhone}
                  onChange={(event) => {
                    setAccessPhone(event.target.value)
                    if (accessError) setAccessError('')
                    if (loadError) setLoadError('')
                  }}
                  placeholder="98200 00000"
                  autoComplete="tel"
                  invalid={Boolean(accessError || loadError)}
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" loading={accessLoading}>
                  Open request
                </Button>
                <Button to="/custom-cakes" variant="outline">
                  Start a new brief
                </Button>
              </div>
            </form>
            <p className="mt-4 text-[0.66rem] leading-relaxed text-muted/75">
              The reference is printed in your confirmation. If you no longer have the number,
              contact the studio and we’ll help.
            </p>
          </div>
        </div>
      </Container>
    )
  }

  const meta = requestStatusMeta[request.status] ?? requestStatusMeta.NEW
  const quotation = request.quotation
  const justSubmitted = location.state?.justSubmitted
  const quoteDate = quotation?.validUntil ? new Date(quotation.validUntil) : null
  const quoteExpired = Boolean(quoteDate && quoteDate < new Date())
  const actionsOpen =
    request.status === 'QUOTE_SENT' && quotation?.status === 'SENT' && !quoteExpired
  const quotationHistory = request.quotationHistory ?? []

  async function confirmApproval() {
    setApproving(true)
    try {
      const updated = await approveQuotation(request.code)
      setRequest(updated)
      setApproveOpen(false)
      toast.success('Quotation approved', {
        description: 'The studio will convert it to an order and share the advance payment details.',
      })
    } catch (error) {
      toast.error(error?.message || 'We couldn’t approve this quotation.')
    } finally {
      setApproving(false)
    }
  }

  async function submitRevision(event) {
    event.preventDefault()
    if (revisionNote.trim().length < 5) {
      setRevisionError('Tell us what you’d like to change.')
      return
    }
    setRevisionSubmitting(true)
    try {
      const updated = await requestRevision(request.code, revisionNote.trim())
      setRequest(updated)
      setRevisionOpen(false)
      setRevisionNote('')
      setRevisionError('')
      toast.success('Revision requested', {
        description: 'Our cake artist will update the quotation and be in touch.',
      })
    } catch (error) {
      setRevisionError(error?.message || 'We couldn’t send that revision.')
    } finally {
      setRevisionSubmitting(false)
    }
  }

  async function confirmRejection() {
    setRejecting(true)
    try {
      const updated = await rejectQuotation(request.code, rejectNote.trim())
      setRequest(updated)
      setRejectOpen(false)
      setRejectNote('')
      toast.success('Quotation declined', {
        description: 'The studio has been notified. No payment is due.',
      })
    } catch (error) {
      toast.error(error?.message || 'We couldn’t decline this quotation.')
    } finally {
      setRejecting(false)
    }
  }

  return (
    <div>
      <Container className="pt-6">
        <Breadcrumbs
          items={[
            { label: 'Custom atelier', to: '/custom-cakes' },
            { label: request.code },
          ]}
        />
      </Container>

      <Container className="pb-16 pt-4">
        <div className="flex flex-col gap-5 border-b border-line/60 pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Eyebrow rule>{request.isDemo ? 'Sample custom request' : 'Custom cake request'}</Eyebrow>
            <h1 className="mt-3 font-display text-page font-normal text-ink">
              {request.occasion || 'Your custom cake'}
            </h1>
            <p className="mt-2 text-[0.82rem] text-muted">
              {request.code} · sent {relativeTime(request.createdAt)}
              {request.eventDate ? ` · for ${formatLongDate(fromISODate(request.eventDate))}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={meta.tone} dot>
              {meta.label}
            </Badge>
            {quotation ? (
              <Badge tone="champagne">
                Quote v{quotation.version} · {formatINR(quotation.total)}
              </Badge>
            ) : null}
          </div>
        </div>

        {justSubmitted ? (
          <div className="mt-6 flex items-start gap-3.5 rounded-md border border-success/25 bg-success/[0.07] p-5">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" strokeWidth={1.7} />
            <div>
              <p className="font-display text-xl text-ink">Your brief is with the cake artist.</p>
              <p className="mt-1 max-w-xl text-[0.78rem] leading-relaxed text-muted">
                We’ll read every detail, sketch a direction and send a versioned quotation within 24
                hours. No payment is taken until you approve it.
              </p>
            </div>
          </div>
        ) : null}

        {request.order ? (
          <div className="mt-6 flex flex-col gap-4 rounded-md border border-success/25 bg-success/[0.07] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" strokeWidth={1.7} />
              <div>
                <p className="font-display text-xl text-ink">
                  Order {request.order.code} is reserved.
                </p>
                <p className="mt-1 max-w-xl text-[0.78rem] leading-relaxed text-muted">
                  Your approved design has become an order, and the pickup window is held. Open
                  the order to review the advance payment and follow the bakery’s updates.
                </p>
              </div>
            </div>
            <Button
              to={`/order/${request.order.code}`}
              variant="outline"
              size="sm"
              className="shrink-0 whitespace-nowrap"
            >
              View order
            </Button>
          </div>
        ) : null}

        {request.isDemo ? (
          <Notice tone="neutral" className="mt-6">
            This is a sample request used to demonstrate the quotation flow. You can approve or
            request a revision to see how it works — nothing is sent and no money is taken.
          </Notice>
        ) : null}

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-10">
          <div className="space-y-5">
            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl text-ink">Progress</h2>
                <span className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">{meta.label}</span>
              </div>
              <p className="mt-1 text-[0.75rem] leading-relaxed text-muted">{meta.description}</p>
              <div className="mt-5">
                <RequestTimeline request={request} />
              </div>

              {request.status === 'INFO_REQUESTED' && request.adminNote ? (
                <Notice tone="warning" className="mt-4" title="The studio needs one more detail">
                  {request.adminNote}
                </Notice>
              ) : null}

              {request.status === 'REJECTED' ? (
                <Notice tone="warning" className="mt-4" title="This request was closed">
                  {request.revisionNote ||
                    'The studio could not take this request forward. Contact us if you would like to explore another direction.'}
                </Notice>
              ) : null}
            </section>

            {quotation ? (
              <section className="overflow-hidden rounded-md border border-brand/25 bg-paper">
                <div className="border-b border-line/60 bg-sand/35 px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[0.6rem] uppercase tracking-[0.16em] text-brand">
                        Quotation · version {quotation.version}
                      </p>
                      <h2 className="mt-1 font-display text-2xl text-ink">
                        {formatINR(quotation.total)}
                        <span className="ml-2 font-sans text-[0.66rem] font-normal uppercase tracking-[0.1em] text-muted">
                          total
                        </span>
                      </h2>
                    </div>
                    {quoteDate ? (
                      <p className="text-[0.66rem] text-muted">
                        Valid until
                        <span className="ml-1 text-ink">{formatLongDate(quoteDate)}</span>
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="px-5 py-4 sm:px-6">
                  <ul className="divide-y divide-line/50">
                    {quotation.items.map((item) => (
                      <li key={item.label} className="flex items-center justify-between gap-4 py-2.5">
                        <span className="text-[0.78rem] text-ink/85">{item.label}</span>
                        <span className="shrink-0 text-[0.76rem] tabular-nums text-ink">
                          {formatINR(item.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 space-y-1.5 border-t border-line/60 pt-3 text-[0.76rem]">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Total</span>
                      <span className="tabular-nums text-ink">{formatINR(quotation.total)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Advance to begin</span>
                      <span className="tabular-nums text-ink">{formatINR(quotation.advance)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted">Balance before pickup</span>
                      <span className="tabular-nums text-ink">
                        {formatINR(quotation.total - quotation.advance)}
                      </span>
                    </div>
                  </div>

                  {quotation.notes ? (
                    <p className="mt-3 rounded-sm bg-sand/35 px-3 py-2.5 text-[0.7rem] leading-relaxed text-muted">
                      {quotation.notes}
                    </p>
                  ) : null}

                  {quoteExpired && quotation.status === 'SENT' ? (
                    <Notice tone="warning" className="mt-4">
                      This quotation has expired. Ask the studio for a fresh version before approving.
                    </Notice>
                  ) : null}

                  {actionsOpen ? (
                    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line/60 pt-4">
                      <Button onClick={() => setApproveOpen(true)} icon={Check}>
                        Approve quotation
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setRevisionOpen((value) => !value)}
                        icon={PenLine}
                      >
                        Request a change
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setRejectOpen(true)}
                        icon={XCircle}
                      >
                        Decline
                      </Button>
                    </div>
                  ) : null}

                  {request.status === 'APPROVED' ? (
                    <Notice tone="success" className="mt-4">
                      Quotation approved. The studio will convert this request into an order and
                      share the advance payment details. Your pickup slot is confirmed when the order
                      is created.
                    </Notice>
                  ) : null}

                  {request.status === 'REVISION_REQUESTED' ? (
                    <Notice tone="warning" className="mt-4">
                      Revision requested. We’re updating the quotation based on your notes
                      {request.revisionNote ? `: “${request.revisionNote}”` : '.'}
                    </Notice>
                  ) : null}

                  {quotation.status === 'APPROVED' && request.status === 'APPROVED' ? (
                    <div className="mt-4 flex items-center gap-2 text-[0.68rem] text-success">
                      <CheckCircle2 className="size-4" /> Approved{' '}
                      {quotation.approvedAt ? relativeTime(quotation.approvedAt) : ''}
                    </div>
                  ) : null}

                  {quotationHistory.length > 1 ? (
                    <div className="mt-4 border-t border-line/60 pt-4">
                      <p className="text-[0.58rem] uppercase tracking-[0.14em] text-muted">
                        Quotation history
                      </p>
                      <ul className="mt-2 divide-y divide-line/50">
                        {quotationHistory.map((version) => (
                          <li
                            key={version.id || version.version}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 text-[0.68rem]"
                          >
                            <span className="text-ink">
                              Version {version.version}
                              <span className="ml-1.5 text-muted">
                                {String(version.status ?? '').toLowerCase()}
                              </span>
                            </span>
                            <span className="flex items-center gap-3">
                              <span className="text-muted">
                                {version.issuedAt
                                  ? formatShortDate(new Date(version.issuedAt))
                                  : ''}
                              </span>
                              <span className="tabular-nums text-ink">
                                {formatINR(version.total)}
                              </span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {revisionOpen && actionsOpen ? (
                    <form onSubmit={submitRevision} className="mt-4 rounded-md border border-line/70 p-4">
                      <Field
                        label="What would you like to adjust?"
                        htmlFor="revision-note"
                        required
                        hint="A different size, flavour, palette or budget — tell us what matters most."
                        error={revisionError}
                      >
                        <Textarea
                          id="revision-note"
                          rows={3}
                          value={revisionNote}
                          onChange={(event) => {
                            setRevisionNote(event.target.value)
                            if (revisionError) setRevisionError('')
                          }}
                          placeholder="Could we bring this closer to ₹4,000 by simplifying the floral work?"
                          invalid={Boolean(revisionError)}
                        />
                      </Field>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button type="submit" size="sm" loading={revisionSubmitting}>
                          Send revision
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setRevisionOpen(false)
                            setRevisionError('')
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </div>
              </section>
            ) : (
              <section className="rounded-md border border-line/70 bg-paper p-6">
                <Ornament variant="star" size={18} />
                <h2 className="mt-3 font-display text-2xl text-ink">Your quotation is being prepared.</h2>
                <p className="mt-2 max-w-xl text-[0.82rem] leading-relaxed text-muted">
                  Our cake artist is reading your brief, sketching a direction and costing the design.
                  You’ll receive a versioned quotation here within 24 hours during studio days.
                </p>
                <div className="mt-4 flex items-center gap-2 text-[0.7rem] text-brand">
                  <Sparkles className="size-3.5" /> We’ll email or message you when it’s ready.
                </div>
              </section>
            )}

            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <h2 className="font-display text-xl text-ink">Your brief</h2>
              <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {[
                  ['Occasion', request.occasion],
                  [
                    'Event date',
                    request.eventDate ? formatLongDate(fromISODate(request.eventDate)) : null,
                  ],
                  ['Guests', request.servings ? `${request.servings} servings` : null],
                  ['Size & shape', [request.size, request.shape].filter(Boolean).join(' · ')],
                  ['Flavour', [request.flavour, request.egg].filter(Boolean).join(' · ')],
                  ['Theme', request.theme],
                  ['Palette', request.colours?.join(', ')],
                  [
                    'Pickup',
                    request.pickupDate
                      ? `${formatLongDate(fromISODate(request.pickupDate))}${
                          request.pickupSlot ? ` · ${request.pickupSlot}` : ''
                        }`
                      : null,
                  ],
                  [
                    'Budget',
                    request.budgetMin && request.budgetMax
                      ? `${rupees(request.budgetMin)} – ${rupees(request.budgetMax)}`
                      : null,
                  ],
                  [
                    'References',
                    request.referenceNames?.length
                      ? `${request.referenceNames.length} image${request.referenceNames.length === 1 ? '' : 's'}`
                      : 'None',
                  ],
                ]
                  .filter(([, value]) => value)
                  .map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-[0.58rem] uppercase tracking-[0.14em] text-muted">{label}</dt>
                      <dd className="mt-0.5 text-[0.76rem] leading-relaxed text-ink">{value}</dd>
                    </div>
                  ))}
              </dl>

              {request.description ? (
                <div className="mt-5 border-t border-line/60 pt-4">
                  <p className="text-[0.58rem] uppercase tracking-[0.14em] text-muted">The story</p>
                  <p className="mt-1 text-[0.78rem] leading-relaxed text-ink/80">{request.description}</p>
                </div>
              ) : null}

              {request.dietary ? (
                <div className="mt-3">
                  <p className="text-[0.58rem] uppercase tracking-[0.14em] text-muted">Dietary</p>
                  <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">{request.dietary}</p>
                </div>
              ) : null}

              {request.notes ? (
                <div className="mt-3">
                  <p className="text-[0.58rem] uppercase tracking-[0.14em] text-muted">Notes</p>
                  <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">{request.notes}</p>
                </div>
              ) : null}

              {request.imageUrls?.length ? (
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line/60 pt-4">
                  {request.imageUrls.map((url, index) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="group overflow-hidden rounded-sm border border-line bg-sand/30"
                    >
                      <img
                        src={url}
                        alt={request.referenceNames?.[index] || `Reference ${index + 1}`}
                        className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </a>
                  ))}
                </div>
              ) : request.referenceNames?.length ? (
                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line/60 pt-4">
                  {request.referenceNames.map((name) => (
                    <span
                      key={name}
                      className="rounded-full border border-line px-2.5 py-1 text-[0.62rem] text-muted"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              ) : null}
            </section>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-28">
            <div className="rounded-md bg-ink p-5 text-canvas">
              <p className="text-[0.6rem] uppercase tracking-[0.16em] text-canvas/55">What happens next</p>
              <ol className="mt-3 space-y-3">
                {[
                  'We review and sketch your design.',
                  'You receive a versioned quotation.',
                  'Approve it and pay the 30% advance.',
                  'We bake, finish and hand over your cake.',
                ].map((line, index) => (
                  <li key={line} className="flex gap-2.5 text-[0.68rem] leading-relaxed text-canvas/75">
                    <span className="text-champagne">0{index + 1}</span>
                    {line}
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-md border border-line/70 bg-paper p-5">
              <p className="flex items-center gap-2 text-[0.62rem] uppercase tracking-[0.14em] text-muted">
                <CalendarDays className="size-3.5 text-brand" /> Studio
              </p>
              <p className="mt-2 text-[0.74rem] leading-relaxed text-muted">
                Questions about this design? Call during opening hours and ask for the custom
                atelier.
              </p>
              <a
                href="tel:+919822041206"
                className="mt-2 flex items-center gap-2 text-[0.78rem] text-ink hover:text-brand"
              >
                <Phone className="size-3.5 text-brand" /> +91 98220 41206
              </a>
              <Link
                to="/contact"
                className="mt-2 inline-flex items-center gap-1 text-[0.64rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
              >
                Contact the studio <ArrowRight className="size-3" />
              </Link>
            </div>

            <div className="rounded-md border border-line/70 bg-sand/30 p-5">
              <p className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Your references</p>
              <p className="mt-2 text-[0.72rem] leading-relaxed text-muted">
                {request.referenceNames?.length
                  ? `${request.referenceNames.length} inspiration image${request.referenceNames.length === 1 ? '' : 's'} attached to this brief.`
                  : 'No reference images were attached. Words are more than enough.'}
              </p>
              {request.imageUrls?.length ? (
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  {request.imageUrls.map((url, index) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer">
                      <img
                        src={url}
                        alt={request.referenceNames?.[index] || `Reference ${index + 1}`}
                        className="aspect-square w-full rounded-sm border border-line object-cover"
                      />
                    </a>
                  ))}
                </div>
              ) : null}
            </div>

            <Link
              to="/account"
              className="block text-center text-[0.64rem] uppercase tracking-[0.14em] text-muted hover:text-brand"
            >
              Back to your account
            </Link>
          </aside>
        </div>
      </Container>

      <Dialog
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        title="Approve this quotation?"
        description="Approving confirms the design direction and total. We’ll convert it to an order and share the advance payment details."
        size="sm"
      >
        <div className="p-5 sm:p-6">
          {quotation ? (
            <div className="rounded-md bg-sand/35 p-4">
              <div className="flex justify-between gap-3 text-[0.76rem]">
                <span className="text-muted">Quotation total</span>
                <span className="tabular-nums text-ink">{formatINR(quotation.total)}</span>
              </div>
              <div className="mt-1.5 flex justify-between gap-3 text-[0.76rem]">
                <span className="text-muted">Advance to begin</span>
                <span className="tabular-nums text-ink">{formatINR(quotation.advance)}</span>
              </div>
            </div>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={confirmApproval} icon={Check} loading={approving}>
              Yes, approve
            </Button>
            <Button variant="ghost" onClick={() => setApproveOpen(false)} disabled={approving}>
              Not yet
            </Button>
          </div>
          <p className="mt-3 text-[0.64rem] leading-relaxed text-muted/70">
            Approval is recorded against this request. No payment is taken until the studio
            converts it to an order and shares the advance instructions.
          </p>
        </div>
      </Dialog>

      <Dialog
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Decline this quotation?"
        description="This closes the request. If you simply want changes, request a revision instead."
        size="sm"
      >
        <div className="p-5 sm:p-6">
          <Field
            label="Would you like to tell us why?"
            htmlFor="reject-note"
            optional
            hint="Optional. It helps the studio understand what went wrong."
          >
            <Textarea
              id="reject-note"
              rows={3}
              value={rejectNote}
              onChange={(event) => setRejectNote(event.target.value)}
              placeholder="The design is not quite right for us this time."
            />
          </Field>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={confirmRejection} loading={rejecting} variant="outline">
              Yes, decline
            </Button>
            <Button variant="ghost" onClick={() => setRejectOpen(false)} disabled={rejecting}>
              Keep considering
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
