import { storefrontTheme } from '../data/theme'
import { useCatalog } from '../lib/CatalogContext'
import { whatsappHref } from '../lib/whatsapp'

function WhatsAppIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.04 2c-5.5 0-9.96 4.46-9.96 9.96 0 1.76.46 3.41 1.27 4.85L2 22l5.34-1.4a9.9 9.9 0 0 0 4.7 1.2h.01c5.5 0 9.96-4.46 9.96-9.96S17.54 2 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.17.83.85-3.09-.2-.32a8.17 8.17 0 0 1-1.25-4.35c0-4.53 3.69-8.21 8.22-8.21a8.2 8.2 0 0 1 8.21 8.22c0 4.53-3.68 8.21-8.17 8.21Zm4.5-6.15c-.25-.12-1.47-.72-1.7-.8-.23-.09-.39-.13-.56.12-.16.25-.64.8-.79.97-.14.16-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.14-.25-.02-.39.11-.51.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.41-.56-.42h-.48c-.16 0-.43.06-.66.31-.23.25-.86.84-.86 2.05 0 1.21.88 2.38 1 2.54.12.17 1.73 2.64 4.2 3.7.59.25 1.05.4 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.14-1.18-.06-.11-.22-.17-.47-.29Z" />
    </svg>
  )
}

export function FloatingWhatsApp() {
  const { shop } = useCatalog()
  if (!storefrontTheme.appearance.floatingWhatsapp) return null

  const href = whatsappHref(
    shop?.contact?.whatsapp || shop?.contact?.phone,
    `Hi ${shop?.name || 'there'}! I’d love to ask about a cake for an upcoming celebration.`,
  )
  if (!href) return null

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={`Ask ${shop?.name || 'the atelier'} on WhatsApp`}
      className="group fixed bottom-6 right-6 z-40 hidden items-center md:flex"
    >
      <span className="pointer-events-none absolute right-full mr-3 whitespace-nowrap rounded-full border border-line/60 bg-paper px-3 py-1.5 text-[0.62rem] uppercase tracking-[0.14em] text-ink opacity-0 shadow-soft transition-opacity duration-200 group-hover:opacity-100">
        Ask {shop?.name || 'the atelier'}
      </span>
      <span className="flex size-12 items-center justify-center rounded-full bg-ink text-canvas shadow-lift transition-[background-color,transform] duration-200 group-hover:-translate-y-0.5 group-hover:bg-brand">
        <WhatsAppIcon className="size-5" />
      </span>
    </a>
  )
}
