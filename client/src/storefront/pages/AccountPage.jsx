import { useEffect, useMemo, useState } from 'react'
import { Link } from '../lib/router'
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Check,
  Copy,
  Gift,
  Heart,
  Loader2,
  LogOut,
  MapPin,
  PackageSearch,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { Badge } from '../../design-system/components/badges/Badge'
import { Button } from '../../design-system/components/buttons/Button'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { Notice } from '../../design-system/components/feedback/Notice'
import { Dialog } from '../../design-system/components/overlays/Dialog'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Textarea } from '../../design-system/components/forms/Textarea'
import { Toggle } from '../../design-system/components/forms/Toggle'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { ProductCard } from '../components/ProductCard'
import { GoogleSignInButton } from '../components/GoogleSignInButton'
import { formatINR, formatINRPrecise } from '../../design-system/utilities/money'
import { formatShortDate } from '../../design-system/utilities/dates'
import { copyText } from '../../design-system/utilities/clipboard'
import { useCatalog } from '../lib/CatalogContext'
import { phoneHref, shopAddressLines, shopPhone } from '../lib/shopDetails'
import { useCustomerAuth } from '../lib/CustomerAuthContext'
import { storefrontPath } from '../../lib/tenant'
import {
  getCustomRequests,
  lookupCustomRequest,
} from '../lib/customRequests'
import { rememberOrderPhone } from '../lib/orderAccess'
import { describePayment, orderStatusMeta, requestStatusMeta } from '../lib/status'
import { useWishlistStore } from '../store/wishlist'
import { cn } from '../../design-system/utilities/cn'

const CONSENT_COPY = {
  TERMS: { label: 'Terms & conditions', hint: 'Required to keep your account open.' },
  PRIVACY: { label: 'Privacy policy', hint: 'How the studio stores and uses your details.' },
  TRANSACTIONAL: { label: 'Order & payment updates', hint: 'Required for order confirmations.' },
  MARKETING: { label: 'Offers & studio news', hint: 'Seasonal cakes and occasional offers.' },
  BIRTHDAY: { label: 'Birthday treat', hint: 'A small reward around your birthday.' },
  PUSH: { label: 'Browser notifications', hint: 'Requires browser permission.' },
}

const TABS = [
  { id: 'orders', label: 'Orders', icon: PackageSearch },
  { id: 'loyalty', label: 'Loyalty', icon: Star },
  { id: 'referrals', label: 'Referrals', icon: Gift },
  { id: 'addresses', label: 'Addresses', icon: MapPin },
  { id: 'profile', label: 'Profile & privacy', icon: ShieldCheck },
  { id: 'requests', label: 'Custom cakes', icon: Sparkles },
  { id: 'saved', label: 'Saved cakes', icon: Heart },
]

function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

function formatPoints(points) {
  return Number(points ?? 0).toLocaleString('en-IN')
}

export function AccountPage() {
  const { shop } = useCatalog()
  const studioAddress = shopAddressLines(shop).join(', ')
  const studioPhone = shopPhone(shop)
  useDocumentMeta(
    `Your account — ${shop?.name || 'The Cake Atelier'}`,
    'Sign in to see your cake orders, addresses, loyalty points, referrals and consent preferences.',
  )

  const auth = useCustomerAuth()
  const [tab, setTab] = useState('orders')

  if (auth.status === 'loading') {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <p className="flex items-center gap-3 text-[0.7rem] uppercase tracking-[0.2em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" /> Opening your account
        </p>
      </div>
    )
  }

  if (auth.status !== 'authenticated' || !auth.customer) {
    return <SignedOutPanel />
  }

  const { customer, loyalty, consents, addresses, referral, stats, logout, refresh, api } = auth

  return (
    <div>
      <PageHeader
        eyebrow="Your account"
        title={`Hello, ${customer.name.split(' ')[0]}.`}
        description="Your cakes, addresses, points and privacy choices in one place."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="champagne" dot>
              {formatPoints(loyalty?.balance)} points
            </Badge>
            <Button to="/account/notifications" variant="outline" size="sm" icon={Bell}>
              Notifications
            </Button>
          </div>
        }
      />

      <Container className="py-6 sm:py-9">
        <nav aria-label="Account sections" className="-mx-1 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ul className="flex w-max min-w-full gap-1.5 lg:gap-2">
            {TABS.map((entry) => (
              <li key={entry.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => setTab(entry.id)}
                  aria-current={tab === entry.id ? 'page' : undefined}
                  className={cn(
                    'inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2.5 text-[0.74rem] transition-colors',
                    tab === entry.id
                      ? 'border-ink bg-ink text-canvas'
                      : 'border-line bg-paper text-muted hover:border-ink/40 hover:text-ink',
                  )}
                >
                  <entry.icon className="size-3.5 shrink-0" strokeWidth={1.7} />
                  {entry.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="grid min-w-0 gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12">
          <aside>
            <div className="rounded-md border border-line/70 bg-paper p-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-full bg-brand/10 font-display text-xl text-brand">
                  {initials(customer.name) || 'CA'}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[0.82rem] font-medium text-ink">{customer.name}</p>
                  <p className="truncate text-[0.66rem] text-muted">{customer.email}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge tone="champagne">{formatPoints(loyalty?.balance)} pts</Badge>
                <span className="text-[0.64rem] text-muted">
                  {stats.orders} {stats.orders === 1 ? 'order' : 'orders'}
                </span>
              </div>
            </div>

            <div className="mt-5 rounded-md border border-line/70 bg-sand/25 p-4">
              <p className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Studio</p>
              <p className="mt-1.5 text-[0.74rem] leading-relaxed text-ink/80">
                {studioAddress}
              </p>
              {phoneHref(studioPhone) ? (
                <a
                  href={phoneHref(studioPhone)}
                  className="mt-1 block text-[0.72rem] text-brand hover:text-ink"
                >
                  {studioPhone}
                </a>
              ) : null}
            </div>

            <button
              type="button"
              onClick={async () => {
                await logout()
                toast.success('Signed out', { description: 'Your saved cakes stay on this device.' })
              }}
              className="mt-4 inline-flex items-center gap-2 text-[0.66rem] uppercase tracking-[0.14em] text-muted transition-colors hover:text-danger"
            >
              <LogOut className="size-3.5" /> Sign out
            </button>
          </aside>

          <div className="min-w-0">
            {tab === 'orders' ? <OrdersPanel api={api} phone={customer.phone} /> : null}
            {tab === 'loyalty' ? <LoyaltyPanel api={api} loyalty={loyalty} /> : null}
            {tab === 'referrals' ? (
              <ReferralsPanel
                api={api}
                referral={referral}
                refresh={refresh}
                completedOrders={stats.completedOrders ?? 0}
              />
            ) : null}
            {tab === 'addresses' ? (
              <AddressesPanel api={api} addresses={addresses} refresh={refresh} customer={customer} />
            ) : null}
            {tab === 'profile' ? (
              <ProfilePanel
                api={api}
                customer={customer}
                consents={consents}
                refresh={refresh}
                onSignOut={logout}
              />
            ) : null}
            {tab === 'requests' ? <RequestsPanel /> : null}
            {tab === 'saved' ? <SavedPanel /> : null}
          </div>
        </div>
      </Container>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Signed out                                                          */
/* ------------------------------------------------------------------ */

function SignedOutPanel() {
  return (
    <div>
      <PageHeader
        eyebrow="Your account"
        title="A table kept for you."
        description="Sign in to see your orders and points, keep delivery addresses ready, and choose exactly what the studio may send you."
      />

      <Container className="py-10">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
          <div className="lg:pt-2">
            <Eyebrow rule className="mb-6">
              Why sign in
            </Eyebrow>
            <h2 className="font-display text-3xl leading-tight text-ink sm:text-4xl">
              Every celebration, remembered.
            </h2>
            <p className="mt-4 max-w-md text-[0.92rem] leading-relaxed text-muted">
              One quiet place for your cake history, saved addresses and the little rewards that
              come with ordering again.
            </p>

            <ul className="mt-8 space-y-4">
              {[
                { icon: PackageSearch, title: 'Order history', copy: 'Every cake, quotation and payment in one timeline.' },
                { icon: Star, title: 'Loyalty points', copy: 'Welcome points, daily sign-ins and points on completed orders.' },
                { icon: MapPin, title: 'Saved addresses', copy: 'Pick a delivery address at checkout instead of retyping it.' },
                { icon: ShieldCheck, title: 'Privacy that is explicit', copy: 'Marketing and birthday messages are separate, revocable choices.' },
              ].map((entry) => (
                <li key={entry.title} className="flex gap-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
                    <entry.icon className="size-4.5" strokeWidth={1.6} />
                  </span>
                  <div>
                    <p className="text-[0.82rem] font-medium text-ink">{entry.title}</p>
                    <p className="mt-0.5 text-[0.76rem] leading-relaxed text-muted">{entry.copy}</p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-9 rounded-md border border-champagne/50 bg-champagne/[0.14] p-5">
              <p className="flex items-center gap-2 text-[0.66rem] font-medium uppercase tracking-[0.15em] text-ink">
                <Gift className="size-3.5 text-brand" /> Welcome gift
              </p>
              <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted">
                25 points when you create an account, plus 2 points each day you visit. Points redeem
                against cakes, never delivery fees.
              </p>
            </div>
          </div>

          <div className="rounded-md border border-line/70 bg-paper p-6 shadow-soft sm:p-8">
            <p className="text-[0.6rem] font-medium uppercase tracking-[0.16em] text-brand">
              Google account
            </p>
            <h2 className="mt-2 font-display text-2xl text-ink">Continue with Google</h2>
            <p className="mt-2 text-[0.78rem] leading-relaxed text-muted">
              Use your Google account to sign in or create your customer account. Your orders and
              custom cake requests stay linked to it.
            </p>
            <GoogleSignInButton className="mt-6" label="Continue with Google" />
            <p className="mt-4 text-center text-[0.66rem] leading-relaxed text-muted">
              By continuing, you agree to our{' '}
              <Link to="/policies/terms" className="text-ink underline underline-offset-4">
                terms & conditions
              </Link>{' '}
              and{' '}
              <Link to="/policies/privacy" className="text-ink underline underline-offset-4">
                privacy policy
              </Link>
              .
            </p>
            <div className="mt-5 flex items-center justify-between gap-3 border-t border-line/60 pt-4 text-[0.66rem] text-muted">
              <span>No password needed</span>
              <Link to="/policies/privacy" className="hover:text-brand">
                How we use your data
              </Link>
            </div>
          </div>
        </div>
      </Container>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Panel shell                                                         */
/* ------------------------------------------------------------------ */

function PanelHeading({ title, description, action }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-2xl text-ink">{title}</h2>
        {description ? <p className="mt-1 text-[0.78rem] text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  )
}

function PanelLoader() {
  return (
    <p className="mt-5 flex items-center gap-2 text-[0.76rem] text-muted">
      <Loader2 className="size-3.5 animate-spin" /> Loading…
    </p>
  )
}

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */

function OrdersPanel({ api, phone }) {
  const [orders, setOrders] = useState([])
  const [meta, setMeta] = useState(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [openCode, setOpenCode] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api
      .listOrders(page, 8)
      .then((result) => {
        if (!active) return
        setOrders(result.orders)
        setMeta(result.meta)
      })
      .catch((loadError) => {
        if (active) setError(loadError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [api, page])

  return (
    <section aria-labelledby="account-orders">
      <PanelHeading
        title="Your orders"
        description="Cakes ordered with this account, newest first."
      />

      {loading ? <PanelLoader /> : null}
      {error ? (
        <Notice tone="warning" className="mt-4">
          {error}
        </Notice>
      ) : null}

      {!loading && !error && orders.length === 0 ? (
        <div className="mt-4 rounded-md border border-line/70 bg-paper/50">
          <EmptyState
            icon={PackageSearch}
            title="Your first cake is waiting."
            description="Orders placed while signed in appear here with their payment and preparation status."
            action={<Button to="/shop">Explore cakes</Button>}
          />
        </div>
      ) : null}

      {orders.length > 0 ? (
        <ul className="mt-4 space-y-2.5">
          {orders.map((order) => {
            const status = orderStatusMeta[order.status] ?? orderStatusMeta.PAYMENT_REVIEW
            const payment = describePayment(order)
            const open = openCode === order.code
            const outstanding =
              order.status !== 'CANCELLED' &&
              order.paymentStatus !== 'PAID' &&
              order.paymentStatus !== 'REFUNDED' &&
              (order.totals?.balancePaise ?? 0) > 0
            const underReview = (order.payments ?? []).some(
              (entry) => entry.status === 'AWAITING_VERIFICATION',
            )
            return (
              <li key={order.code} className="rounded-md border border-line/70 bg-paper">
                <div className="flex items-start gap-1 p-4 transition-colors hover:bg-sand/20">
                  <button
                    type="button"
                    onClick={() => setOpenCode(open ? '' : order.code)}
                    aria-expanded={open}
                    className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-4 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-[0.8rem] font-medium text-ink">{order.code}</p>
                      <p className="mt-0.5 text-[0.68rem] text-muted">
                        {formatShortDate(new Date(order.placedAt ?? order.createdAt))} ·{' '}
                        {order.items.map((item) => item.name).join(', ')}
                      </p>
                      <p className="mt-1 text-[0.66rem] text-muted/70">
                        {order.fulfilment === 'DELIVERY' ? 'Delivery' : 'Pickup'} ·{' '}
                        {formatINR(order.totals.totalPaise)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={status.tone}>{status.label}</Badge>
                      <Badge tone={payment.tone}>{payment.label}</Badge>
                      <ArrowRight
                        className={cn(
                          'size-3.5 text-muted transition-transform',
                          open && 'rotate-90',
                        )}
                      />
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const copied = await copyText(order.code)
                      if (copied) toast.success('Order number copied', { description: order.code })
                      else toast.error('Could not copy the order number')
                    }}
                    aria-label={`Copy order number ${order.code}`}
                    className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-ink hover:text-ink"
                  >
                    <Copy className="size-3.5" />
                  </button>
                </div>

                {open ? (
                  <div className="border-t border-line/60 px-4 py-4 text-[0.74rem]">
                    <ul className="divide-y divide-line/50">
                      {order.items.map((item) => (
                        <li key={item.id} className="flex justify-between gap-3 py-2 first:pt-0">
                          <span className="min-w-0 text-muted">
                            {item.quantity} × {item.name}
                          </span>
                          <span className="shrink-0 tabular-nums text-ink">
                            {formatINR(item.totalPaise)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <dl className="mt-3 space-y-1.5 border-t border-line/60 pt-3">
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted">Total</dt>
                        <dd className="tabular-nums text-ink">{formatINR(order.totals.totalPaise)}</dd>
                      </div>
                      {order.totals.loyaltyPointsRedeemed > 0 ? (
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted">Points redeemed</dt>
                          <dd className="text-ink">
                            {order.totals.loyaltyPointsRedeemed} · −
                            {formatINR(order.totals.loyaltyDiscountPaise)}
                          </dd>
                        </div>
                      ) : null}
                      {order.totals.loyaltyPointsAwarded > 0 ? (
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted">Points earned</dt>
                          <dd className="text-success">+{order.totals.loyaltyPointsAwarded}</dd>
                        </div>
                      ) : null}
                    </dl>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {outstanding && !underReview ? (
                        <Button
                          size="sm"
                          to={`/order/${order.code}?pay=1`}
                          onClick={() => rememberOrderPhone(order.code, phone)}
                        >
                          {payment.label === 'Partially paid' ? 'Pay the balance' : 'Continue payment'}
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        to={`/order/${order.code}`}
                        onClick={() => rememberOrderPhone(order.code, phone)}
                      >
                        Open order
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Copy}
                        onClick={async () => {
                          const copied = await copyText(order.code)
                          if (copied) toast.success('Order number copied', { description: order.code })
                          else toast.error('Could not copy the order number')
                        }}
                      >
                        Copy
                      </Button>
                    </div>
                    {outstanding && !underReview ? (
                      <p className="mt-2 text-[0.68rem] leading-relaxed text-muted">
                        Your order is saved. Finish the payment and submit the reference — the studio
                        picks it up from there.
                      </p>
                    ) : null}
                    {underReview ? (
                      <p className="mt-2 text-[0.68rem] leading-relaxed text-muted">
                        A payment reference is with the studio for verification. You can submit the
                        remaining balance once it is approved.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}

      {meta && meta.pages > 1 ? (
        <div className="mt-4 flex items-center justify-between gap-3 text-[0.7rem] text-muted">
          <span>
            Page {meta.page} of {meta.pages}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPage((current) => Math.min(meta.pages, current + 1))}
              disabled={page >= meta.pages}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Loyalty                                                             */
/* ------------------------------------------------------------------ */

const LOYALTY_TONE = { EARN: 'success', REDEEM: 'warning', REVERSAL: 'info', ADJUST: 'neutral' }

function LoyaltyPanel({ api, loyalty }) {
  const [ledger, setLedger] = useState({ transactions: [], meta: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const balance = loyalty?.balance ?? 0

  useEffect(() => {
    let active = true
    setLoading(true)
    api
      .listLoyalty(20)
      .then((result) => {
        if (!active) return
        setLedger({ transactions: result.transactions ?? [], meta: result.meta })
        setError('')
      })
      .catch((loadError) => {
        if (active) setError(loadError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [api, balance])

  const config = loyalty?.config
  const balanceRupees = config ? balance * config.redemptionPointValuePaise : 0
  const recentDays = ledger.meta?.recentDays ?? 2

  return (
    <section aria-labelledby="account-loyalty">
      <PanelHeading
        title="Loyalty"
        description="Points value and rules update live from the studio."
      />

      <div className="mt-4 rounded-md border border-line/70 bg-brand p-6 text-white">
        <p className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-white/65">
          Points balance
        </p>
        <div className="mt-2 flex items-end gap-3">
          <p className="font-display text-6xl leading-none">{formatPoints(balance)}</p>
          <p className="pb-1.5 text-[0.72rem] text-white/60">points</p>
        </div>
        {config ? (
          <p className="mt-3 text-[0.72rem] text-white/65">
            1 point = {formatINRPrecise(config.redemptionPointValuePaise)} · Worth up to{' '}
            {formatINRPrecise(balanceRupees)}. Redeem from {config.minRedeemPoints} points on
            orders of {formatINRPrecise(config.minOrderPaiseForRedemption)} or more.
          </p>
        ) : null}
        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-white/15 pt-3 text-[0.7rem]">
          <div>
            <p className="text-white/55">Lifetime earned</p>
            <p className="mt-0.5 text-white">{formatPoints(loyalty?.lifetimeEarned)}</p>
          </div>
          <div>
            <p className="text-white/55">Lifetime redeemed</p>
            <p className="mt-0.5 text-white">{formatPoints(loyalty?.lifetimeRedeemed)}</p>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="rounded-md border border-line/70 bg-paper p-5">
          <p className="flex items-center gap-2 text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
            <Star className="size-3.5 text-brand" /> How points work
          </p>
          {config?.enabled ? (
            <ul className="mt-3 space-y-2 text-[0.74rem] leading-relaxed text-muted">
              <li>1 point = {formatINRPrecise(config.redemptionPointValuePaise)}</li>
              <li>+{config.signupPoints} when you create an account</li>
              <li>+{config.dailyLoginPoints} for your first sign-in each day</li>
              <li>
                +{config.pointsPerHundredRupees} for every ₹100 on completed, fully paid orders
              </li>
              <li>
                +{config.referralPoints} for you and your referred friend when their first order
                completes
              </li>
              <li>
                Redeem from {config.minRedeemPoints} points, capped at{' '}
                {config.maxRedeemPointsPerOrder} points per order
              </li>
            </ul>
          ) : (
            <p className="mt-3 text-[0.74rem] text-muted">Loyalty is paused right now.</p>
          )}
        </div>

        <div className="rounded-md border border-line/70 bg-paper p-5">
          <p className="text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
            Rules of the ledger
          </p>
          <ul className="mt-3 space-y-2 text-[0.74rem] leading-relaxed text-muted">
            <li>Points land only after an order is completed and fully paid.</li>
            <li>Redeemed points are deducted at checkout and returned if that order is cancelled.</li>
            <li>Refunds never mint new points; every movement is recorded with a reason.</li>
          </ul>
        </div>
      </div>

      <div className="mt-5 rounded-md border border-line/70 bg-paper">
        <div className="flex items-center justify-between gap-3 border-b border-line/60 px-5 py-4">
          <p className="text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
            Recent activity
          </p>
          <span className="text-[0.64rem] text-muted">Last {recentDays} days</span>
        </div>
        {loading ? <div className="px-5 py-4"><PanelLoader /></div> : null}
        {error ? (
          <p role="alert" className="px-5 py-4 text-[0.74rem] text-danger">
            {error}
          </p>
        ) : null}
        {!loading && !error && ledger.transactions.length === 0 ? (
          <p className="px-5 py-5 text-[0.76rem] text-muted">
            No points activity in the last {recentDays} days.
          </p>
        ) : null}
        <ul className="divide-y divide-line/50">
          {ledger.transactions.map((entry) => (
            <li key={entry.id} className="flex items-start justify-between gap-4 px-5 py-3">
              <div className="min-w-0">
                <p className="text-[0.76rem] text-ink">{entry.reason}</p>
                <p className="mt-0.5 text-[0.64rem] text-muted">
                  {formatShortDate(new Date(entry.createdAt))} · balance {entry.balanceAfter}
                </p>
              </div>
              <Badge tone={LOYALTY_TONE[entry.type] ?? 'neutral'}>
                {entry.points > 0 ? '+' : ''}
                {entry.points}
              </Badge>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Referrals                                                           */
/* ------------------------------------------------------------------ */

const REFERRAL_TONE = {
  PENDING: 'warning',
  QUALIFIED: 'info',
  REWARDED: 'success',
  CANCELLED: 'outline',
}

const REFERRALS_PER_PAGE = 8

function ReferralsPanel({ api, referral, refresh, completedOrders }) {
  const [data, setData] = useState(referral)
  const [loading, setLoading] = useState(!referral)
  const [page, setPage] = useState(1)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copiedLink, setCopiedLink] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)

  const referralLink =
    data?.code && typeof window !== 'undefined'
      ? `${window.location.origin}${storefrontPath('/')}?ref=${encodeURIComponent(data.code)}`
      : ''
  const referredBy = data?.referredBy ?? null
  const invited = data?.invited ?? []
  const invitedMeta = data?.meta ?? {
    page: 1,
    limit: REFERRALS_PER_PAGE,
    total: invited.length,
    pages: Math.max(1, Math.ceil(invited.length / REFERRALS_PER_PAGE)),
  }

  useEffect(() => {
    let active = true
    setLoading(true)
    api
      .getReferrals(page, REFERRALS_PER_PAGE)
      .then((result) => {
        if (active && result) setData(result)
      })
      .catch((loadError) => {
        if (active) setError(loadError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [api, page])

  async function copyLink() {
    if (!referralLink) return
    const copied = await copyText(referralLink)
    if (!copied) {
      toast.error('Could not copy — select the link manually.')
      return
    }
    setCopiedLink(true)
    setTimeout(() => setCopiedLink(false), 1800)
    toast.success('Referral link copied')
  }

  async function copyCode() {
    if (!data?.code) return
    const copied = await copyText(data.code)
    if (!copied) {
      toast.error('Could not copy — select the code manually.')
      return
    }
    setCopiedCode(true)
    setTimeout(() => setCopiedCode(false), 1800)
    toast.success('Referral code copied')
  }

  async function apply(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.applyReferral(code.trim())
      const next = await api.getReferrals(1, REFERRALS_PER_PAGE)
      setData(next)
      setCode('')
      if (page !== 1) setPage(1)
      await refresh()
      toast.success('Referral added', {
        description: 'Your reward lands after your first completed order.',
      })
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setBusy(false)
    }
  }

  const referredByMessage = referredBy
    ? referredBy.status === 'REWARDED'
      ? `Your referral bonus of ${formatPoints(referredBy.rewardPoints)} points has been added.`
      : referredBy.status === 'PENDING'
        ? `Your referral code is attached. You earn ${formatPoints(referredBy.rewardPoints)} points when your first order is completed.`
        : 'This referral is no longer active.'
    : ''

  return (
    <section aria-labelledby="account-referrals">
      <PanelHeading
        title="Referrals"
        description="Share your link. You and your friend each earn points after their first order is completed."
      />

      {loading ? <PanelLoader /> : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-md border border-champagne/50 bg-champagne/[0.14] p-5">
          <p className="text-[0.64rem] font-medium uppercase tracking-[0.15em] text-muted">
            Your referral link
          </p>
          <div className="mt-2 flex gap-2">
            <Input
              readOnly
              value={referralLink}
              aria-label="Referral link"
              onFocus={(event) => event.target.select()}
              className="h-10 min-w-0 flex-1 text-[0.7rem]"
              placeholder={loading ? 'Creating your link…' : 'Your referral link will appear here'}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              icon={copiedLink ? Check : Copy}
              onClick={copyLink}
              disabled={!referralLink}
              className="h-10 shrink-0"
            >
              {copiedLink ? 'Copied' : 'Copy link'}
            </Button>
          </div>
          <div className="mt-3 flex items-center gap-2 border-t border-champagne/40 pt-3">
            <span className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Or code</span>
            <span className="font-display text-lg tracking-[0.08em] text-ink">
              {data?.code ?? '—'}
            </span>
            <button
              type="button"
              onClick={copyCode}
              aria-label="Copy referral code"
              className="flex size-8 items-center justify-center rounded-full border border-line bg-paper text-muted transition-colors hover:border-ink hover:text-ink"
            >
              {copiedCode ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
            </button>
          </div>
          <p className="mt-3 text-[0.74rem] leading-relaxed text-muted">
            Your friend opens this link and signs in with Google. You and your friend each earn{' '}
            {data?.friendRewardPoints ?? 100} points when their first cake order is completed.
          </p>
          <p className="mt-3 text-[0.68rem] text-muted">
            Rewarded so far: <span className="text-ink">{formatPoints(data?.rewardedPoints)}</span>{' '}
            points
          </p>
        </div>

        <div className="rounded-md border border-line/70 bg-paper p-5">
          <p className="text-[0.64rem] font-medium uppercase tracking-[0.15em] text-muted">
            Were you referred?
          </p>
          {referredBy ? (
            <div className="mt-2">
              <Badge tone={REFERRAL_TONE[referredBy.status] ?? 'neutral'}>
                {String(referredBy.status || '').toLowerCase()}
              </Badge>
              <p className="mt-2 text-[0.74rem] leading-relaxed text-muted">{referredByMessage}</p>
            </div>
          ) : completedOrders > 0 ? (
            <p className="mt-2 text-[0.74rem] leading-relaxed text-muted">
              Referral codes can only be added before your first completed order. Contact the studio
              if you think this is wrong.
            </p>
          ) : (
            <form onSubmit={apply} className="mt-2 flex gap-2">
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="FRIENDCODE"
                aria-label="Referral code"
                className="h-10 text-[0.78rem] uppercase tracking-[0.06em]"
              />
              <Button type="submit" size="sm" variant="outline" loading={busy} className="h-10 shrink-0">
                Apply
              </Button>
            </form>
          )}
          {error ? (
            <p role="alert" className="mt-2 text-[0.72rem] text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-5 rounded-md border border-line/70 bg-paper">
        <div className="border-b border-line/60 px-5 py-4">
          <p className="text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
            Friends invited
          </p>
        </div>
        {invited.length === 0 ? (
          <p className="px-5 py-5 text-[0.76rem] text-muted">
            {invitedMeta.total > 0
              ? 'This page has no referrals. Go to the previous page.'
              : 'No referrals yet. Share your referral link with someone planning a celebration.'}
          </p>
        ) : (
          <ul className="max-h-72 divide-y divide-line/50 overflow-y-auto overscroll-contain">
            {invited.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <div>
                  <p className="text-[0.76rem] text-ink">{entry.name}</p>
                  <p className="mt-0.5 text-[0.64rem] text-muted">
                    Joined {formatShortDate(new Date(entry.createdAt))}
                  </p>
                </div>
                <Badge tone={REFERRAL_TONE[entry.status] ?? 'neutral'}>
                  {entry.status.toLowerCase()}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        {invitedMeta.pages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/60 px-5 py-3 text-[0.68rem] text-muted">
            <span>
              Page {invitedMeta.page} of {invitedMeta.pages} · {formatPoints(invitedMeta.total)}{' '}
              {invitedMeta.total === 1 ? 'friend' : 'friends'}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={loading || page <= 1}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPage((current) => Math.min(invitedMeta.pages, current + 1))}
                disabled={loading || page >= invitedMeta.pages}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Addresses                                                           */
/* ------------------------------------------------------------------ */

const emptyAddress = {
  label: 'Home',
  recipient: '',
  phone: '',
  line1: '',
  line2: '',
  area: '',
  landmark: '',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '',
  instructions: '',
  isDefault: false,
}

function normalizeAddress(address = {}) {
  return {
    ...emptyAddress,
    label: address.label ?? emptyAddress.label,
    recipient: address.recipient ?? '',
    phone: address.phone ?? '',
    line1: address.line1 ?? '',
    line2: address.line2 ?? '',
    area: address.area ?? '',
    landmark: address.landmark ?? '',
    city: address.city ?? emptyAddress.city,
    state: address.state ?? emptyAddress.state,
    pincode: address.pincode ?? '',
    instructions: address.instructions ?? '',
    isDefault: Boolean(address.isDefault),
  }
}

function AddressesPanel({ api, addresses, refresh, customer }) {
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyAddress)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function openCreate() {
    setEditing('new')
    setForm({
      ...emptyAddress,
      recipient: customer.name,
      phone: customer.phone,
      isDefault: addresses.length === 0,
    })
    setError('')
  }

  function openEdit(address) {
    setEditing(address.id)
    setForm(normalizeAddress(address))
    setError('')
  }

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function save(event) {
    event.preventDefault()
    if (!/^\d{6}$/.test(form.pincode)) {
      setError('Enter a valid 6-digit PIN code.')
      toast.error('Enter a valid 6-digit PIN code.', {
        description: 'The address was not saved.',
      })
      return
    }
    setBusy(true)
    setError('')
    const value = (key) => String(form[key] ?? '').trim()
    const payload = {
      label: value('label') || 'Home',
      recipient: value('recipient'),
      phone: form.phone,
      line1: value('line1'),
      ...(value('line2') ? { line2: value('line2') } : {}),
      area: value('area'),
      ...(value('landmark') ? { landmark: value('landmark') } : {}),
      city: value('city'),
      state: value('state'),
      pincode: form.pincode,
      ...(value('instructions') ? { instructions: value('instructions') } : {}),
      isDefault: Boolean(form.isDefault),
    }
    try {
      if (editing === 'new') await api.createAddress(payload)
      else await api.updateAddress(editing, payload)
      await refresh()
      setEditing(null)
      toast.success(editing === 'new' ? 'Address saved' : 'Address updated')
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(address) {
    try {
      await api.deleteAddress(address.id)
      await refresh()
      toast.success('Address removed')
    } catch (removeError) {
      toast.error(removeError.message)
    }
  }

  async function makeDefault(address) {
    try {
      await api.setDefaultAddress(address.id)
      await refresh()
      toast.success('Default address updated')
    } catch (defaultError) {
      toast.error(defaultError.message)
    }
  }

  return (
    <section aria-labelledby="account-addresses">
      <PanelHeading
        title="Addresses"
        description="Saved delivery addresses. Checkout fills the form from your default."
        action={
          <Button size="sm" variant="outline" icon={Plus} onClick={openCreate}>
            Add address
          </Button>
        }
      />

      {addresses.length === 0 ? (
        <div className="mt-4 rounded-md border border-line/70 bg-paper/50">
          <EmptyState
            icon={MapPin}
            title="No saved addresses yet."
            description="Save the places you send cakes to and checkout becomes a single tap."
            action={<Button onClick={openCreate}>Save an address</Button>}
          />
        </div>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {addresses.map((address) => (
            <li key={address.id} className="rounded-md border border-line/70 bg-paper p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[0.78rem] font-medium text-ink">{address.label}</p>
                  <p className="mt-0.5 text-[0.66rem] text-muted">
                    {address.recipient} · {address.phone}
                  </p>
                </div>
                {address.isDefault ? <Badge tone="champagne">Default</Badge> : null}
              </div>
              <address className="mt-3 text-[0.76rem] not-italic leading-relaxed text-muted">
                {address.line1}
                {address.line2 ? <>, {address.line2}</> : null}
                <br />
                {address.area}
                {address.landmark ? `, near ${address.landmark}` : ''}
                <br />
                {address.city} {address.pincode}
              </address>
              {address.instructions ? (
                <p className="mt-2 text-[0.68rem] text-muted/80">{address.instructions}</p>
              ) : null}
              <div className="mt-4 flex flex-wrap items-center gap-3 text-[0.64rem] uppercase tracking-[0.1em]">
                <button type="button" onClick={() => openEdit(address)} className="text-ink hover:text-brand">
                  Edit
                </button>
                {!address.isDefault ? (
                  <button
                    type="button"
                    onClick={() => makeDefault(address)}
                    className="text-muted hover:text-ink"
                  >
                    Make default
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => remove(address)}
                  className="text-muted hover:text-danger"
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add an address' : 'Edit address'}
        description="We only use this to deliver your cakes."
        size="md"
      >
        <form onSubmit={save} className="space-y-4 px-6 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Label" htmlFor="address-label">
              <Input
                id="address-label"
                value={form.label}
                onChange={(event) => update('label', event.target.value)}
                placeholder="Home, Studio, Parents"
              />
            </Field>
            <Field label="PIN code" htmlFor="address-pincode" required>
              <Input
                id="address-pincode"
                value={form.pincode}
                onChange={(event) =>
                  update('pincode', event.target.value.replace(/\D/g, '').slice(0, 6))
                }
                inputMode="numeric"
                placeholder="411001"
                required
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Recipient" htmlFor="address-recipient" required>
              <Input
                id="address-recipient"
                value={form.recipient}
                onChange={(event) => update('recipient', event.target.value)}
                required
              />
            </Field>
            <Field label="Mobile" htmlFor="address-phone" required>
              <Input
                id="address-phone"
                value={form.phone}
                onChange={(event) =>
                  update('phone', event.target.value.replace(/\D/g, '').slice(0, 10))
                }
                inputMode="numeric"
                required
              />
            </Field>
          </div>
          <Field label="House / flat & street" htmlFor="address-line1" required>
            <Input
              id="address-line1"
              value={form.line1}
              onChange={(event) => update('line1', event.target.value)}
              required
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Apartment / building" htmlFor="address-line2" optional>
              <Input
                id="address-line2"
                value={form.line2}
                onChange={(event) => update('line2', event.target.value)}
              />
            </Field>
            <Field label="Area / locality" htmlFor="address-area" required>
              <Input
                id="address-area"
                value={form.area}
                onChange={(event) => update('area', event.target.value)}
                required
              />
            </Field>
            <Field label="Landmark" htmlFor="address-landmark" optional>
              <Input
                id="address-landmark"
                value={form.landmark}
                onChange={(event) => update('landmark', event.target.value)}
              />
            </Field>
            <Field label="City" htmlFor="address-city" required>
              <Input
                id="address-city"
                value={form.city}
                onChange={(event) => update('city', event.target.value)}
                required
              />
            </Field>
            <Field label="State" htmlFor="address-state" required>
              <Input
                id="address-state"
                value={form.state}
                onChange={(event) => update('state', event.target.value)}
                required
              />
            </Field>
          </div>
          <Field label="Delivery instructions" htmlFor="address-instructions" optional>
            <Textarea
              id="address-instructions"
              rows={2}
              maxLength={200}
              value={form.instructions}
              onChange={(event) => update('instructions', event.target.value)}
              placeholder="Gate code, who to call…"
            />
          </Field>
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-md border border-line/70 bg-sand/25 px-4 py-3 text-[0.76rem] text-ink">
            Use as my default delivery address
            <Toggle
              checked={Boolean(form.isDefault)}
              onChange={(value) => update('isDefault', value)}
              label="Default address"
            />
          </label>
          {error ? (
            <p role="alert" className="text-[0.76rem] text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3 pt-1">
            <Button type="submit" loading={busy}>
              Save address
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </form>
      </Dialog>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Profile, consents and privacy                                       */
/* ------------------------------------------------------------------ */

function ProfilePanel({ api, customer, consents, refresh, onSignOut }) {
  const [form, setForm] = useState({
    name: customer.name ?? '',
    email: customer.email ?? '',
    phone: customer.phone ?? '',
    birthday: customer.birthday ?? '',
  })
  const [state, setState] = useState(consents)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [reason, setReason] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)

  useEffect(() => {
    setState(consents)
  }, [consents])

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
    if (error) setError('')
  }

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone,
        birthday: form.birthday || null,
      }
      await api.updateProfile(payload)
      await refresh()
      toast.success('Profile updated')
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setBusy(false)
    }
  }

  async function toggleConsent(entry, granted) {
    const previous = state
    setState((current) =>
      current.map((item) => (item.type === entry.type ? { ...item, granted } : item)),
    )
    try {
      const next = await api.setConsent(entry.type, granted)
      setState(next)
      toast.success(`${CONSENT_COPY[entry.type]?.label ?? entry.type} updated`)
    } catch (consentError) {
      setState(previous)
      toast.error(consentError.message)
    }
  }

  async function requestDeletion(event) {
    event.preventDefault()
    setDeleteBusy(true)
    try {
      await api.requestDeletion(reason.trim())
      setDeleting(false)
      await onSignOut()
      toast.success('Deletion requested', {
        description: 'The studio will process it; order records are retained for tax.',
      })
    } catch (deleteError) {
      toast.error(deleteError.message)
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <section aria-labelledby="account-profile" className="space-y-5">
      <PanelHeading
        title="Profile & privacy"
        description="Your sign-in details and exactly what the studio may send you."
      />

      <form onSubmit={save} className="rounded-md border border-line/70 bg-paper p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
            Contact details
          </p>
          <Badge tone="success" dot>
            <BadgeCheck className="size-3" /> Verified customer
          </Badge>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="profile-name" required>
            <Input
              id="profile-name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              required
              minLength={2}
            />
          </Field>
          <Field label="Mobile" htmlFor="profile-phone" required>
            <Input
              id="profile-phone"
              value={form.phone}
              onChange={(event) =>
                update('phone', event.target.value.replace(/\D/g, '').slice(0, 10))
              }
              inputMode="numeric"
              required
            />
          </Field>
          <Field
            label="Email"
            htmlFor="profile-email"
            hint="Managed by your Google account."
          >
            <Input id="profile-email" type="email" value={form.email} readOnly />
          </Field>
          <Field label="Birthday" htmlFor="profile-birthday" optional>
            <Input
              id="profile-birthday"
              type="date"
              value={form.birthday ?? ''}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(event) => update('birthday', event.target.value)}
            />
          </Field>
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-[0.76rem] text-danger">
            {error}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="submit" loading={busy}>
            Save changes
          </Button>
          <span className="text-[0.66rem] text-muted">
            Member since {formatShortDate(new Date(customer.createdAt))}
          </span>
        </div>
      </form>

      <div className="rounded-md border border-line/70 bg-paper">
        <div className="border-b border-line/60 px-5 py-4">
          <p className="text-[0.66rem] font-medium uppercase tracking-[0.14em] text-ink">
            Consent & communication
          </p>
          <p className="mt-1 text-[0.72rem] text-muted">
            Every change is recorded with a timestamp and policy version.
          </p>
        </div>
        <ul className="divide-y divide-line/50">
          {state.map((entry) => {
            const copy = CONSENT_COPY[entry.type] ?? { label: entry.type, hint: '' }
            return (
              <li key={entry.type} className="flex items-start justify-between gap-5 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="text-[0.78rem] text-ink">{copy.label}</p>
                  <p className="mt-0.5 text-[0.66rem] text-muted">
                    {copy.hint}
                    {entry.updatedAt
                      ? ` · updated ${formatShortDate(new Date(entry.updatedAt))}`
                      : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {entry.required ? <Badge tone="outline">Required</Badge> : null}
                  <Toggle
                    checked={entry.granted}
                    onChange={(value) => toggleConsent(entry, value)}
                    label={copy.label}
                    disabled={entry.required}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="rounded-md border border-danger/25 bg-danger/[0.03] p-5">
        <p className="flex items-center gap-2 text-[0.66rem] font-medium uppercase tracking-[0.14em] text-danger">
          <Trash2 className="size-3.5" /> Delete my account
        </p>
        <p className="mt-1.5 text-[0.74rem] leading-relaxed text-muted">
          Requests are reviewed by the studio. Your profile is locked immediately; order and payment
          records are retained for tax and accounting. Addresses, consents and loyalty data are
          removed or anonymised when the request is processed.
        </p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => setDeleting(true)}>
          Request account deletion
        </Button>
      </div>

      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Request account deletion?"
        description="This locks your account immediately. The studio reviews the request before removing personal data."
        size="sm"
      >
        <form onSubmit={requestDeletion} className="space-y-4 px-6 py-5">
          <Field label="Reason" htmlFor="deletion-reason" optional>
            <Textarea
              id="deletion-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Anything you would like the studio to know."
            />
          </Field>
          <Notice tone="warning">
            Order history cannot be erased while tax records must be kept, but it will no longer be
            linked to a usable account.
          </Notice>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={deleteBusy} className="bg-danger">
              Request deletion
            </Button>
            <Button type="button" variant="ghost" onClick={() => setDeleting(false)}>
              Keep my account
            </Button>
          </div>
        </form>
      </Dialog>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Custom requests and saved cakes                                     */
/* ------------------------------------------------------------------ */

function RequestsPanel() {
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const remembered = getCustomRequests().slice(0, 10)
    if (remembered.length === 0) {
      setLoading(false)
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
        setLoading(false)
      }
    })

    return () => {
      active = false
    }
  }, [])

  return (
    <section aria-labelledby="account-requests">
      <PanelHeading
        title="Custom cake requests"
        description="Bespoke briefs saved on this device."
        action={
          <Link
            to="/custom-cakes"
            className="text-[0.66rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
          >
            New request
          </Link>
        }
      />

      {loading ? <PanelLoader /> : null}
      {!loading && requests.length === 0 ? (
        <div className="mt-4 rounded-md border border-line/70 bg-paper/50">
          <EmptyState
            icon={Sparkles}
            title="No custom cakes yet."
            description="Dream up a design and send a brief. We sketch and quote within 24 hours."
            action={<Button to="/custom-cakes">Start a custom cake</Button>}
          />
        </div>
      ) : null}

      {requests.length > 0 ? (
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
      ) : null}
    </section>
  )
}

function SavedPanel() {
  const { getProductById } = useCatalog()
  const savedIds = useWishlistStore((state) => state.ids)
  const savedProducts = useMemo(
    () => savedIds.map((id) => getProductById(id)).filter(Boolean),
    [getProductById, savedIds],
  )

  return (
    <section aria-labelledby="account-saved">
      <PanelHeading title="Saved cakes" description="A shortlist for the next celebration." />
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
  )
}
