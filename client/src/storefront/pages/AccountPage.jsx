import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Heart,
  MapPin,
  PackageSearch,
  Sparkles,
  Star,
} from 'lucide-react'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { Badge } from '../../design-system/components/badges/Badge'
import { Button } from '../../design-system/components/buttons/Button'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { Toggle } from '../../design-system/components/forms/Toggle'
import { ProductCard } from '../components/ProductCard'
import { formatINR } from '../../design-system/utilities/money'
import { formatShortDate } from '../../design-system/utilities/dates'
import { readJSON, writeJSON } from '../../design-system/utilities/storage'
import { brand } from '../data/brand'
import { useCatalog } from '../lib/CatalogContext'
import {
  DEMO_REQUEST_CODE,
  getCustomRequests,
  lookupCustomRequest,
} from '../lib/customRequests'
import { DEMO_ORDER_CODE, getOrders } from '../lib/orders'
import { describePayment, orderStatusMeta, requestStatusMeta } from '../lib/status'
import { useWishlistStore } from '../store/wishlist'
import { cn } from '../../design-system/utilities/cn'

const PREFS_KEY = 'atelier.preferences.v1'

const tabs = [
  { id: 'orders', label: 'Orders' },
  { id: 'requests', label: 'Custom cakes' },
  { id: 'saved', label: 'Saved cakes' },
  { id: 'loyalty', label: 'Loyalty' },
  { id: 'preferences', label: 'Preferences' },
]

const defaultPreferences = {
  orderUpdates: true,
  paymentUpdates: true,
  offers: false,
  birthday: false,
  push: false,
}

const loyaltyLedger = [
  { label: 'Account created', points: 25, date: '12 Sep 2026' },
  { label: 'Daily sign-in bonus', points: 2, date: '8 Nov 2026' },
  { label: 'Completed order · Chocolate Truffle', points: 12, date: '3 Nov 2026' },
  { label: 'Referred a friend', points: 100, date: '21 Oct 2026' },
  { label: 'Birthday treat', points: 50, date: '18 Aug 2026' },
]

export function AccountPage() {
  useDocumentMeta(
    'Your account — The Cake Atelier',
    'View your cake orders, custom cake requests, saved cakes, loyalty points and notification preferences.',
  )

  const [tab, setTab] = useState('orders')
  const [preferences, setPreferences] = useState(() => ({
    ...defaultPreferences,
    ...(readJSON(PREFS_KEY, {}) ?? {}),
  }))
  const [requests, setRequests] = useState([])
  const [requestsLoading, setRequestsLoading] = useState(true)

  const orders = getOrders()
  const { getProductById } = useCatalog()
  const savedIds = useWishlistStore((state) => state.ids)
  const savedProducts = useMemo(
    () => savedIds.map((id) => getProductById(id)).filter(Boolean),
    [getProductById, savedIds],
  )

  useEffect(() => {
    writeJSON(PREFS_KEY, preferences)
  }, [preferences])

  useEffect(() => {
    let active = true
    const remembered = getCustomRequests().slice(0, 10)
    if (remembered.length === 0) {
      setRequestsLoading(false)
      return () => {
        active = false
      }
    }

    Promise.all(
      remembered.map(async (entry) => {
        try {
          return await lookupCustomRequest(entry.code, entry.phone)
        } catch {
          return entry
        }
      }),
    ).then((loaded) => {
      if (active) {
        setRequests(loaded.filter(Boolean))
        setRequestsLoading(false)
      }
    })

    return () => {
      active = false
    }
  }, [])

  function setPreference(key, value) {
    setPreferences((current) => ({ ...current, [key]: value }))
  }

  return (
    <div>
      <PageHeader
        eyebrow="Your account"
        title="Hello, Aarohi."
        description="Your cakes, requests and the little details that make ordering easier. This is a demo account stored on this device."
      />

      <Container className="py-9">
        <div className="grid gap-9 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
          <aside>
            <div className="rounded-md border border-line/70 bg-paper p-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-full bg-brand/10 font-display text-xl text-brand">
                  AS
                </span>
                <div>
                  <p className="text-[0.82rem] font-medium text-ink">Aarohi Sharma</p>
                  <p className="text-[0.66rem] text-muted">Koregaon Park, Pune</p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Badge tone="champagne">Demo account</Badge>
                <span className="text-[0.64rem] text-muted">240 points</span>
              </div>
            </div>

            <nav aria-label="Account sections" className="mt-5">
              <ul className="no-scrollbar flex gap-1 overflow-x-auto lg:flex-col">
                {tabs.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => setTab(entry.id)}
                      aria-current={tab === entry.id ? 'page' : undefined}
                      className={cn(
                        'whitespace-nowrap rounded-sm px-3 py-2.5 text-left text-[0.74rem] transition-colors lg:w-full',
                        tab === entry.id
                          ? 'bg-ink text-canvas'
                          : 'text-muted hover:bg-sand/60 hover:text-ink',
                      )}
                    >
                      {entry.label}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="mt-6 rounded-md border border-line/70 bg-sand/25 p-4">
              <p className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Studio</p>
              <p className="mt-1.5 text-[0.74rem] leading-relaxed text-ink/80">
                {brand.address.line2}, {brand.address.city}
              </p>
              <a href={brand.phoneHref} className="mt-1 block text-[0.72rem] text-brand hover:text-ink">
                {brand.phone}
              </a>
            </div>
          </aside>

          <div className="min-w-0">
            {tab === 'orders' ? (
              <section aria-labelledby="account-orders">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 id="account-orders" className="font-display text-2xl text-ink">
                      Your orders
                    </h2>
                    <p className="mt-1 text-[0.78rem] text-muted">
                      {orders.length > 0
                        ? 'Orders placed in this browser.'
                        : 'No orders saved on this device yet.'}
                    </p>
                  </div>
                  <Link
                    to="/track"
                    className="text-[0.66rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                  >
                    Track
                  </Link>
                </div>

                {orders.length === 0 ? (
                  <div className="mt-4 rounded-md border border-line/70 bg-paper/50">
                    <EmptyState
                      icon={PackageSearch}
                      title="Your first cake is waiting."
                      description="Place an order to see it here. You can also explore the sample order to see how tracking works."
                      action={
                        <div className="flex flex-wrap justify-center gap-3">
                          <Button to="/shop">Explore cakes</Button>
                          <Button to={`/order/${DEMO_ORDER_CODE}`} variant="outline">
                            View sample order
                          </Button>
                        </div>
                      }
                    />
                  </div>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {orders.map((order) => {
                      const status = orderStatusMeta[order.status] ?? orderStatusMeta.PAYMENT_REVIEW
                      const payment = describePayment(order)
                      return (
                        <li key={order.code}>
                          <Link
                            to={`/order/${order.code}`}
                            className="group flex flex-wrap items-center justify-between gap-4 rounded-md border border-line/70 bg-paper p-4 transition-colors hover:border-ink"
                          >
                            <div className="min-w-0">
                              <p className="text-[0.8rem] font-medium text-ink">{order.code}</p>
                              <p className="mt-0.5 text-[0.68rem] text-muted">
                                {formatShortDate(new Date(order.createdAt))} ·{' '}
                                {order.items.map((item) => item.name).join(', ')}
                              </p>
                              <p className="mt-1 text-[0.66rem] text-muted/70">
                                {order.pickup?.iso ? 'Pickup' : 'Delivery'} ·{' '}
                                {formatINR(order.total)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge tone={status.tone}>{status.label}</Badge>
                              <Badge tone={payment.tone}>{payment.label}</Badge>
                            </div>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            ) : null}

            {tab === 'requests' ? (
              <section aria-labelledby="account-requests">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 id="account-requests" className="font-display text-2xl text-ink">
                      Custom cake requests
                    </h2>
                    <p className="mt-1 text-[0.78rem] text-muted">
                      Bespoke briefs and their quotations.
                    </p>
                  </div>
                  <Link
                    to="/custom-cakes"
                    className="text-[0.66rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                  >
                    New request
                  </Link>
                </div>

                {requestsLoading ? (
                  <p className="mt-4 text-[0.74rem] text-muted">Loading your requests…</p>
                ) : requests.length === 0 ? (
                  <div className="mt-4 rounded-md border border-line/70 bg-paper/50">
                    <EmptyState
                      icon={Sparkles}
                      title="No custom cakes yet."
                      description="Dream up a design and send a brief. We’ll sketch and quote within 24 hours."
                      action={
                        <div className="flex flex-wrap justify-center gap-3">
                          <Button to="/custom-cakes">Start a custom cake</Button>
                          <Button to={`/custom-cakes/request/${DEMO_REQUEST_CODE}`} variant="outline">
                            View sample quotation
                          </Button>
                        </div>
                      }
                    />
                  </div>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {requests.map((request) => {
                      const meta = requestStatusMeta[request.status] ?? requestStatusMeta.NEW
                      return (
                        <li key={request.code}>
                          <Link
                            to={`/custom-cakes/request/${request.code}`}
                            className="group flex flex-wrap items-center justify-between gap-4 rounded-md border border-line/70 bg-paper p-4 transition-colors hover:border-ink"
                          >
                            <div>
                              <p className="text-[0.8rem] font-medium text-ink">{request.code}</p>
                              <p className="mt-0.5 text-[0.68rem] text-muted">
                                {request.occasion || 'Custom cake'} ·{' '}
                                {formatShortDate(new Date(request.createdAt))}
                              </p>
                            </div>
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )}

                <Link
                  to={`/custom-cakes/request/${DEMO_REQUEST_CODE}`}
                  className="mt-4 inline-block text-[0.66rem] uppercase tracking-[0.12em] text-muted hover:text-brand"
                >
                  See a sample quotation →
                </Link>
              </section>
            ) : null}

            {tab === 'saved' ? (
              <section aria-labelledby="account-saved">
                <h2 id="account-saved" className="font-display text-2xl text-ink">
                  Saved cakes
                </h2>
                <p className="mt-1 text-[0.78rem] text-muted">
                  A shortlist for the next celebration.
                </p>

                {savedProducts.length === 0 ? (
                  <div className="mt-4 rounded-md border border-line/70 bg-paper/50">
                    <EmptyState
                      icon={Heart}
                      title="Nothing saved yet."
                      description="Tap the heart on any cake to keep it here for later."
                      action={<Button to="/shop">Explore the collection</Button>}
                    />
                  </div>
                ) : (
                  <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-6 lg:grid-cols-3">
                    {savedProducts.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                  </div>
                )}
              </section>
            ) : null}

            {tab === 'loyalty' ? (
              <section aria-labelledby="account-loyalty">
                <h2 id="account-loyalty" className="font-display text-2xl text-ink">
                  Loyalty
                </h2>
                <p className="mt-1 text-[0.78rem] text-muted">
                  Little rewards for the cakes you already love.
                </p>

                <div className="mt-4 rounded-md border border-line/70 bg-brand p-6 text-white">
                  <p className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-white/65">
                    Points balance
                  </p>
                  <div className="mt-2 flex items-end gap-3">
                    <p className="font-display text-6xl leading-none">240</p>
                    <p className="pb-1.5 text-[0.72rem] text-white/60">points</p>
                  </div>
                  <div className="mt-4 h-1 w-full rounded-full bg-white/20">
                    <div className="h-1 rounded-full bg-white" style={{ width: '48%' }} />
                  </div>
                  <p className="mt-2 text-[0.7rem] text-white/65">
                    260 points until your next ₹250 reward.
                  </p>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-md border border-line/70 bg-paper p-5">
                    <p className="flex items-center gap-2 text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
                      <Star className="size-3.5 text-brand" /> How points work
                    </p>
                    <ul className="mt-3 space-y-2 text-[0.74rem] leading-relaxed text-muted">
                      <li>+25 when you create an account</li>
                      <li>+2 for your first sign-in each day</li>
                      <li>+1 for every ₹100 on completed orders</li>
                      <li>+100 when a referred friend orders</li>
                    </ul>
                  </div>

                  <div className="rounded-md border border-line/70 bg-paper p-5">
                    <p className="text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
                      Recent activity
                    </p>
                    <ul className="mt-3 divide-y divide-line/50">
                      {loyaltyLedger.map((entry) => (
                        <li key={entry.label} className="flex items-start justify-between gap-3 py-2 first:pt-0">
                          <div>
                            <p className="text-[0.72rem] text-ink">{entry.label}</p>
                            <p className="text-[0.62rem] text-muted">{entry.date}</p>
                          </div>
                          <span className="text-[0.7rem] tabular-nums text-success">+{entry.points}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <p className="mt-4 text-[0.66rem] leading-relaxed text-muted/70">
                  Demo loyalty data. In production, points are an immutable ledger: awarded only on
                  completed orders, reversed for refunds, and redeemed at checkout with configurable limits.
                </p>
              </section>
            ) : null}

            {tab === 'preferences' ? (
              <section aria-labelledby="account-preferences">
                <h2 id="account-preferences" className="font-display text-2xl text-ink">
                  Preferences
                </h2>
                <p className="mt-1 text-[0.78rem] text-muted">
                  Choose what the studio sends you. Transactional updates and marketing are kept separate.
                </p>

                <div className="mt-4 rounded-md border border-line/70 bg-paper">
                  <div className="border-b border-line/60 px-5 py-4">
                    <p className="text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
                      Notifications
                    </p>
                  </div>
                  <ul className="divide-y divide-line/50">
                    {[
                      { key: 'orderUpdates', label: 'Order updates', hint: 'Confirmation, preparation and pickup.' },
                      { key: 'paymentUpdates', label: 'Payment updates', hint: 'Advance and balance verification.' },
                      { key: 'offers', label: 'Occasional offers', hint: 'Seasonal cakes and studio news.' },
                      { key: 'birthday', label: 'Birthday treat', hint: 'A small offer around your birthday.' },
                      { key: 'push', label: 'Browser notifications', hint: 'Requires browser permission.' },
                    ].map((entry) => (
                      <li key={entry.key} className="flex items-center justify-between gap-5 px-5 py-3.5">
                        <div>
                          <p className="text-[0.78rem] text-ink">{entry.label}</p>
                          <p className="mt-0.5 text-[0.66rem] text-muted">{entry.hint}</p>
                        </div>
                        <Toggle
                          checked={Boolean(preferences[entry.key])}
                          onChange={(value) => setPreference(entry.key, value)}
                          label={entry.label}
                        />
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-md border border-line/70 bg-paper p-5">
                    <p className="text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
                      Contact details
                    </p>
                    <ul className="mt-3 space-y-2 text-[0.76rem] text-muted">
                      <li>
                        <span className="block text-[0.62rem] uppercase tracking-[0.1em] text-muted/70">Name</span>
                        Aarohi Sharma
                      </li>
                      <li>
                        <span className="block text-[0.62rem] uppercase tracking-[0.1em] text-muted/70">Phone</span>
                        +91 98220 11456
                      </li>
                      <li>
                        <span className="block text-[0.62rem] uppercase tracking-[0.1em] text-muted/70">Email</span>
                        aarohi@example.com
                      </li>
                    </ul>
                    <p className="mt-3 text-[0.64rem] text-muted/65">
                      Demo profile. Profile editing arrives with the accounts backend.
                    </p>
                  </div>

                  <div className="rounded-md border border-line/70 bg-paper p-5">
                    <p className="flex items-center gap-2 text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
                      <MapPin className="size-3.5 text-brand" /> Saved address
                    </p>
                    <address className="mt-3 text-[0.76rem] not-italic leading-relaxed text-muted">
                      Flat 4, Rose Court
                      <br />
                      Lane 6, Koregaon Park
                      <br />
                      Pune 411001
                    </address>
                    <p className="mt-3 text-[0.64rem] text-muted/65">Demo address for checkout autofill.</p>
                  </div>
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </Container>
    </div>
  )
}
