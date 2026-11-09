import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, PackageSearch, Search } from 'lucide-react'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { Button } from '../../design-system/components/buttons/Button'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Badge } from '../../design-system/components/badges/Badge'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { formatINR } from '../../design-system/utilities/money'
import { formatShortDate } from '../../design-system/utilities/dates'
import { shopApi } from '../lib/api'
import { getRememberedOrderSummaries, rememberOrderPhone } from '../lib/orderAccess'
import { isPhoneValid } from '../lib/pricing'
import { findOrder, getOrders, DEMO_ORDER_CODE } from '../lib/orders'
import { DEMO_REQUEST_CODE, lookupCustomRequest } from '../lib/customRequests'
import { describePayment, orderStatusMeta } from '../lib/status'

export function TrackPage() {
  useDocumentMeta(
    'Track an order — The Cake Atelier',
    'Look up a cake order or custom cake request using the reference from your confirmation.',
  )

  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [loading, setLoading] = useState(false)
  const apiOrders = getRememberedOrderSummaries()
  const localOrders = getOrders().filter(
    (order) => !apiOrders.some((entry) => entry.code === order.code),
  )
  const orders = [...apiOrders, ...localOrders].sort(
    (a, b) => new Date(b.createdAt ?? 0) - new Date(a.createdAt ?? 0),
  )

  async function lookup(event) {
    event.preventDefault()
    const cleaned = code.trim().toUpperCase()
    if (!cleaned) {
      setError('Enter your order or request code.')
      return
    }

    if (cleaned === DEMO_REQUEST_CODE) {
      navigate(`/custom-cakes/request/${cleaned}`)
      return
    }

    const isRequest = cleaned.startsWith('REQ-')
    if (!isRequest) {
      const order = findOrder(cleaned)
      if (order) {
        navigate(`/order/${order.code}`)
        return
      }
    }

    const customerPhone = phone.replace(/\D/g, '').slice(-10)
    if (!isPhoneValid(customerPhone)) {
      setPhoneError(
        isRequest
          ? 'Enter the 10-digit mobile number used for the custom request.'
          : 'Enter the 10-digit mobile number used for the order.',
      )
      return
    }

    setPhoneError('')
    setError('')
    setLoading(true)
    try {
      if (isRequest) {
        await lookupCustomRequest(cleaned, customerPhone)
        navigate(`/custom-cakes/request/${cleaned}`)
        return
      }

      await shopApi.lookupOrder(cleaned, customerPhone)
      rememberOrderPhone(cleaned, customerPhone)
      navigate(`/order/${cleaned}`, { state: { phone: customerPhone } })
    } catch (lookupError) {
      setError(
        lookupError?.message ||
          `We couldn’t find that ${isRequest ? 'request' : 'order'}. Check the code and try again.`,
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Order care"
        title="Track your order"
        description="Enter the reference from your order confirmation to see progress, payment status and pickup details. Custom cake requests work here too."
      />

      <Container className="py-10">
        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
          <section className="rounded-md border border-line/70 bg-paper p-6 sm:p-8">
            <h2 className="font-display text-2xl text-ink">Find an order</h2>
            <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted">
              Your order code looks like <span className="font-medium text-ink">ATL-2611-0142</span>.
              Custom requests start with <span className="font-medium text-ink">REQ-</span>.
            </p>

            <form onSubmit={lookup} className="mt-5 space-y-4" noValidate>
              <Field label="Order or request code" htmlFor="track-code" error={error} errorId="track-error">
                <Input
                  id="track-code"
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value)
                    if (error) setError('')
                  }}
                  placeholder="ATL-2611-0142"
                  autoComplete="off"
                  invalid={Boolean(error)}
                  aria-describedby={error ? 'track-error' : undefined}
                  className="uppercase tracking-[0.04em]"
                />
              </Field>
              <Field
                label="Mobile number"
                htmlFor="track-phone"
                hint="The number you used at checkout."
                error={phoneError}
                errorId="track-phone-error"
              >
                <Input
                  id="track-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(event) => {
                    setPhone(event.target.value)
                    if (phoneError) setPhoneError('')
                  }}
                  placeholder="98200 00000"
                  autoComplete="tel"
                  invalid={Boolean(phoneError)}
                  aria-describedby={phoneError ? 'track-phone-error' : undefined}
                />
              </Field>
              <Button type="submit" className="w-full" icon={Search} disabled={loading}>
                {loading ? 'Looking up…' : 'Track order'}
              </Button>
            </form>

            <div className="mt-6 border-t border-line/60 pt-5">
              <p className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Just looking?</p>
              <Link
                to={`/order/${DEMO_ORDER_CODE}`}
                className="mt-2 flex items-center justify-between gap-3 rounded-md border border-line/70 bg-sand/25 px-4 py-3 transition-colors hover:border-ink"
              >
                <span>
                  <span className="block text-[0.78rem] font-medium text-ink">View a sample order</span>
                  <span className="mt-0.5 block text-[0.68rem] text-muted">
                    {DEMO_ORDER_CODE} · in the kitchen, partially paid
                  </span>
                </span>
                <ArrowRight className="size-4 text-muted" />
              </Link>
            </div>
          </section>

          <section>
            <h2 className="font-display text-2xl text-ink">On this device</h2>
            <p className="mt-1.5 text-[0.8rem] text-muted">
              Orders placed in this browser appear here. No account needed.
            </p>

            {orders.length === 0 ? (
              <div className="mt-4 rounded-md border border-line/70 bg-paper/50">
                <EmptyState
                  compact
                  icon={PackageSearch}
                  title="No saved orders yet"
                  description="Place an order and its tracking page will appear here automatically."
                  action={
                    <Button to="/shop" variant="outline">
                      Explore cakes
                    </Button>
                  }
                />
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {orders.slice(0, 5).map((order) => {
                  const status = orderStatusMeta[order.status] ?? orderStatusMeta.PAYMENT_REVIEW
                  const payment = describePayment(order)
                  return (
                    <li key={order.code}>
                      <Link
                        to={`/order/${order.code}`}
                        className="group flex flex-wrap items-center justify-between gap-3 rounded-md border border-line/70 bg-paper px-4 py-3.5 transition-colors hover:border-ink"
                      >
                        <div className="min-w-0">
                          <p className="text-[0.78rem] font-medium text-ink">{order.code}</p>
                          <p className="mt-0.5 text-[0.66rem] text-muted">
                            {formatShortDate(new Date(order.createdAt))} ·{' '}
                            {order.items.map((item) => item.name).join(', ')}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={status.tone}>{status.label}</Badge>
                          <Badge tone={payment.tone} className="hidden sm:inline-flex">
                            {formatINR(order.total)}
                          </Badge>
                        </div>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </Container>
    </div>
  )
}
