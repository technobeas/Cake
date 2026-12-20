import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  Building2,
  CalendarClock,
  Check,
  ChefHat,
  CreditCard,
  Globe2,
  Layers,
  LockKeyhole,
  Package,
  ShieldCheck,
  Sparkles,
  Store,
  Users,
} from 'lucide-react'
import { useDocumentMeta } from '../design-system/hooks/useDocumentMeta'
import { Container } from '../design-system/components/layout/Container'
import { Button } from '../design-system/components/buttons/Button'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { DEFAULT_SHOP_SLUG } from '../lib/tenant'

const FEATURES = [
  {
    icon: Store,
    title: 'A storefront for every bakery',
    body: 'Each studio gets its own shareable shop URL, catalogue, story, gallery and announcement bar — all managed from its desk.',
  },
  {
    icon: CalendarClock,
    title: 'Orders that run the day',
    body: 'Pickup windows, delivery zones, prep lead time, kitchen board, ready desk and payment review share one source of truth.',
  },
  {
    icon: BellRing,
    title: 'Marketing with consent',
    body: 'In-app inbox, browser pop-ups and coupon broadcasts only reach customers who chose that category. Every send is audited.',
  },
  {
    icon: Package,
    title: 'Stock that knows the menu',
    body: 'Recipes, batches, low-stock alerts and automatic ingredient deduction keep the bake list honest.',
  },
  {
    icon: CreditCard,
    title: 'Billing without spreadsheets',
    body: 'Plans, invoices, commission and settlements are one ledger — for the platform and for each bakery.',
  },
  {
    icon: ShieldCheck,
    title: 'Roles, backups and an audit trail',
    body: 'Owner, manager, baker and marketing roles see only what they need. Backups and activity history are built in.',
  },
]

const FLOW = [
  {
    step: '01',
    title: 'Onboard the studio',
    body: 'Create the bakery, choose its plan and reserve its slug or custom domain from the platform console.',
  },
  {
    step: '02',
    title: 'Make it theirs',
    body: 'The bakery team publishes its catalogue, storefront story, opening hours, pickup slots and payment details.',
  },
  {
    step: '03',
    title: 'Take the first order',
    body: 'Customers order online, the studio confirms payment, and the kitchen, pickup and customer inbox stay in step.',
  },
]

const INCLUDED = [
  'Multi-tenant storefronts',
  'Custom cakes & quotations',
  'Inventory and recipes',
  'Browser push and inbox',
  'Coupons with destinations',
  'Reports and exports',
  'Subscription billing',
  'Platform audit trail',
]

export function PlatformLandingPage() {
  useDocumentMeta(
    'Atelier — the operating system for modern bakeries',
    'A multi-bakery platform for storefronts, orders, kitchen operations, marketing and billing. Meet the studios, then open the console.',
  )

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-40 border-b border-line/60 bg-canvas/90 backdrop-blur-md">
        <Container className="flex h-20 items-center justify-between gap-4">
          <Link to="/" className="flex items-baseline gap-2" aria-label="Atelier home">
            <span className="font-display text-[1.9rem] leading-none tracking-[-0.03em] text-ink">
              atelier<span className="text-brand">.</span>
            </span>
            <span className="hidden text-[0.48rem] font-medium uppercase tracking-[0.24em] text-muted sm:block">
              Bakery platform
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-[0.62rem] font-medium uppercase tracking-[0.16em] text-muted md:flex">
            <a href="#capabilities" className="transition-colors hover:text-ink">
              Capabilities
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-ink">
              How it works
            </a>
            <a href="#doors" className="transition-colors hover:text-ink">
              Access
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to={`/shop/${DEFAULT_SHOP_SLUG}`}
              className="hidden items-center gap-2 rounded-full border border-line px-4 py-2 text-[0.6rem] font-medium uppercase tracking-[0.14em] text-muted transition-colors hover:border-ink hover:text-ink sm:inline-flex"
            >
              <Globe2 className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
              Storefront
            </Link>
            <Link
              to="/platform/login"
              className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-[0.6rem] font-medium uppercase tracking-[0.14em] text-canvas transition-colors hover:bg-brand"
            >
              Platform sign in
              <ArrowUpRight className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
            </Link>
          </div>
        </Container>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-line/50">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-32 top-[-14rem] size-[34rem] rounded-full border border-line/60"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 top-[-8rem] size-[22rem] rounded-full border border-brand/15"
          />

          <Container className="relative grid items-center gap-12 py-16 lg:grid-cols-[1.08fr_0.92fr] lg:gap-20 lg:py-24">
            <div>
              <Eyebrow rule>One platform · every celebration</Eyebrow>
              <h1 className="mt-6 font-display text-[clamp(3rem,6.2vw,5.4rem)] leading-[0.96] tracking-[-0.035em] text-ink">
                Run the bakery.
                <br />
                <span className="font-editorial italic text-brand">Keep the craft.</span>
              </h1>
              <p className="mt-7 max-w-xl text-[1rem] leading-[1.8] text-muted">
                Atelier is the quiet operating system behind independent cake studios: a beautiful
                storefront, an honest production board, consent-aware marketing and one billing
                ledger — without stitching five tools together.
              </p>

              <div className="mt-9 flex flex-wrap gap-3">
                <Button to={`/shop/${DEFAULT_SHOP_SLUG}`} size="lg" trailingIcon={ArrowRight}>
                  Explore the storefront
                </Button>
                <Button
                  href="mailto:hello@thecakeatelier.in?subject=Atelier%20walkthrough"
                  variant="outline"
                  size="lg"
                >
                  Book a walkthrough
                </Button>
              </div>

              <dl className="mt-11 grid max-w-lg grid-cols-3 gap-4 border-t border-line/60 pt-6">
                {[
                  ['01', 'Studio, not a template'],
                  ['02', 'Built for pickup days'],
                  ['03', 'Billing on one ledger'],
                ].map(([value, label]) => (
                  <div key={value}>
                    <dt className="font-display text-2xl leading-none text-brand">{value}</dt>
                    <dd className="mt-2 text-[0.66rem] leading-relaxed text-muted">{label}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="relative">
              <div className="rounded-md border border-line/70 bg-paper p-5 shadow-soft sm:p-6">
                <div className="flex items-center justify-between border-b border-line/60 pb-4">
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-success" aria-hidden="true" />
                    <p className="text-[0.6rem] font-medium uppercase tracking-[0.18em] text-ink">
                      Today at the studio
                    </p>
                  </div>
                  <span className="rounded-full border border-line px-2.5 py-1 text-[0.54rem] uppercase tracking-[0.12em] text-muted">
                    Live
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  {[
                    ['Orders on the board', '18', '5 ready for pickup'],
                    ['Collection today', '₹42,800', '7 of 9 verified'],
                    ['Bakes in progress', '6', '2 decorating'],
                    ['Storefront visits', '1,240', '82 this hour'],
                  ].map(([label, value, hint]) => (
                    <div key={label} className="rounded-sm border border-line/60 bg-canvas/55 p-3.5">
                      <p className="text-[0.54rem] font-medium uppercase tracking-[0.14em] text-muted">
                        {label}
                      </p>
                      <p className="mt-2 font-display text-2xl leading-none text-ink">{value}</p>
                      <p className="mt-1.5 text-[0.6rem] text-muted">{hint}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-4 rounded-sm border border-brand/15 bg-brand/[0.045] p-3.5">
                  <div className="flex items-center gap-2">
                    <Sparkles className="size-3.5 text-brand" aria-hidden="true" />
                    <p className="text-[0.6rem] font-medium uppercase tracking-[0.14em] text-brand">
                      Studio content desk
                    </p>
                  </div>
                  <p className="mt-2 text-[0.74rem] leading-relaxed text-ink/80">
                    The story, gallery, home hero and announcement bar publish from one place — and
                    every open storefront tab picks the change up.
                  </p>
                </div>

                <ul className="mt-4 space-y-2">
                  {['Cake collection at 11:30', 'Custom tasting at 14:00', 'Balances to reconcile'].map(
                    (item) => (
                      <li key={item} className="flex items-center gap-2 text-[0.68rem] text-muted">
                        <Check className="size-3 text-success" aria-hidden="true" />
                        {item}
                      </li>
                    ),
                  )}
                </ul>
              </div>

              <div className="absolute -bottom-5 -left-3 hidden rounded-sm border border-line/70 bg-canvas px-4 py-3 shadow-soft sm:block">
                <p className="text-[0.54rem] font-medium uppercase tracking-[0.16em] text-muted">
                  Built for independent studios
                </p>
                <p className="mt-1 text-[0.76rem] text-ink">One tenant or a whole city of them.</p>
              </div>
            </div>
          </Container>
        </section>

        <section id="capabilities" className="border-b border-line/50">
          <Container className="py-16 lg:py-20">
            <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
              <div>
                <Eyebrow rule>Capabilities</Eyebrow>
                <h2 className="mt-5 font-display text-section leading-[1.05] text-ink">
                  The whole studio,
                  <br />
                  <span className="italic text-brand">not a single screen.</span>
                </h2>
              </div>
              <p className="max-w-2xl text-[0.88rem] leading-relaxed text-muted lg:justify-self-end">
                Storefront, operations, marketing and money were designed together. That means one
                customer record, one order, one catalogue and one truth — from the first enquiry to
                the final settlement.
              </p>
            </div>

            <dl className="mt-11 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="group rounded-md border border-line/70 bg-paper p-5 transition-colors hover:border-brand/35"
                >
                  <span className="flex size-10 items-center justify-center rounded-full border border-brand/20 bg-brand/[0.06] text-brand">
                    <Icon className="size-4" strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <dt className="mt-4 text-[0.9rem] font-medium text-ink">{title}</dt>
                  <dd className="mt-2 text-[0.78rem] leading-relaxed text-muted">{body}</dd>
                </div>
              ))}
            </dl>
          </Container>
        </section>

        <section id="how-it-works" className="border-b border-line/50 bg-sand/35">
          <Container className="py-16 lg:py-20">
            <div className="max-w-2xl">
              <Eyebrow rule>How it works</Eyebrow>
              <h2 className="mt-5 font-display text-section leading-[1.05] text-ink">
                From a new bakery to the first pickup.
              </h2>
              <p className="mt-4 text-[0.88rem] leading-relaxed text-muted">
                The platform team opens the door. The studio team makes it theirs. The rest of the
                day is handled by one calm system.
              </p>
            </div>

            <ol className="mt-10 grid gap-4 lg:grid-cols-3">
              {FLOW.map((entry) => (
                <li
                  key={entry.step}
                  className="rounded-md border border-line/70 bg-paper p-6"
                >
                  <p className="font-display text-4xl leading-none text-brand/70">{entry.step}</p>
                  <h3 className="mt-5 font-display text-2xl text-ink">{entry.title}</h3>
                  <p className="mt-2 text-[0.8rem] leading-relaxed text-muted">{entry.body}</p>
                </li>
              ))}
            </ol>
          </Container>
        </section>

        <section id="doors">
          <Container className="grid gap-5 py-16 lg:grid-cols-2 lg:py-20">
            <div className="rounded-md border border-line/80 bg-paper p-7 sm:p-9">
              <span className="flex size-11 items-center justify-center rounded-full bg-ink text-canvas">
                <Building2 className="size-4.5" strokeWidth={1.6} aria-hidden="true" />
              </span>
              <p className="mt-5 text-[0.58rem] font-medium uppercase tracking-[0.2em] text-brand">
                For bakery owners
              </p>
              <h2 className="mt-3 font-display text-3xl leading-tight text-ink">
                A desk that fits the way you bake.
              </h2>
              <p className="mt-3 max-w-md text-[0.82rem] leading-relaxed text-muted">
                Open your studio, get your own storefront, and keep orders, customers, stock and
                marketing in one place. No new database to maintain.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button to={`/shop/${DEFAULT_SHOP_SLUG}`} size="sm" trailingIcon={ArrowRight}>
                  See the customer side
                </Button>
                <Button to="/admin/login" variant="outline" size="sm">
                  Studio sign in
                </Button>
              </div>
            </div>

            <div className="rounded-md border border-brand/25 bg-brand/[0.045] p-7 sm:p-9">
              <span className="flex size-11 items-center justify-center rounded-full border border-brand/25 bg-paper text-brand">
                <Layers className="size-4.5" strokeWidth={1.6} aria-hidden="true" />
              </span>
              <p className="mt-5 text-[0.58rem] font-medium uppercase tracking-[0.2em] text-brand">
                For the platform team
              </p>
              <h2 className="mt-3 font-display text-3xl leading-tight text-ink">
                Every tenant, one clear console.
              </h2>
              <p className="mt-3 max-w-md text-[0.82rem] leading-relaxed text-muted">
                Onboard studios, assign plans and domains, follow billing and commission, and keep
                every action auditable — without touching a bakery&apos;s day-to-day screens.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button to="/platform/login" size="sm" trailingIcon={ArrowUpRight}>
                  Open platform console
                </Button>
                <a
                  href="mailto:hello@thecakeatelier.in?subject=Atelier%20onboarding"
                  className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-[0.64rem] font-medium uppercase tracking-[0.13em] text-ink transition-colors hover:border-ink hover:bg-paper"
                >
                  Talk to onboarding
                </a>
              </div>
            </div>
          </Container>
        </section>

        <section className="border-y border-line/50 bg-ink text-canvas">
          <Container className="grid gap-10 py-14 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-16">
            <div>
              <p className="text-[0.58rem] font-medium uppercase tracking-[0.2em] text-champagne">
                What every studio gets
              </p>
              <h2 className="mt-4 font-display text-section leading-[1.05]">
                The essentials, already connected.
              </h2>
              <ul className="mt-7 grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
                {INCLUDED.map((item) => (
                  <li key={item} className="flex items-center gap-2.5 text-[0.78rem] text-canvas/75">
                    <Check className="size-3.5 shrink-0 text-champagne" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-md border border-canvas/15 bg-canvas/[0.045] p-6">
              <div className="flex items-center gap-2 text-champagne">
                <LockKeyhole className="size-3.5" aria-hidden="true" />
                <p className="text-[0.56rem] font-medium uppercase tracking-[0.18em]">
                  Tenant boundaries by design
                </p>
              </div>
              <p className="mt-4 font-display text-[1.6rem] leading-snug text-canvas">
                One login, one shop context, no accidental sharing.
              </p>
              <p className="mt-3 text-[0.76rem] leading-relaxed text-canvas/60">
                Catalogue, customers, carts, orders and studio content are scoped to the bakery in
                the URL or host. Platform and studio access stay separate.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-[0.58rem] uppercase tracking-[0.12em] text-canvas/60">
                <span className="rounded-full border border-canvas/20 px-3 py-1.5">Shop-scoped data</span>
                <span className="rounded-full border border-canvas/20 px-3 py-1.5">Role permissions</span>
                <span className="rounded-full border border-canvas/20 px-3 py-1.5">Audit log</span>
              </div>
            </div>
          </Container>
        </section>

        <section>
          <Container className="py-16 text-center lg:py-20">
            <ChefHat className="mx-auto size-8 text-brand" strokeWidth={1.3} aria-hidden="true" />
            <h2 className="mx-auto mt-5 max-w-2xl font-display text-[clamp(2.2rem,4.5vw,3.6rem)] leading-[1.05] text-ink">
              Give every bakery a calmer way to grow.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-[0.86rem] leading-relaxed text-muted">
              Walk through the storefront, then open the console to see how onboarding,
              operations and billing fit together.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Button to={`/shop/${DEFAULT_SHOP_SLUG}`} size="lg" trailingIcon={ArrowRight}>
                Visit the bakery
              </Button>
              <Button to="/platform/login" variant="outline" size="lg">
                Platform console
              </Button>
            </div>
          </Container>
        </section>
      </main>

      <footer className="border-t border-line/60">
        <Container className="flex flex-col gap-4 py-7 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-xl leading-none text-ink">
              atelier<span className="text-brand">.</span>
            </span>
            <span className="text-[0.54rem] uppercase tracking-[0.18em] text-muted">
              Bakery platform
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-[0.6rem] uppercase tracking-[0.13em] text-muted">
            <Link to={`/shop/${DEFAULT_SHOP_SLUG}`} className="hover:text-ink">
              Storefront
            </Link>
            <Link to="/admin/login" className="hover:text-ink">
              Studio desk
            </Link>
            <Link to="/platform/login" className="hover:text-ink">
              Platform
            </Link>
            <span className="flex items-center gap-1.5">
              <Users className="size-3" aria-hidden="true" />
              Built for independent studios
            </span>
          </div>
        </Container>
      </footer>
    </div>
  )
}
