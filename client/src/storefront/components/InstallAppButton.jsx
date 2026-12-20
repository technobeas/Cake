import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { useCatalog } from '../lib/CatalogContext'
import { cn } from '../../design-system/utilities/cn'

function isStandalone() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  )
}

function isIos() {
  if (typeof navigator === 'undefined') return false
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

/**
 * Captures Chromium's install prompt so the shop can offer a deliberate
 * "Install app" action. iOS never fires that event, so the button explains the
 * Share → Add to Home Screen route instead of doing nothing.
 */
export function InstallAppButton({ className, tone = 'light' }) {
  const styles =
    tone === 'header'
      ? 'inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-paper px-3 text-[0.56rem] font-medium uppercase tracking-[0.12em] text-ink hover:border-ink'
      : tone === 'light'
        ? 'inline-flex items-center gap-1.5 text-[0.66rem] uppercase tracking-[0.12em] text-canvas/55 hover:text-champagne'
        : 'inline-flex items-center gap-1.5 text-[0.66rem] uppercase tracking-[0.12em] text-muted hover:text-brand'
  const { shop } = useCatalog()
  const [promptEvent, setPromptEvent] = useState(null)
  const [installed, setInstalled] = useState(isStandalone)

  useEffect(() => {
    const onPrompt = (event) => {
      event.preventDefault()
      setPromptEvent(event)
    }
    const onInstalled = () => {
      setInstalled(true)
      setPromptEvent(null)
      toast.success('App installed', { description: 'The bakery is now on your home screen.' })
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed) return null

  async function install() {
    if (promptEvent) {
      promptEvent.prompt()
      const choice = await promptEvent.userChoice.catch(() => null)
      if (choice?.outcome === 'accepted') setInstalled(true)
      setPromptEvent(null)
      return
    }

    toast.info(`Install ${shop?.name || 'the bakery'} as an app`, {
      description: isIos()
        ? 'Tap Share in Safari, then “Add to Home Screen”.'
        : 'Open the browser menu and choose “Install app” or “Add to Home screen”.',
      duration: 7000,
    })
  }

  return (
    <button
      type="button"
      onClick={install}
      className={cn(styles, 'transition-colors', className)}
    >
      <Download className="size-3.5" aria-hidden="true" />
      Install app
    </button>
  )
}
