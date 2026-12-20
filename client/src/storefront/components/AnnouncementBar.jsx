import { Link } from '../lib/router'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { useStorefrontContent } from '../lib/content'

export function AnnouncementBar() {
  const { announcement } = useStorefrontContent()
  if (!announcement.enabled) return null

  const messages = announcement.messages?.length ? announcement.messages : []
  if (!messages.length) return null

  return (
    <div className="marquee relative overflow-hidden border-b border-ink/15 bg-ink text-canvas/75">
      <Link
        to={announcement.link || '/shop'}
        aria-label="Announcement: handcrafted cakes, pre-order for celebrations"
        className="block py-2.5"
      >
        <div className="marquee-track">
          {[0, 1].map((copy) => (
            <div key={copy} className="flex shrink-0 items-center" aria-hidden={copy === 1}>
              {messages.map((message, index) => (
                <span
                  key={`${copy}-${index}`}
                  className="flex shrink-0 items-center gap-6 whitespace-nowrap px-6 text-[0.58rem] font-medium uppercase tracking-[0.24em] sm:text-[0.6rem]"
                >
                  <span>{message}</span>
                  <Ornament variant="star" size={10} className="text-champagne/80" />
                </span>
              ))}
            </div>
          ))}
        </div>
      </Link>
    </div>
  )
}
