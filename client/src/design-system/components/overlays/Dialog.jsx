import { useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'
import { useDialog } from '../../hooks/useDialog'
import { useLockBodyScroll } from '../../hooks/useLockBodyScroll'
import { cn } from '../../utilities/cn'

const sizes = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-2xl',
  lg: 'sm:max-w-4xl',
  xl: 'sm:max-w-6xl',
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
  bodyClassName,
  showHeader = true,
}) {
  const panelRef = useRef(null)
  const titleId = useId()
  const descriptionId = useId()
  const reduceMotion = useReducedMotion()

  useDialog({ open, onClose, panelRef })
  useLockBodyScroll(open)

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center">
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />

          <div className="relative z-10 flex max-h-[100dvh] w-full justify-center sm:p-6">
            <motion.div
              ref={panelRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-labelledby={title ? titleId : undefined}
              aria-describedby={description ? descriptionId : undefined}
              aria-label={title ? undefined : 'Dialog'}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 26, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.995 }}
              transition={{ duration: 0.24, ease: [0.22, 0.61, 0.36, 1] }}
              className={cn(
                'relative flex max-h-[94dvh] w-full flex-col overflow-hidden bg-paper shadow-lift',
                'rounded-t-xl sm:rounded-lg',
                sizes[size] ?? sizes.md,
                className,
              )}
            >
              {showHeader ? (
                <div className="flex items-start justify-between gap-4 border-b border-line/65 px-6 py-5">
                  <div>
                    {title ? (
                      <h2 id={titleId} className="text-xl font-display text-ink">
                        {title}
                      </h2>
                    ) : null}
                    {description ? (
                      <p id={descriptionId} className="mt-1.5 text-[0.78rem] leading-relaxed text-muted">
                        {description}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink"
                  >
                    <X className="size-4.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close dialog"
                  className="absolute right-4 top-4 z-20 flex size-9 items-center justify-center rounded-full bg-paper/85 text-ink shadow-soft backdrop-blur transition-colors hover:bg-paper"
                >
                  <X className="size-4.5" />
                </button>
              )}

              <div className={cn('min-h-0 flex-1 overflow-y-auto', bodyClassName)}>{children}</div>

              {footer ? (
                <div className="border-t border-line/65 bg-paper px-6 py-4">{footer}</div>
              ) : null}
            </motion.div>
          </div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  )
}
