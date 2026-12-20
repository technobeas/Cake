import { Link, Navigate, NavLink, useParams } from '../lib/router'
import { ArrowUpRight, Phone } from 'lucide-react'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { Container } from '../../design-system/components/layout/Container'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { brand } from '../data/brand'
import { policies, policyOrder } from '../data/policies'
import { useCatalog } from '../lib/CatalogContext'
import { phoneHref, shopPhone } from '../lib/shopDetails'
import { cn } from '../../design-system/utilities/cn'

export function PoliciesPage() {
  const { doc } = useParams()
  const { shop } = useCatalog()
  const policyKey = doc || 'privacy'
  const policy = policies[policyKey]
  const shopName = shop?.name || brand.name
  const studioPhone = shopPhone(shop)

  useDocumentMeta(
    policy ? `${policy.title} — ${shopName}` : `Policies — ${shopName}`,
    policy?.intro,
  )

  if (!policy) return <Navigate to="/policies/privacy" replace />

  return (
    <div>
      <header className="border-b border-line/60">
        <Container>
          <div className="pt-[clamp(2.5rem,5vw,4rem)]">
            <Eyebrow rule>Care & clarity</Eyebrow>
            <h1 className="mt-4 font-display text-page font-normal text-ink">Policies</h1>
            <p className="mt-4 max-w-2xl text-[0.92rem] leading-relaxed text-muted">
              The small print, written in plain language. If anything is unclear, the studio is happy
              to talk it through before you order.
            </p>

            <nav aria-label="Policy pages" className="mt-7 flex flex-wrap gap-1.5">
              {policyOrder.map((key) => (
                <NavLink
                  key={key}
                  to={`/policies/${key}`}
                  className={({ isActive }) =>
                    cn(
                      'rounded-full border px-4 py-1.5 text-[0.66rem] uppercase tracking-[0.1em] transition-colors',
                      isActive
                        ? 'border-ink bg-ink text-canvas'
                        : 'border-line text-muted hover:border-ink/40 hover:text-ink',
                    )
                  }
                >
                  {policies[key].label}
                </NavLink>
              ))}
            </nav>
            <div className="h-8" />
          </div>
        </Container>
      </header>

      <Container className="py-10">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-16">
          <article>
            <p className="text-[0.62rem] uppercase tracking-[0.16em] text-muted">
              Last updated {brand.policiesUpdated}
            </p>
            <h2 className="mt-3 font-display text-[clamp(1.9rem,3.6vw,2.8rem)] font-normal text-ink">
              {policy.title}
            </h2>
            <p className="mt-4 max-w-2xl text-[0.9rem] leading-[1.8] text-muted">{policy.intro}</p>

            <Ornament variant="flourish" className="mt-6" />

            <div className="prose-editorial mt-8 max-w-2xl">
              {policy.sections.map((section) => (
                <section key={section.heading} className="mb-8">
                  <h3>{section.heading}</h3>
                  {section.paragraphs.map((paragraph) => (
                    <p key={paragraph.slice(0, 32)}>{paragraph}</p>
                  ))}
                  {section.bullets?.length ? (
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[0.88rem] text-muted">
                      {section.bullets.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
            </div>
          </article>

          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="rounded-md border border-line/70 bg-paper p-5">
              <p className="text-[0.64rem] font-medium uppercase tracking-[0.14em] text-ink">
                Need to clarify something?
              </p>
              <p className="mt-2 text-[0.76rem] leading-relaxed text-muted">
                Call the studio before ordering — we’d rather answer a question now than disappoint
                you later.
              </p>
              {phoneHref(studioPhone) ? (
                <a
                  href={phoneHref(studioPhone)}
                  className="mt-3 flex items-center gap-2 text-[0.78rem] text-ink hover:text-brand"
                >
                  <Phone className="size-3.5 text-brand" /> {studioPhone}
                </a>
              ) : null}
              <Link
                to="/contact"
                className="mt-2 inline-flex items-center gap-1 text-[0.66rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
              >
                Contact the studio <ArrowUpRight className="size-3" />
              </Link>
            </div>

            <div className="mt-4 rounded-md border border-line/70 bg-sand/30 p-5">
              <p className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Other policies</p>
              <ul className="mt-2 space-y-2">
                {policyOrder
                  .filter((key) => key !== policyKey)
                  .map((key) => (
                    <li key={key}>
                      <Link
                        to={`/policies/${key}`}
                        className="text-[0.74rem] text-ink/80 hover:text-brand"
                      >
                        {policies[key].title}
                      </Link>
                    </li>
                  ))}
              </ul>
            </div>

            <p className="mt-4 border-l border-line pl-3 text-[0.62rem] leading-relaxed text-muted/65">
              Catalogue, orders and payments are connected to the studio API. Cart contents and
              checkout drafts stay in your browser until you place an order.
            </p>
          </aside>
        </div>
      </Container>
    </div>
  )
}
