import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowUpRight, Camera, Phone, X } from 'lucide-react'
import { useDialog } from '../../design-system/hooks/useDialog'
import { useLockBodyScroll } from '../../design-system/hooks/useLockBodyScroll'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { brand } from '../data/brand'
import { primaryNavigation } from '../data/navigation'
import { useUIStore } from '../store/ui'

const secondaryLinks = [
  { label: 'Track an order', to: '/track' },
  { label: 'My account', to: '/account' },
  { label: 'Contact', to: '/contact' },
  { label: 'Refund & cancellation', to: '/policies/refunds' },
]

export function MobileMenu() {
  const open = useUIStore((state) => state.menuOpen)
  const closeMenu = useUIStore((state) => state.closeMenu)
  const panelRef = useRef(null)
  const reduceMotion = useReducedMotion()

  useDialog({ open, onClose: closeMenu, panelRef })
  useLockBodyScroll(open)

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[75] lg:hidden">
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeMenu}
          />

          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            initial={reduceMotion ? { opacity: 0 } : { x: '-100%' }}
            animate={reduceMotion ? { opacity: 1 } : { x: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { x: '-100%' }}
            transition={{ duration: 0.34, ease: [0.22, 0.61, 0.36, 1] }}
            className="absolute inset-y-0 left-0 flex w-full max-w-[26rem] flex-col overflow-y-auto bg-canvas px-6 pb-8 pt-5 shadow-lift"
          >
            <div className="flex items-center justify-between">
              <Link
                to="/"
                onClick={closeMenu}
                className="font-display text-[1.9rem] leading-none tracking-[-0.025em] text-ink"
              >
                atelier<span className="text-brand">.</span>
              </Link>
              <button
                type="button"
                onClick={closeMenu}
                aria-label="Close navigation menu"
                className="flex size-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink"
              >
                <X className="size-5" />
              </button>
            </div>

            <Ornament variant="flourish" className="mt-7 text-champagne" />

            <nav aria-label="Mobile navigation" className="mt-8">
              <ul className="space-y-1">
                {primaryNavigation.map((item, index) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      onClick={closeMenu}
                      className={({ isActive }) =>
                        `group flex items-baseline gap-4 border-b border-line/45 py-3.5 transition-colors ${
                          isActive ? 'text-brand' : 'text-ink hover:text-brand'
                        }`
                      }
                    >
                      <span className="text-[0.58rem] tabular-nums tracking-[0.12em] text-muted/70">
                        0{index + 1}
                      </span>
                      <span className="font-display text-[2rem] leading-tight">{item.label}</span>
                      <ArrowUpRight className="ml-auto size-4 self-center text-muted/50 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="mt-7">
              <p className="eyebrow text-muted">More from the atelier</p>
              <ul className="mt-4 space-y-2.5">
                {secondaryLinks.map((item) => (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      onClick={closeMenu}
                      className="text-[0.82rem] text-ink/80 transition-colors hover:text-brand"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-auto pt-10">
              <div className="rounded-md border border-line/70 bg-paper/60 p-4">
                <p className="eyebrow text-brand">The studio</p>
                <p className="mt-2 text-[0.8rem] leading-relaxed text-muted">
                  {brand.address.line1}
                  <br />
                  {brand.address.line2}, {brand.address.city} {brand.address.pincode}
                </p>
                <div className="mt-3 flex flex-wrap gap-4 text-[0.72rem] text-ink">
                  <a href={brand.phoneHref} className="inline-flex items-center gap-1.5 hover:text-brand">
                    <Phone className="size-3.5" /> {brand.phone}
                  </a>
                  <a
                    href={brand.instagram}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 hover:text-brand"
                  >
                    <Camera className="size-3.5" /> {brand.instagramHandle}
                  </a>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  )
}
