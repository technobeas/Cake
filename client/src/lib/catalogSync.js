import { getShopSlug } from './tenant'

const CHANNEL_NAME = 'atelier.catalogue'
const STORAGE_KEY = 'atelier.catalogue.updated'
const LOCAL_EVENT = 'atelier:catalogue-changed'

let channel = null

function broadcastChannel() {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null
  if (!channel) channel = new BroadcastChannel(CHANNEL_NAME)
  return channel
}

/**
 * Admin writes announce a catalogue change so every storefront tab reloads the
 * public products, categories and studio content. BroadcastChannel handles tabs
 * on the same device; the storage event remains a fallback for older browsers.
 */
export function notifyCatalogueChanged(reason = 'catalogue') {
  if (typeof window === 'undefined') return
  const payload = {
    reason,
    shopSlug: getShopSlug(),
    at: Date.now(),
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Storage can be unavailable in restricted browser modes.
  }

  broadcastChannel()?.postMessage(payload)
  window.dispatchEvent(new CustomEvent(LOCAL_EVENT, { detail: payload }))
}

export function subscribeCatalogueChanges(handler) {
  if (typeof window === 'undefined') return () => {}

  const onStorage = (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return
    try {
      handler(JSON.parse(event.newValue))
    } catch {
      handler({ reason: 'catalogue' })
    }
  }
  const onLocal = (event) => handler(event.detail ?? { reason: 'catalogue' })
  const activeChannel = broadcastChannel()
  const onMessage = (event) => handler(event.data ?? { reason: 'catalogue' })

  window.addEventListener('storage', onStorage)
  window.addEventListener(LOCAL_EVENT, onLocal)
  activeChannel?.addEventListener('message', onMessage)

  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(LOCAL_EVENT, onLocal)
    activeChannel?.removeEventListener('message', onMessage)
  }
}
