import { Link } from '../lib/router'
import { ArrowUp, Camera, Clock, Mail, MapPin, Phone } from 'lucide-react'
import { brand } from '../data/brand'
import { footerNavigation } from '../data/navigation'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { InstallAppButton } from './InstallAppButton'
import { useCatalog } from '../lib/CatalogContext'
import { whatsappHref } from '../lib/whatsapp'
import {
  phoneHref,
  shopAddressLines,
  shopEmail,
  shopHours,
  shopMapsUrl,
  shopPhone,
} from '../lib/shopDetails'

export function Footer() {
  const { shop } = useCatalog()
  const addressLines = shopAddressLines(shop)
  const mapsUrl = shopMapsUrl(shop)
  const phone = shopPhone(shop)
  const email = shopEmail(shop)
  const hours = shopHours(shop)
  const waHref = whatsappHref(
    shop?.contact?.whatsapp || shop?.contact?.phone,
    `Hi ${shop?.name || 'the studio'}! I have a question.`,
  )
  const shopName = shop?.name || brand.name
  const instagramUrl = shop?.socialLinks?.instagram || brand.instagram
  return (
    <footer className="bg-ink text-canvas">
      <div className="container-editorial pb-8 pt-[clamp(3.5rem,7vw,6rem)]">
        <div className="grid gap-12 border-b border-canvas/12 pb-12 lg:grid-cols-[1.25fr_1.7fr_1fr] lg:gap-16">
          <div>
            <Link to="/" className="inline-flex items-baseline gap-2">
              <span className="font-display text-[2.6rem] leading-none tracking-[-0.03em] text-canvas">
                atelier<span className="text-champagne">.</span>
              </span>
            </Link>
            <p className="mt-4 max-w-xs text-[0.82rem] leading-relaxed text-canvas/60">
              {shop?.description ||
                `${brand.tagline} Handcrafted in small batches in ${brand.city}, since ${brand.established}.`}
            </p>
            <div className="mt-5 flex items-center gap-3">
              <a
                href={instagramUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={`${shopName} on Instagram`}
                className="flex size-9 items-center justify-center rounded-full border border-canvas/20 text-canvas/70 transition-colors hover:border-champagne hover:text-champagne"
              >
                <Camera className="size-4" strokeWidth={1.5} />
              </a>
              {waHref ? (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[0.68rem] uppercase tracking-[0.14em] text-canvas/55 transition-colors hover:text-champagne"
                >
                  WhatsApp the studio
                </a>
              ) : null}
            </div>
            <Ornament variant="flourish" className="mt-6 text-champagne/60" />
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {footerNavigation.map((group) => (
              <div key={group.title}>
                <h2 className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-champagne/80">
                  {group.title}
                </h2>
                <ul className="mt-4 space-y-2.5">
                  {group.links.map((link) => (
                    <li key={link.label}>
                      <Link
                        to={link.to}
                        className="text-[0.78rem] text-canvas/65 transition-colors hover:text-canvas"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div>
            <h2 className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-champagne/80">
              Visit the studio
            </h2>
            <address className="mt-4 not-italic text-[0.78rem] leading-relaxed text-canvas/65">
              {addressLines.map((line, index) => (
                <span key={`${line}-${index}`}>
                  {line}
                  {index < addressLines.length - 1 ? <br /> : null}
                </span>
              ))}
            </address>
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-[0.68rem] uppercase tracking-[0.12em] text-champagne/80 underline-offset-4 hover:text-champagne hover:underline"
            >
              <MapPin className="size-3.5" /> Get directions
            </a>

            <ul className="mt-5 space-y-2.5 text-[0.76rem] text-canvas/65">
              <li className="flex items-start gap-2">
                <Clock className="mt-0.5 size-3.5 shrink-0 text-champagne/60" />
                <span>
                  {hours.map((entry, index) => (
                    <span key={`${entry.days}-${index}`} className="block">
                      {entry.time === 'Closed' ? `${entry.days} — Closed` : `${entry.days}, ${entry.time}`}
                    </span>
                  ))}
                </span>
              </li>
              <li>
                {phoneHref(phone) ? (
                  <a href={phoneHref(phone)} className="flex items-center gap-2 hover:text-canvas">
                    <Phone className="size-3.5 text-champagne/60" /> {phone}
                  </a>
                ) : null}
              </li>
              <li>
                {email ? (
                  <a href={`mailto:${email}`} className="flex items-center gap-2 hover:text-canvas">
                    <Mail className="size-3.5 text-champagne/60" /> {email}
                  </a>
                ) : null}
              </li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-4 pt-6 text-[0.66rem] text-canvas/45 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {shopName}. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to="/policies/privacy" className="transition-colors hover:text-canvas">
              Privacy
            </Link>
            <Link to="/policies/terms" className="transition-colors hover:text-canvas">
              Terms
            </Link>
            <Link to="/policies/refunds" className="transition-colors hover:text-canvas">
              Refunds
            </Link>
            <InstallAppButton />
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1.5 uppercase tracking-[0.12em] transition-colors hover:text-canvas"
            >
              Back to top <ArrowUp className="size-3" />
            </button>
          </div>
        </div>

        <p className="mt-6 max-w-3xl border-l border-canvas/15 pl-3 text-[0.62rem] leading-relaxed text-canvas/30">
          UPI payments are verified manually by the studio.
        </p>
      </div>
    </footer>
  )
}
