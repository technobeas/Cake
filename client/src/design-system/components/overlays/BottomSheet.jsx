import { useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'
import { useDialog } from '../../hooks/useDialog'
import { useLockBodyScroll } from '../../hooks/useLockBodyScroll'
import { cn } from '../../utilities/cn'

export function BottomSheet({ open, onClose, title, children, footer, className, bodyClassName }) {
  const panelRef = useRef(null)
  const titleId = useId()
  const reduceMotion = useReducedMotion()

  useDialog({ open, onClose, panelRef })
  useLockBodyScroll(open)

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center">
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />

          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            aria-label={title ? undefined : 'Panel'}
            initial={reduceMotion ? { opacity: 0 } : { y: '100%' }}
            animate={reduceMotion ? { opacity: 1 } : { y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { y: '100%' }}
            transition={{ duration: 0.3, ease: [0.22, 0.61, 0.36, 1] }}
            className={cn(
              'relative z-10 flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-paper shadow-lift',
              className,
            )}
          >
            <div className="flex items-center justify-between gap-4 border-b border-line/70 px-5 py-4">
              <h2 id={titleId} className="font-display text-2xl text-ink">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close panel"
                className="flex size-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-5', bodyClassName)}>{children}</div>

            {footer ? <div className="border-t border-line/70 px-5 py-4">{footer}</div> : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  )
}
