import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Banknote, CheckCircle2, Copy, Loader2, Pencil, QrCode, RefreshCw, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { formatINR } from '../design-system/utilities/money'
import { formatLongDate, fromISODate } from '../design-system/utilities/dates'
import { copyText } from '../design-system/utilities/clipboard'
import { generateQrDataUrl } from '../storefront/lib/upi'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

function upiIdFromUri(uri) {
  if (!uri) return ''
  try {
    return new URL(uri).searchParams.get('pa') ?? ''
  } catch {
    const match = uri.match(/[?&]pa=([^&]+)/)
    return match ? decodeURIComponent(match[1]) : ''
  }
}

function scheduleLabel(order) {
  if (order.fulfilment === 'DELIVERY' && order.delivery?.date) {
    return `Deliver ${formatLongDate(fromISODate(order.delivery.date))}${order.delivery.window?.label ? ` · ${order.delivery.window.label}` : ''}`
  }
  if (order.pickup?.date) {
    return `Collect ${formatLongDate(fromISODate(order.pickup.date))}${order.pickup.window?.label ? ` · ${order.pickup.window.label}` : ''}`
  }
  return 'Date to be confirmed'
}

export function AdminReadyOrdersPage() {
  const { can } = useAdminAuth()
  const navigate = useNavigate()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [collection, setCollection] = useState(null)
  const [method, setMethod] = useState('CASH')
  const [qr, setQr] = useState('')
  const [adjusting, setAdjusting] = useState(null)
  const [adjustRupees, setAdjustRupees] = useState('')
  const [adjustNote, setAdjustNote] = useState('')

  const canCollect = can('payments.verify')
  const canComplete = can('orders.update_status')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setOrders(await adminApi.listReadyOrders())
    } catch (loadError) {
      setError(loadError?.message || 'Ready orders could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    let active = true
    setQr('')
    if (!collection?.payment?.upiUri) return undefined
    generateQrDataUrl(collection.payment.upiUri, { size: 520 })
      .then((url) => {
        if (active) setQr(url)
      })
      .catch(() => {
        if (active) setQr('')
      })
    return () => {
      active = false
    }
  }, [collection?.payment?.upiUri])

  async function openCollection(order) {
    setBusy(order.code)
    setError('')
    try {
      const result = await adminApi.requestReadyBalance(order.code)
      setCollection({ ...result, code: order.code })
      setMethod(result.payment?.status === 'PENDING' ? 'ONLINE' : 'CASH')
    } catch (requestError) {
      if (requestError?.code === 'BALANCE_SETTLED') {
        toast.success('This order is already fully paid.')
        await load()
      } else {
        setError(requestError?.message || 'The balance QR could not be prepared.')
      }
    } finally {
      setBusy('')
    }
  }

  async function collect() {
    if (!collection?.code) return
    setBusy(collection.code)
    setError('')
    try {
      await adminApi.collectReadyBalance(collection.code, method)
      toast.success(method === 'CASH' ? 'Cash balance recorded' : 'Online balance recorded')
      setCollection(null)
      await load()
    } catch (collectError) {
      setError(collectError?.message || 'The balance could not be recorded.')
    } finally {
      setBusy('')
    }
  }

  function openAdjust(order) {
    const balance = Math.max(0, order.totals.totalPaise - order.totals.paidPaise)
    setAdjusting(order)
    setAdjustRupees(String(Math.round(balance / 100)))
    setAdjustNote('')
  }

  async function saveAdjustment() {
    if (!adjusting) return
    setBusy(adjusting.code)
    setError('')
    try {
      await adminApi.adjustReadyBalance(
        adjusting.code,
        Math.round(Number(adjustRupees || 0) * 100),
        adjustNote.trim() || undefined,
      )
      toast.success('Remaining amount updated')
      setAdjusting(null)
      await load()
    } catch (adjustError) {
      setError(adjustError?.message || 'The balance could not be adjusted.')
    } finally {
      setBusy('')
    }
  }

  async function complete(order) {
    setBusy(order.code)
    setError('')
    try {
      await adminApi.completeReadyOrder(order.code, `${order.fulfilment === 'DELIVERY' ? 'Delivered' : 'Picked up'} at the counter`)
      toast.success(order.fulfilment === 'DELIVERY' ? 'Order marked delivered' : 'Order marked picked up')
      await load()
    } catch (completeError) {
      setError(completeError?.message || 'The order could not be completed.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="pb-16">
      <Container className="pt-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <Eyebrow rule>Collection desk</Eyebrow>
            <h1 className="mt-4 font-display text-4xl text-ink sm:text-5xl">Ready orders</h1>
            <p className="mt-3 max-w-2xl text-[0.86rem] leading-relaxed text-muted">
              Cakes that are ready to leave the studio. Take any remaining balance by cash or
              generate an amount-specific UPI QR, then mark the order picked up or delivered.
            </p>
          </div>
          <Button variant="outline" icon={RefreshCw} onClick={load} loading={loading}>
            Refresh
          </Button>
        </div>

        {error ? (
          <Notice tone="warning" className="mt-6">
            {error}
          </Notice>
        ) : null}

        {loading && orders.length === 0 ? (
          <div className="mt-10 flex items-center gap-3 text-[0.72rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" /> Loading ready orders
          </div>
        ) : null}

        {!loading && orders.length === 0 ? (
          <EmptyState
            className="mt-8 rounded-md border border-line/70 bg-paper"
            icon={CheckCircle2}
            title="Nothing waiting at the counter"
            description="When the kitchen marks an order ready, it appears here with its balance and handoff details."
            action={
              <Button variant="outline" onClick={() => navigate('/admin/kitchen')}>
                Open kitchen board
              </Button>
            }
          />
        ) : null}

        <div className="mt-7 grid gap-4 lg:grid-cols-2">
          {orders.map((order) => {
            const paid = order.totals.paidPaise >= order.totals.totalPaise
            const balance = Math.max(0, order.totals.totalPaise - order.totals.paidPaise)
            return (
              <article key={order.id} className="rounded-md border border-line/70 bg-paper p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-2xl text-ink">{order.code}</p>
                    <p className="mt-1 text-[0.78rem] text-muted">
                      {order.customer.name} · {order.customer.phone}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={order.fulfilment === 'DELIVERY' ? 'info' : 'brand'}>
                      {order.fulfilment === 'DELIVERY' ? 'Delivery' : 'Pickup'}
                    </Badge>
                    <Badge tone={paid ? 'success' : 'warning'}>
                      {paid ? 'Paid in full' : `${formatINR(balance)} due`}
                    </Badge>
                  </div>
                </div>

                <p className="mt-4 text-[0.8rem] font-medium text-ink">{scheduleLabel(order)}</p>
                {order.fulfilment === 'DELIVERY' && order.delivery?.address ? (
                  <div className="mt-2 text-[0.72rem] leading-relaxed text-muted">
                    <p>
                      {order.delivery.address.line1}
                      {order.delivery.address.line2 ? `, ${order.delivery.address.line2}` : ''}
                    </p>
                    <p>
                      {order.delivery.address.area}
                      {order.delivery.address.city ? `, ${order.delivery.address.city}` : ''}{' '}
                      {order.delivery.address.pincode}
                    </p>
                    {order.delivery.address.mapUrl ? (
                      <a
                        href={order.delivery.address.mapUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-block text-[0.64rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                      >
                        Open Google Maps location
                      </a>
                    ) : null}
                  </div>
                ) : null}
                {order.fulfilment === 'PICKUP' && order.pickup?.address ? (
                  <p className="mt-2 text-[0.72rem] leading-relaxed text-muted">
                    Pickup at: {order.pickup.address}
                  </p>
                ) : null}
                <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">
                  {order.items.reduce((sum, item) => sum + item.quantity, 0)} items ·{' '}
                  {order.items.map((item) => item.name).join(', ')}
                </p>
                {order.balancePayment ? (
                  <Notice tone="neutral" className="mt-3 text-[0.72rem]">
                    Balance QR prepared · reference {order.balancePayment.reference}
                  </Notice>
                ) : null}

                <div className="mt-5 flex flex-wrap gap-2 border-t border-line/60 pt-4">
                  {!paid ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Pencil}
                      onClick={() => openAdjust(order)}
                      disabled={!canCollect || busy === order.code}
                    >
                      Adjust due
                    </Button>
                  ) : null}
                  {!paid ? (
                    <Button
                      size="sm"
                      icon={QrCode}
                      onClick={() => openCollection(order)}
                      loading={busy === order.code}
                      disabled={!canCollect}
                    >
                      Collect balance
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant={paid ? 'primary' : 'outline'}
                    icon={CheckCircle2}
                    onClick={() => complete(order)}
                    loading={busy === order.code}
                    disabled={!canComplete || !paid}
                  >
                    {order.fulfilment === 'DELIVERY' ? 'Mark delivered' : 'Mark picked up'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => navigate(`/admin/orders?q=${encodeURIComponent(order.code)}`)}
                  >
                    Open order
                  </Button>
                </div>
                {!paid && !canCollect ? (
                  <p className="mt-2 text-[0.68rem] text-muted">
                    Your role can view the order but cannot record payments.
                  </p>
                ) : null}
              </article>
            )
          })}
        </div>
      </Container>

      <Dialog
        open={Boolean(adjusting)}
        onClose={() => setAdjusting(null)}
        title={`Adjust remaining amount · ${adjusting?.code ?? ''}`}
        description="Reduce the amount still due as an extra discount. The change is recorded in the order history and totals."
        size="sm"
      >
        <div className="space-y-4 p-5 sm:p-6">
          <Field
            label="Remaining amount (₹)"
            htmlFor="adjust-balance"
            hint="Set the final amount the customer pays. Lower it to give a discount."
          >
            <Input
              id="adjust-balance"
              type="number"
              min="0"
              step="1"
              value={adjustRupees}
              onChange={(event) => setAdjustRupees(event.target.value)}
            />
          </Field>
          <Field label="Reason" htmlFor="adjust-note" optional>
            <Input
              id="adjust-note"
              value={adjustNote}
              maxLength={300}
              placeholder="Goodwill for the delay"
              onChange={(event) => setAdjustNote(event.target.value)}
            />
          </Field>
          {adjusting ? (
            <p className="text-[0.72rem] text-muted">
              Currently due: {formatINR(Math.max(0, adjusting.totals.totalPaise - adjusting.totals.paidPaise))}
            </p>
          ) : null}
          <Button className="w-full" onClick={saveAdjustment} loading={busy === adjusting?.code}>
            Save adjusted amount
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(collection)}
        onClose={() => setCollection(null)}
        title={`Balance · ${collection?.code ?? ''}`}
        description="Take cash at the counter or let the customer scan the amount-specific UPI QR."
        size="sm"
      >
        <div className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-line/70 bg-sand/25 px-4 py-3">
            <span className="text-[0.7rem] uppercase tracking-[0.14em] text-muted">Amount due</span>
            <span className="font-display text-2xl tabular-nums text-ink">
              {formatINR(collection?.payment?.amountPaise ?? 0)}
            </span>
          </div>

          <Field label="Payment method">
            <Select value={method} onChange={(event) => setMethod(event.target.value)}>
              <option value="CASH">Cash at the counter</option>
              <option value="ONLINE">Online / UPI (received)</option>
            </Select>
          </Field>

          {collection?.payment?.upiUri ? (
            <div className="rounded-md border border-line/70 bg-paper p-4 text-center">
              {qr ? (
                <img
                  src={qr}
                  alt={`UPI QR for ${formatINR(collection.payment.amountPaise)}`}
                  className="mx-auto w-48 rounded-sm border border-line bg-white p-2"
                />
              ) : (
                <div className="mx-auto flex h-48 w-48 items-center justify-center text-[0.7rem] text-muted">
                  Preparing QR…
                </div>
              )}
              <p className="mt-2 text-[0.7rem] text-muted">
                Reference {collection.payment.reference}
              </p>
              <p className="mt-1 text-[0.76rem] font-medium text-ink">
                {upiIdFromUri(collection.payment.upiUri)}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  icon={Copy}
                  onClick={async () => {
                    const copied = await copyText(collection.payment.upiUri)
                    if (copied) toast.success('UPI payment link copied')
                    else toast.error('Could not copy the payment link')
                  }}
                >
                  Copy link
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  icon={Smartphone}
                  href={collection.payment.upiUri}
                >
                  Open UPI
                </Button>
              </div>
            </div>
          ) : (
            <Notice tone="warning">
              Add a UPI ID in Settings to generate a scannable balance QR. Cash collection still
              works.
            </Notice>
          )}

          <Button className="w-full" icon={Banknote} onClick={collect} loading={busy === collection?.code}>
            {method === 'CASH' ? 'Record cash received' : 'Record online payment received'}
          </Button>
          <p className="text-[0.68rem] leading-relaxed text-muted">
            Recording a balance writes an approved payment to the order ledger. Complete the order
            only after handoff.
          </p>
        </div>
      </Dialog>
    </div>
  )
}
