import { Link } from '../lib/router'
import { ArrowUpRight, Clock, MapPin, Phone } from 'lucide-react'
import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { useCatalog } from '../lib/CatalogContext'
import { useStorefrontContent } from '../lib/content'
import {
  phoneHref,
  shopAddressLines,
  shopHours,
  shopMapsUrl,
  shopPhone,
} from '../lib/shopDetails'

export function ContactStrip() {
  const { shop } = useCatalog()
  const { homeSections } = useStorefrontContent()
  const copy = homeSections.contactStrip
  const addressLines = shopAddressLines(shop)
  const hours = shopHours(shop)
  const phone = shopPhone(shop)
  return (
    <Section gap="compact" className="border-t border-line/60">
      <Container>
        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.85fr_0.85fr] lg:gap-12">
          <div>
            <Eyebrow rule>{copy.eyebrow}</Eyebrow>
            <h2 className="mt-4 max-w-md font-display text-section font-normal text-ink">
              {copy.title}
            </h2>
            <p className="mt-3 max-w-sm text-[0.85rem] leading-relaxed text-muted">
              {copy.description}
            </p>
            <div className="mt-5 flex flex-wrap gap-4">
              <Link
                to="/contact"
                className="group inline-flex items-center gap-2 text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink hover:text-brand"
              >
                <span className="link-underline">{copy.contactLabel}</span>
                <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
              <a
                href={shopMapsUrl(shop)}
                target="_blank"
                rel="noreferrer"
                className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-muted hover:text-brand"
              >
                {copy.directionsLabel}
              </a>
            </div>
          </div>

          <div className="border-t border-line/55 pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <p className="flex items-center gap-2 eyebrow text-muted">
              <MapPin className="size-3.5 text-brand" /> The studio
            </p>
            <address className="mt-3 not-italic text-[0.82rem] leading-relaxed text-ink/80">
              {addressLines.map((line, index) => (
                <span key={`${line}-${index}`}>
                  {line}
                  {index < addressLines.length - 1 ? <br /> : null}
                </span>
              ))}
            </address>
          </div>

          <div className="border-t border-line/55 pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <p className="flex items-center gap-2 eyebrow text-muted">
              <Clock className="size-3.5 text-brand" /> Studio hours
            </p>
            <ul className="mt-3 space-y-1.5 text-[0.82rem] text-ink/80">
              {hours.slice(0, 3).map((entry, index) => (
                <li key={`${entry.days}-${index}`} className="flex justify-between gap-4">
                  <span>{entry.days}</span>
                  <span className="text-muted">{entry.time}</span>
                </li>
              ))}
            </ul>
            {phoneHref(phone) ? (
              <a
                href={phoneHref(phone)}
                className="mt-3 inline-flex items-center gap-2 text-[0.78rem] text-ink/80 hover:text-brand"
              >
                <Phone className="size-3.5 text-brand" /> {phone}
              </a>
            ) : null}
          </div>
        </div>

        <Ornament variant="flourish" className="mx-auto mt-8 block text-champagne" />
      </Container>
    </Section>
  )
}
