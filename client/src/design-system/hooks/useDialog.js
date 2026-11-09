import { useEffect, useRef } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * Shared behaviour for dialogs, drawers and bottom sheets:
 * Escape to close, Tab is trapped inside the panel, and focus returns to the
 * element that opened it.
 */
export function useDialog({ open, onClose, panelRef }) {
  const restoreRef = useRef(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return undefined

    restoreRef.current = document.activeElement
    const panel = panelRef?.current

    const getFocusable = () =>
      panel
        ? Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
            (element) => element.getClientRects().length > 0 && element.getAttribute('aria-hidden') !== 'true',
          )
        : []

    const focusTimer = window.setTimeout(() => {
      const preferred = panel?.querySelector('[data-autofocus]')
      const target = preferred || getFocusable()[0] || panel
      target?.focus?.()
    }, 30)

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current?.()
        return
      }

      if (event.key !== 'Tab' || !panel) return
      const focusable = getFocusable()
      if (focusable.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement

      if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('keydown', handleKeyDown)
      const restore = restoreRef.current
      if (restore && typeof restore.focus === 'function') {
        window.setTimeout(() => restore.focus(), 0)
      }
    }
  }, [open, panelRef])
}
