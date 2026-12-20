import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Dialog } from '../overlays/Dialog'
import { Button } from '../buttons/Button'

const ConfirmContext = createContext(null)

/**
 * Promise-based confirmation dialog. Replaces window.confirm so destructive
 * actions use the same accessible, mobile-safe modal as the rest of the app.
 */
export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null)

  const confirm = useCallback(
    (options = {}) =>
      new Promise((resolve) => {
        setRequest({
          title: typeof options === 'string' ? 'Please confirm' : options.title || 'Please confirm',
          description: typeof options === 'string' ? options : options.description || '',
          confirmLabel:
            typeof options === 'string' ? 'Confirm' : options.confirmLabel || 'Confirm',
          cancelLabel:
            typeof options === 'string' ? 'Cancel' : options.cancelLabel || 'Not now',
          tone: typeof options === 'string' ? 'danger' : options.tone || 'danger',
          resolve,
        })
      }),
    [],
  )

  const close = useCallback((result) => {
    setRequest((current) => {
      current?.resolve(result)
      return null
    })
  }, [])

  const value = useMemo(() => ({ confirm }), [confirm])

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Dialog
        open={Boolean(request)}
        onClose={() => close(false)}
        title={request?.title}
        size="sm"
        footer={
          request ? (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => close(false)}>
                {request.cancelLabel}
              </Button>
              <Button
                variant={request.tone === 'danger' ? 'danger' : 'primary'}
                onClick={() => close(true)}
              >
                {request.confirmLabel}
              </Button>
            </div>
          ) : null
        }
      >
        <div className="flex gap-3 px-5 py-5 sm:px-6">
          <span
            className={
              request?.tone === 'danger'
                ? 'flex size-9 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger'
                : 'flex size-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand'
            }
          >
            <AlertTriangle className="size-4" strokeWidth={1.7} />
          </span>
          <p className="text-[0.82rem] leading-relaxed text-muted">
            {request?.description || 'This action cannot be undone.'}
          </p>
        </div>
      </Dialog>
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const value = useContext(ConfirmContext)
  if (!value) throw new Error('useConfirm must be used inside ConfirmProvider')
  return value.confirm
}
