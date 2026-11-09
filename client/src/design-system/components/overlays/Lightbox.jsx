import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useDialog } from '../../hooks/useDialog'
import { useLockBodyScroll } from '../../hooks/useLockBodyScroll'

export function Lightbox({ open, items = [], index = 0, onClose, onIndexChange }) {
  const panelRef = useRef(null)
  const reduceMotion = useReducedMotion()
  const item = items[index]

  useDialog({ open, onClose, panelRef })
  useLockBodyScroll(open)

  useEffect(() => {
    if (!open) return undefined
    function handleKeys(event) {
      if (event.key === 'ArrowRight' && items.length > 1) {
        onIndexChange?.((index + 1) % items.length)
      }
      if (event.key === 'ArrowLeft' && items.length > 1) {
        onIndexChange?.((index - 1 + items.length) % items.length)
      }
    }
    document.addEventListener('keydown', handleKeys)
    return () => document.removeEventListener('keydown', handleKeys)
  }, [open, index, items.length, onIndexChange])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open && item ? (
        <motion.div
          className="fixed inset-0 z-[80] flex flex-col bg-ink/95 text-canvas backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          role="dialog"
          aria-modal="true"
          aria-label="Image gallery"
          ref={panelRef}
          tabIndex={-1}
        >
          <div className="flex items-center justify-between px-4 py-4 sm:px-8">
            <p className="text-[0.68rem] uppercase tracking-[0.18em] text-canvas/60">
              {index + 1} / {items.length}
            </p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close gallery"
              className="flex size-10 items-center justify-center rounded-full text-canvas/75 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-5" />
            </button>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4 sm:px-16">
            {items.length > 1 ? (
              <button
                type="button"
                onClick={() => onIndexChange?.((index - 1 + items.length) % items.length)}
                aria-label="Previous image"
                className="absolute left-2 z-10 flex size-11 items-center justify-center rounded-full bg-ink/50 text-canvas transition-colors hover:bg-ink hover:text-white sm:left-5"
              >
                <ChevronLeft className="size-6" />
              </button>
            ) : null}

            <motion.img
              key={item.src}
              src={item.src}
              alt={item.alt}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="max-h-[74dvh] max-w-full object-contain shadow-lift"
            />

            {items.length > 1 ? (
              <button
                type="button"
                onClick={() => onIndexChange?.((index + 1) % items.length)}
                aria-label="Next image"
                className="absolute right-2 z-10 flex size-11 items-center justify-center rounded-full bg-ink/50 text-canvas transition-colors hover:bg-ink hover:text-white sm:right-5"
              >
                <ChevronRight className="size-6" />
              </button>
            ) : null}
          </div>

          <div className="px-6 pb-8 text-center">
            {item.caption ? (
              <p className="font-display text-xl text-canvas/90">{item.caption}</p>
            ) : null}
            <p className="mt-1 text-[0.7rem] uppercase tracking-[0.16em] text-canvas/45">
              The Cake Atelier
            </p>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  )
}
