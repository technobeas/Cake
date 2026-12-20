import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from '../lib/router'
import {
  CheckCircle2,
  Copy,
  Phone,
  QrCode,
  RefreshCcw,
  ShoppingBag,
  Truck,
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
import { useConfirm } from '../../design-system/components/feedback/ConfirmProvider'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { OrderTimeline } from '../components/OrderTimeline'
import { Dialog } from '../../design-system/components/overlays/Dialog'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { formatINR } from '../../design-system/utilities/money'
import { copyText } from '../../design-system/utilities/clipboard'
import { formatLongDate, fromISODate, relativeTime } from '../../design-system/utilities/dates'
import { productPath } from '../../lib/tenant'
import { brand } from '../data/brand'
import { useCatalog } from '../lib/CatalogContext'
import { shopApi } from '../lib/api'
import { RescheduleRequestDialog } from '../components/RescheduleRequestDialog'
import { findOrderPhone, rememberOrderPhone } from '../lib/orderAccess'
import { normalizeApiOrder } from '../lib/orderMapper'
import { buildCartItem, itemConfigSummary } from '../lib/pricing'
import { describePayment, orderStatusMeta } from '../lib/status'
import { generateQrDataUrl } from '../lib/upi'
import { whatsappHref } from '../lib/whatsapp'
import {
  phoneHref,
  shopAddressLines,
  shopMapsUrl,
  shopPhone,
} from '../lib/shopDetails'
import { findOrder } from '../lib/orders'
import { useCartStore } from '../store/cart'
import { cn } from '../../design-system/utilities/cn'

function paymentBadge(status) {
  if (status === 'APPROVED') return { label: 'Approved', tone: 'success' }
  if (status === 'AWAITING_VERIFICATION') return { label: 'Under review', tone: 'warning' }
  if (status === 'REJECTED') return { label: 'Rejected', tone: 'danger' }
  return { label: status, tone: 'neutral' }
}

function upiIdFromUri(uri) {
  if (!uri) return ''
  try {
    return new URL(uri).searchParams.get('pa') ?? ''
  } catch {
    const match = uri.match(/[?&]pa=([^&]+)/)
    return match ? decodeURIComponent(match[1]) : ''
  }
}

function PaymentQr({ instruction, className }) {
  const [qrDataUrl, setQrDataUrl] = useState('')
  const amount = instruction?.amountPaise ?? 0

  useEffect(() => {
    let active = true
    if (!instruction?.upiUri) {
      setQrDataUrl('')
      return undefined
    }
    generateQrDataUrl(instruction.upiUri, { size: 420 })
      .then((url) => active && setQrDataUrl(url))
      .catch(() => active && setQrDataUrl(''))
    return () => {
      active = false
    }
  }, [instruction?.upiUri])

  if (qrDataUrl) {
    return (
      <img
        src={qrDataUrl}
        alt={`UPI QR code for ${formatINR(amount)}`}
        className={cn('rounded-sm border border-line bg-white p-2', className)}
      />
    )
  }

  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-sm border border-dashed border-line text-[0.68rem] text-muted',
        className,
      )}
    >
      Preparing QR…
    </div>
  )
}

function PaymentDialog({ open, onClose, order, instruction, phone, onSubmitted }) {
  const [utr, setUtr] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const amount = instruction?.amountPaise ?? 0
  const upiId = upiIdFromUri(instruction?.upiUri)

  useEffect(() => {
    if (!open) {
      setUtr('')
      setError('')
      setSubmitting(false)
    }
  }, [open])

  async function submit(event) {
    event.preventDefault()
    const reference = utr.trim().toUpperCase()
    if (!/^[A-Z0-9]{8,30}$/.test(reference)) {
      setError('Enter the 8–30 character UPI reference / UTR from your payment app.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      await shopApi.submitPaymentProof(order.code, { phone, utr: reference })
      toast.success('Payment reference submitted', {
        description: 'Our team will verify it before marking the payment received.',
      })
      await onSubmitted()
      onClose()
    } catch (submitError) {
      setError(submitError?.message || 'The payment reference could not be submitted.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={instruction?.kind === 'BALANCE' ? 'Pay the remaining balance' : 'Pay for your order'}
      description={`Order ${order?.code ?? ''} · ${formatINR(amount)} due.`}
      size="sm"
    >
      <form onSubmit={submit} className="p-5 sm:p-6">
        <div className="flex flex-col items-center">
          <PaymentQr instruction={instruction} className="w-44" />
          {upiId ? (
            <div className="mt-3 flex items-center gap-2 rounded-sm border border-line/70 bg-sand/25 px-3 py-2">
              <span className="text-[0.76rem] text-ink">{upiId}</span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(upiId)
                    toast.success('UPI ID copied')
                  } catch {
                    toast.error('Could not copy the UPI ID')
                  }
                }}
                aria-label="Copy UPI ID"
                className="text-muted transition-colors hover:text-ink"
              >
                <Copy className="size-3.5" />
              </button>
            </div>
          ) : null}
          <p className="mt-2 text-[0.68rem] text-muted">
            {instruction?.reference ? `Ref ${instruction.reference}` : 'Payment reference pending'}
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-3 text-[0.68rem]">
            <a
              href={instruction?.upiUri || undefined}
              className={cn(
                'inline-flex items-center gap-1 text-brand hover:text-ink',
                !instruction?.upiUri && 'pointer-events-none opacity-40',
              )}
            >
              <QrCode className="size-3" /> Open in UPI app
            </a>
          </div>
        </div>

        <div className="mt-5">
          <Field
            label="UTR / reference number"
            htmlFor="payment-utr"
            required
            hint="Find this in your UPI app after paying."
          >
            <Input
              id="payment-utr"
              value={utr}
              onChange={(event) => {
                setUtr(event.target.value.toUpperCase())
                if (error) setError('')
              }}
              placeholder="12-digit UPI reference"
              maxLength={30}
            />
          </Field>
          {error ? (
            <p role="alert" className="mt-1.5 text-[0.72rem] text-danger">
              {error}
            </p>
          ) : null}
        </div>

        <Notice tone="warning" className="mt-4">
          Never share your UPI PIN. Payments are reviewed manually, so this page stays pending until
          the studio verifies the transfer.
        </Notice>

        <Button type="submit" disabled={submitting} className="mt-4 w-full">
          {submitting ? 'Submitting…' : 'Submit payment reference'}
        </Button>
      </form>
    </Dialog>
  )
}

const RESCHEDULE_STATUS = {
  PENDING: { label: 'Awaiting review', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Declined', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
}

/** The newest change request, with the studio's decision and note. */
function RescheduleStatus({ request, onWithdraw, withdrawing = false }) {
  const meta = RESCHEDULE_STATUS[request.status] ?? {
    label: request.status?.replaceAll('_', ' ').toLowerCase() ?? 'Request',
    tone: 'neutral',
  }
  const date = request.date ? fromISODate(request.date) : null
  const target = `${request.fulfilment === 'delivery' ? 'delivery' : 'pickup'}${
    date ? ` on ${formatLongDate(date)}` : ''
  }${request.window ? ` · ${request.window}` : ''}`
  const summary =
    request.status === 'PENDING'
      ? `You asked for ${target}. The studio will review it and confirm — your current booking stands until then.`
      : request.status === 'APPROVED'
        ? `You asked for ${target}, and the studio approved it. The booking above shows the new details.`
        : request.status === 'REJECTED'
          ? `You asked for ${target}, but the studio could not make that change. Your original booking stands.`
          : `You asked for ${target}. This request was withdrawn, so your original booking stands.`

  return (
    <div className="mt-4 rounded-sm border border-line/70 bg-sand/25 px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={meta.tone} dot>
          {meta.label}
        </Badge>
        <p className="text-[0.6rem] uppercase tracking-[0.14em] text-muted">
          Requested {relativeTime(request.createdAt)}
          {request.reviewedAt ? ` · reviewed ${relativeTime(request.reviewedAt)}` : ''}
        </p>
      </div>
      <p className="mt-2.5 text-[0.78rem] leading-relaxed text-ink/85">{summary}</p>
      {request.note ? (
        <p className="mt-2 text-[0.74rem] italic leading-relaxed text-muted">
          Your note: “{request.note}”
        </p>
      ) : null}
      {request.adminNote ? (
        <div className="mt-2.5 rounded-sm border-l-2 border-brand/40 bg-paper/70 px-3 py-2">
          <p className="text-[0.58rem] font-medium uppercase tracking-[0.14em] text-muted">
            Note from the studio
          </p>
          <p className="mt-1 text-[0.76rem] leading-relaxed text-ink/85">{request.adminNote}</p>
        </div>
      ) : null}
      {request.status === 'PENDING' && onWithdraw ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
          <p className="text-[0.68rem] text-muted">Changed your mind? You can take this back.</p>
          <Button
            size="sm"
            variant="ghost"
            loading={withdrawing}
            onClick={() => onWithdraw(request)}
          >
            Withdraw request
          </Button>
        </div>
      ) : null}
    </div>
  )
}

export function OrderPage() {
  const { code } = useParams()
  const location = useLocation()
  const localOrder = useMemo(() => findOrder(code), [code])
  const [order, setOrder] = useState(() => localOrder ?? null)
  const [paymentInstruction, setPaymentInstruction] = useState(location.state?.payment ?? null)
  const [phone, setPhone] = useState(
    () => location.state?.phone || findOrderPhone(code) || '',
  )
  const [phoneInput, setPhoneInput] = useState(
    () => location.state?.phone || findOrderPhone(code) || '',
  )
  const [lookupNonce, setLookupNonce] = useState(0)
  const [loading, setLoading] = useState(() =>
    Boolean(!localOrder && (location.state?.phone || findOrderPhone(code))),
  )
  const [loadError, setLoadError] = useState('')
  const [lookupError, setLookupError] = useState('')
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [balanceLoading, setBalanceLoading] = useState(false)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [withdrawingRequest, setWithdrawingRequest] = useState('')
  const confirm = useConfirm()

  const addItem = useCartStore((state) => state.addItem)
  const openCart = useCartStore((state) => state.openCart)
  const { products, shop } = useCatalog()
  const pickupAddress = order?.pickup?.address || shopAddressLines(shop).join(', ')
  const studioPhone = shopPhone(shop)
  const orderWhatsApp = whatsappHref(
    shop?.contact?.whatsapp || shop?.contact?.phone,
    `Hi ${shop?.name || 'the studio'}! I have a question about order ${order?.code || 'my order'}.`,
  )

  useEffect(() => {
    setOrder(localOrder ?? null)
    setPaymentInstruction(location.state?.payment ?? null)
    setLoadError('')

    if (!phone) {
      setLoading(false)
      return undefined
    }

    let active = true
    setLoading(true)
    shopApi
      .lookupOrder(code, phone)
      .then((result) => {
        if (!active) return
        setOrder(normalizeApiOrder(result.order, result.payment, result.rescheduleRequests))
        setPaymentInstruction(result.payment)
        rememberOrderPhone(code, phone)
      })
      .catch((error) => {
        if (!active) return
        if (!localOrder) {
          setOrder(null)
          setLoadError(error?.message || 'This order could not be found.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
    // location.state is only read on mount / code change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, phone, localOrder, lookupNonce])

  async function refreshOrder() {
    if (!phone) return
    const result = await shopApi.lookupOrder(code, phone)
    setOrder(normalizeApiOrder(result.order, result.payment, result.rescheduleRequests))
    setPaymentInstruction(result.payment)
  }

  function lookupOrder(event) {
    event.preventDefault()
    const cleaned = phoneInput.replace(/\D/g, '').slice(-10)
    if (!/^[6-9]\d{9}$/.test(cleaned)) {
      setLookupError('Enter the 10-digit mobile number used for the order.')
      return
    }
    setLookupError('')
    setPhone(cleaned)
    setLookupNonce((current) => current + 1)
  }

  async function withdrawReschedule(request) {
    const ok = await confirm({
      title: 'Withdraw this change request?',
      description:
        'The studio will not review it. Your current pickup or delivery booking stays exactly as it is.',
      confirmLabel: 'Withdraw request',
      cancelLabel: 'Keep it',
      tone: 'brand',
    })
    if (!ok) return

    setWithdrawingRequest(request.id)
    try {
      await shopApi.cancelRescheduleRequest(code, request.id, phone)
      await refreshOrder()
      toast.success('Change request withdrawn', {
        description: 'Your original booking is unchanged.',
      })
    } catch (error) {
      toast.error('Could not withdraw the request', {
        description: error?.message || 'Please try again in a moment.',
      })
    } finally {
      setWithdrawingRequest('')
    }
  }

  async function startBalancePayment() {
    setBalanceLoading(true)
    try {
      const result = await shopApi.requestBalancePayment(code, phone)
      setOrder(normalizeApiOrder(result.order, result.payment, order.rescheduleRequests ?? []))
      setPaymentInstruction(result.payment)
      setPaymentOpen(true)
    } catch (error) {
      toast.error('Balance payment unavailable', {
        description: error?.message || 'Please try again in a moment.',
      })
    } finally {
      setBalanceLoading(false)
    }
  }

  // “Continue payment” on the account page arrives as ?pay=1. Once the order is
  // loaded, open the payment sheet (or request a balance link) so the customer
  // resumes exactly where they stopped.
  const autoPayHandled = useRef('')
  useEffect(() => {
    if (loading || !order) return
    const wantsPayment = new URLSearchParams(location.search).get('pay') === '1'
    if (!wantsPayment || autoPayHandled.current === order.code) return
    autoPayHandled.current = order.code

    const outstanding =
      order.status !== 'CANCELLED' &&
      order.paymentStatus !== 'PAID' &&
      order.paymentStatus !== 'REFUNDED'
    if (!outstanding) return

    if (
      order.paymentStatus === 'PARTIALLY_PAID' &&
      order.balance > 0 &&
      !(order.payments ?? []).some(
        (payment) => payment.status === 'AWAITING_VERIFICATION' && payment.kind === 'balance',
      )
    ) {
      setBalanceLoading(true)
      shopApi
        .requestBalancePayment(code, phone)
        .then((result) => {
          setOrder(
            normalizeApiOrder(result.order, result.payment, order.rescheduleRequests ?? []),
          )
          setPaymentInstruction(result.payment)
          setPaymentOpen(true)
        })
        .catch((error) => {
          toast.error('Balance payment unavailable', {
            description: error?.message || 'Please try again in a moment.',
          })
        })
        .finally(() => setBalanceLoading(false))
      return
    }

    if ((paymentInstruction?.amountPaise ?? 0) > 0) {
      setPaymentOpen(true)
      return
    }

    toast.info('Payment details are not ready yet', {
      description: 'The studio will publish them shortly. Refresh this page in a moment.',
    })
  }, [loading, order, location.search, paymentInstruction, code, phone])

  useDocumentMeta(
    order ? `Order ${order.code} — The Cake Atelier` : 'Order not found — The Cake Atelier',
  )

  if (loading && !order) {
    return (
      <Container className="py-20">
        <p className="text-center text-[0.8rem] text-muted">Looking up your order…</p>
      </Container>
    )
  }

  if (!order) {
    return (
      <Container className="py-20">
        <EmptyState
          icon={ShoppingBag}
          title={loadError ? 'We couldn’t find that order.' : 'Track your order'}
          description={
            loadError ||
            'Enter the mobile number you used at checkout to open your order and payment details.'
          }
          action={
            <div className="w-full max-w-sm">
              <form onSubmit={lookupOrder} className="flex items-end gap-2">
                <Field label="Mobile number" htmlFor="order-lookup-phone" required>
                  <Input
                    id="order-lookup-phone"
                    type="tel"
                    inputMode="tel"
                    value={phoneInput}
                    onChange={(event) => {
                      setPhoneInput(event.target.value)
                      if (lookupError) setLookupError('')
                    }}
                    placeholder="10-digit mobile number"
                    autoComplete="tel"
                  />
                </Field>
                <Button type="submit" className="shrink-0">
                  Open order
                </Button>
              </form>
              {lookupError ? (
                <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                  {lookupError}
                </p>
              ) : null}
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <Button to="/track" variant="outline">
                  Track an order
                </Button>
                <Button to="/contact" variant="outline">
                  Contact the studio
                </Button>
              </div>
            </div>
          }
        />
      </Container>
    )
  }

  const justPlaced = location.state?.justPlaced
  const statusMeta = orderStatusMeta[order.status] ?? orderStatusMeta.PAYMENT_REVIEW
  const paymentMeta = describePayment(order)
  const pendingPayments = (order.payments ?? []).filter(
    (payment) => payment.status === 'AWAITING_VERIFICATION',
  )
  const pendingBalance = pendingPayments.some((payment) => payment.kind === 'balance')
  const canPayBalance =
    order.paymentStatus === 'PARTIALLY_PAID' &&
    order.balance > 0 &&
    !pendingBalance &&
    order.status !== 'CANCELLED'
  const payableInstruction =
    paymentInstruction && ['PENDING', 'REJECTED'].includes(paymentInstruction.status)
      ? paymentInstruction
      : null
  const pickupDate = order.pickup?.iso ? fromISODate(order.pickup.iso) : null
  const deliveryDate = order.delivery?.date ? fromISODate(order.delivery.date) : null
  const rescheduleRequests = order.rescheduleRequests ?? []
  const latestReschedule = rescheduleRequests[0] ?? null
  const pendingReschedule = rescheduleRequests.find((request) => request.status === 'PENDING')

  async function copyOrderCode() {
    const copied = await copyText(order.code)
    if (copied) toast.success('Order number copied', { description: order.code })
    else toast.error('Could not copy the order number')
  }

  function reorder() {
    let added = 0
    order.items.forEach((item) => {
      const product = products.find((entry) => entry.slug === item.slug)
      if (!product) return
      const optionValues = {}
      for (const group of item.optionGroups ?? item.options ?? []) {
        if (!group.optionId) continue
        optionValues[group.optionId] = (group.values ?? []).map((value) => value.id)
      }
      const hasOptionGroups = Object.keys(optionValues).length > 0
      const rebuilt = buildCartItem(
        product,
        hasOptionGroups
          ? {
              optionValues,
              message: item.message ?? '',
              notes: item.notes ?? '',
            }
          : {
              sizeId: item.size?.id,
              eggId: item.egg?.id,
              flavourId: item.flavour?.id,
              addOnIds: (item.addOns ?? []).map((addOn) => addOn.id),
              message: item.message ?? '',
              notes: item.notes ?? '',
            },
        item.quantity,
      )
      addItem(rebuilt)
      added += 1
    })

    if (added > 0) {
      openCart()
      toast.success('Back in your bag', { description: `${added} ${added === 1 ? 'cake' : 'cakes'} added again.` })
    } else {
      toast.error('Those cakes are no longer available.')
    }
  }

  return (
    <div>
      <Container className="pt-6">
        <Breadcrumbs items={[{ label: 'Track order', to: '/track' }, { label: order.code }]} />
      </Container>

      <Container className="pb-16 pt-4">
        <div className="flex flex-col gap-5 border-b border-line/60 pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Eyebrow rule>Your order</Eyebrow>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <h1 className="font-display text-page font-normal text-ink">Order {order.code}</h1>
              <button
                type="button"
                onClick={copyOrderCode}
                aria-label="Copy order number"
                className="flex size-8 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-ink hover:text-ink"
              >
                <Copy className="size-3.5" />
              </button>
            </div>
            <p className="mt-2 text-[0.82rem] text-muted">
              Placed {relativeTime(order.createdAt)}
              {order.customer?.name ? ` for ${order.customer.name}` : ''}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusMeta.tone} dot>
              {statusMeta.label}
            </Badge>
            <Badge tone={paymentMeta.tone}>{paymentMeta.label}</Badge>
          </div>
        </div>

        {justPlaced ? (
          <div className="mt-6 flex items-start gap-3.5 rounded-md border border-success/25 bg-success/[0.07] p-5">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" strokeWidth={1.7} />
            <div>
              <p className="font-display text-xl text-ink">Thank you — your order is in.</p>
              <p className="mt-1 max-w-xl text-[0.78rem] leading-relaxed text-muted">
                Your UPI reference is with us. Our team reviews payments during studio hours; you’ll
                see the status update on this page once it’s verified.
              </p>
            </div>
          </div>
        ) : null}

        {payableInstruction ? (
          <section className="mt-6 overflow-hidden rounded-md border border-line/70 bg-paper">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 bg-sand/35 px-5 py-3.5">
              <p className="text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
                {payableInstruction.kind === 'BALANCE'
                  ? `Balance payment · ${formatINR(payableInstruction.amountPaise)}`
                  : `Advance payment · ${formatINR(payableInstruction.amountPaise)}`}
              </p>
              <Badge tone={payableInstruction.status === 'REJECTED' ? 'danger' : 'warning'}>
                {payableInstruction.status === 'REJECTED' ? 'Please pay again' : 'Payment due'}
              </Badge>
            </div>
            <div className="grid gap-5 p-5 sm:grid-cols-[10rem_1fr] sm:items-center">
              <PaymentQr instruction={payableInstruction} className="mx-auto w-36" />
              <div className="min-w-0 text-[0.78rem] leading-relaxed text-muted">
                <p>
                  Scan with any UPI app or open the link below. Pay exactly{' '}
                  <span className="font-medium text-ink">
                    {formatINR(payableInstruction.amountPaise)}
                  </span>{' '}
                  using reference <span className="font-medium text-ink">{payableInstruction.reference}</span>.
                </p>
                {upiIdFromUri(payableInstruction.upiUri) ? (
                  <p className="mt-2 text-[0.72rem]">
                    UPI ID:{' '}
                    <span className="font-medium text-ink">
                      {upiIdFromUri(payableInstruction.upiUri)}
                    </span>
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-4 text-[0.68rem]">
                  <a
                    href={payableInstruction.upiUri}
                    className="text-brand underline-offset-4 hover:underline"
                  >
                    Open in UPI app
                  </a>
                  <Button size="sm" onClick={() => setPaymentOpen(true)}>
                    I’ve paid — submit UTR
                  </Button>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-10">
          <div className="space-y-5">
            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-xl text-ink">Progress</h2>
                <span className="text-[0.64rem] uppercase tracking-[0.14em] text-muted">
                  {statusMeta.label}
                </span>
              </div>
              <div className="mt-5">
                <OrderTimeline order={order} />
              </div>
            </section>

            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <h2 className="font-display text-xl text-ink">Your cakes</h2>
              <ul className="mt-4 divide-y divide-line/50">
                {order.items.map((item) => (
                  <li key={item.key} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                    <SmartImage src={item.image} alt={item.name} className="h-24 w-20 shrink-0 rounded-sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <Link to={productPath(item.slug)} className="font-display text-lg text-ink hover:text-brand">
                            {item.name}
                          </Link>
                          <p className="mt-1 text-[0.7rem] leading-relaxed text-muted">
                            {itemConfigSummary(item)}
                          </p>
                          {item.message ? (
                            <p className="mt-1 text-[0.7rem] italic text-muted/80">“{item.message}”</p>
                          ) : null}
                        </div>
                        <p className="shrink-0 text-[0.78rem] tabular-nums text-ink">
                          {formatINR(item.unitPrice * item.quantity)}
                        </p>
                      </div>
                      <p className="mt-1.5 text-[0.65rem] text-muted/70">Quantity {item.quantity}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-xl text-ink">
                  {order.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'}
                </h2>
                {[
                  'PAYMENT_REVIEW',
                  'CONFIRMED',
                  'PREPARING',
                  'READY',
                  'AWAITING_BALANCE',
                  'ON_HOLD',
                ].includes(order.status) ? (
                  pendingReschedule ? (
                    <Badge tone="warning" dot>
                      Change requested
                    </Badge>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setRescheduleOpen(true)}>
                      Request a change
                    </Button>
                  )
                ) : null}
              </div>

              {order.fulfilment === 'pickup' ? (
                <div className="mt-3 space-y-2 text-[0.8rem] leading-relaxed text-muted">
                  <p className="font-medium text-ink">
                    {pickupDate ? formatLongDate(pickupDate) : 'Date to be confirmed'}
                    {order.pickup?.label ? ` · ${order.pickup.label}` : ''}
                  </p>
                  <p>
                    {pickupAddress}
                  </p>
                  {order.pickup?.instructions ? (
                    <p className="text-[0.75rem] italic">Note: {order.pickup.instructions}</p>
                  ) : null}
                  <a
                    href={shopMapsUrl(shop)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-[0.68rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                  >
                    Get directions
                  </a>
                </div>
              ) : (
                <div className="mt-3 space-y-1.5 text-[0.8rem] leading-relaxed text-muted">
                  <p className="font-medium text-ink">
                    {deliveryDate ? formatLongDate(deliveryDate) : 'Date to be confirmed'}
                    {order.delivery?.window?.label
                      ? ` · ${order.delivery.window.label}`
                      : ''}
                  </p>
                  <p>
                    {order.delivery?.address?.line1}
                    {order.delivery?.address?.line2 ? `, ${order.delivery.address.line2}` : ''}
                  </p>
                  <p>
                    {order.delivery?.address?.area}
                    {order.delivery?.address?.landmark
                      ? ` · ${order.delivery.address.landmark}`
                      : ''}
                  </p>
                  <p>
                    {order.delivery?.address?.city}, {order.delivery?.address?.state}{' '}
                    {order.delivery?.address?.pincode}
                  </p>
                  {order.delivery?.address?.mapUrl ? (
                    <a
                      href={order.delivery.address.mapUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-[0.68rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                    >
                      Open delivery location
                    </a>
                  ) : null}
                  <p className="flex items-center gap-2 pt-1 text-[0.72rem]">
                    <Truck className="size-3.5 text-brand" /> {order.delivery?.eta}
                  </p>
                  {order.delivery?.instructions ? (
                    <p className="text-[0.75rem] italic">Note: {order.delivery.instructions}</p>
                  ) : null}
                </div>
              )}

              {latestReschedule ? (
                <RescheduleStatus
                  request={latestReschedule}
                  onWithdraw={withdrawReschedule}
                  withdrawing={withdrawingRequest === latestReschedule.id}
                />
              ) : null}
            </section>

            <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl text-ink">Payments</h2>
                <Badge tone={paymentMeta.tone}>{paymentMeta.label}</Badge>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-sm bg-sand/35 px-3 py-2.5">
                  <p className="text-[0.6rem] uppercase tracking-[0.12em] text-muted">Order total</p>
                  <p className="mt-1 font-display text-xl tabular-nums text-ink">{formatINR(order.total)}</p>
                </div>
                <div className="rounded-sm bg-sand/35 px-3 py-2.5">
                  <p className="text-[0.6rem] uppercase tracking-[0.12em] text-muted">Approved paid</p>
                  <p className="mt-1 font-display text-xl tabular-nums text-ink">{formatINR(order.paidAmount)}</p>
                </div>
                <div className="col-span-2 rounded-sm bg-sand/35 px-3 py-2.5 sm:col-span-1">
                  <p className="text-[0.6rem] uppercase tracking-[0.12em] text-muted">Balance due</p>
                  <p className="mt-1 font-display text-xl tabular-nums text-ink">{formatINR(order.balance)}</p>
                </div>
              </div>

              {pendingPayments.length > 0 ? (
                <Notice tone="warning" className="mt-4">
                  {pendingPayments.map((payment) => formatINR(payment.amount)).join(' + ')} submitted
                  and awaiting verification. We review payments during studio hours.
                </Notice>
              ) : null}

              {order.payments?.length ? (
                <ul className="mt-4 divide-y divide-line/50 border-t border-line/50">
                  {order.payments.map((payment) => {
                    const badge = paymentBadge(payment.status)
                    return (
                      <li key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div>
                          <p className="text-[0.76rem] font-medium capitalize text-ink">
                            {payment.kind === 'balance' ? 'Balance payment' : 'Advance payment'}
                          </p>
                          <p className="mt-0.5 text-[0.64rem] text-muted">
                            {relativeTime(payment.submittedAt)} · {payment.method}
                            {payment.utr ? ` · UTR ${payment.utr}` : ''}
                            {payment.proofName ? ` · ${payment.proofName}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-[0.78rem] tabular-nums text-ink">{formatINR(payment.amount)}</span>
                          <Badge tone={badge.tone}>{badge.label}</Badge>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : null}

              {canPayBalance ? (
                <div className="mt-4 border-t border-line/60 pt-4">
                  <Button onClick={startBalancePayment} disabled={balanceLoading} icon={QrCode}>
                    {balanceLoading ? 'Preparing…' : `Pay remaining ${formatINR(order.balance)}`}
                  </Button>
                  <p className="mt-2 text-[0.68rem] text-muted">
                    Pay by UPI and upload the screenshot. The balance is marked paid after verification.
                  </p>
                </div>
              ) : null}
            </section>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-28">
            <div className="rounded-md border border-line/70 bg-paper p-5">
              <h2 className="text-[0.64rem] font-medium uppercase tracking-[0.16em] text-muted">
                At a glance
              </h2>
              <dl className="mt-3 space-y-2 text-[0.76rem]">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="tabular-nums text-ink">{formatINR(order.subtotal)}</dd>
                </div>
                {order.discount > 0 ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Discount</dt>
                    <dd className="tabular-nums text-success">− {formatINR(order.discount)}</dd>
                  </div>
                ) : null}
                {order.fulfilment === 'delivery' ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Delivery</dt>
                    <dd className="tabular-nums text-ink">
                      {order.deliveryFee === 0 ? 'Complimentary' : formatINR(order.deliveryFee)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-3 border-t border-line/60 pt-2">
                  <dt className="text-muted">Total</dt>
                  <dd className="font-display text-xl tabular-nums text-ink">{formatINR(order.total)}</dd>
                </div>
              </dl>

              <Button variant="outline" onClick={reorder} icon={RefreshCcw} className="mt-4 w-full">
                Order again
              </Button>
              <Link
                to="/track"
                className="mt-3 block text-center text-[0.66rem] uppercase tracking-[0.14em] text-muted hover:text-brand"
              >
                Track another order
              </Link>
            </div>

            <div className="rounded-md border border-line/70 bg-paper p-5">
              <h2 className="text-[0.64rem] font-medium uppercase tracking-[0.16em] text-muted">
                Need a hand?
              </h2>
              <p className="mt-2 text-[0.75rem] leading-relaxed text-muted">
                Call the studio during opening hours, or send a message on WhatsApp and we’ll reply as
                soon as we’re away from the oven.
              </p>
              <div className="mt-3 space-y-2">
                {phoneHref(studioPhone) ? (
                  <a
                    href={phoneHref(studioPhone)}
                    className="flex items-center gap-2 text-[0.76rem] text-ink hover:text-brand"
                  >
                    <Phone className="size-3.5 text-brand" /> {studioPhone}
                  </a>
                ) : null}
                {orderWhatsApp ? (
                  <a
                    href={orderWhatsApp}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-[0.66rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                  >
                    WhatsApp the studio
                  </a>
                ) : null}
              </div>
            </div>

            {order.notes ? (
              <div className="rounded-md border border-line/70 bg-sand/30 p-5">
                <h2 className="text-[0.64rem] font-medium uppercase tracking-[0.16em] text-muted">
                  Your note
                </h2>
                <p className="mt-2 text-[0.76rem] leading-relaxed text-ink/80">{order.notes}</p>
              </div>
            ) : null}
          </aside>
        </div>
      </Container>

      <RescheduleRequestDialog
        open={rescheduleOpen}
        onClose={() => setRescheduleOpen(false)}
        order={order}
        phone={phone}
        onRequested={refreshOrder}
      />

      <PaymentDialog
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        order={order}
        instruction={paymentInstruction}
        phone={phone}
        onSubmitted={refreshOrder}
      />
    </div>
  )
}
