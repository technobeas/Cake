import { Link } from 'react-router-dom'
import { ArrowUpRight, Clock, MapPin, Phone } from 'lucide-react'
import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { brand } from '../data/brand'

export function ContactStrip() {
  return (
    <Section gap="compact" className="border-t border-line/60">
      <Container>
        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.85fr_0.85fr] lg:gap-12">
          <div>
            <Eyebrow rule>Planning something?</Eyebrow>
            <h2 className="mt-4 max-w-md font-display text-section font-normal text-ink">
              Come say hello.
            </h2>
            <p className="mt-3 max-w-sm text-[0.85rem] leading-relaxed text-muted">
              Questions about a date, a flavour or a design? The studio is happiest when it’s
              talking about cake.
            </p>
            <div className="mt-5 flex flex-wrap gap-4">
              <Link
                to="/contact"
                className="group inline-flex items-center gap-2 text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink hover:text-brand"
              >
                <span className="link-underline">Contact the studio</span>
                <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
              <a
                href={brand.mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-muted hover:text-brand"
              >
                Get directions
              </a>
            </div>
          </div>

          <div className="border-t border-line/55 pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <p className="flex items-center gap-2 eyebrow text-muted">
              <MapPin className="size-3.5 text-brand" /> The studio
            </p>
            <address className="mt-3 not-italic text-[0.82rem] leading-relaxed text-ink/80">
              {brand.address.line1}
              <br />
              {brand.address.line2}
              <br />
              {brand.address.city} {brand.address.pincode}
            </address>
          </div>

          <div className="border-t border-line/55 pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <p className="flex items-center gap-2 eyebrow text-muted">
              <Clock className="size-3.5 text-brand" /> Studio hours
            </p>
            <ul className="mt-3 space-y-1.5 text-[0.82rem] text-ink/80">
              {brand.hours.slice(0, 2).map((entry) => (
                <li key={entry.days} className="flex justify-between gap-4">
                  <span>{entry.days}</span>
                  <span className="text-muted">{entry.time}</span>
                </li>
              ))}
            </ul>
            <a
              href={brand.phoneHref}
              className="mt-3 inline-flex items-center gap-2 text-[0.78rem] text-ink/80 hover:text-brand"
            >
              <Phone className="size-3.5 text-brand" /> {brand.phone}
            </a>
          </div>
        </div>

        <Ornament variant="flourish" className="mx-auto mt-8 block text-champagne" />
      </Container>
    </Section>
  )
}
