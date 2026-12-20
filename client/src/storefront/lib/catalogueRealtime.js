import { io } from 'socket.io-client'
import { API_BASE } from './api'

function socketUrl() {
  if (/^https?:\/\//i.test(API_BASE)) return new URL(API_BASE).origin
  if (typeof window !== 'undefined') return window.location.origin
  return undefined
}

/**
 * Listen for public catalogue updates from the API. This works across tabs,
 * browsers and devices, so an admin edit reaches every open storefront.
 */
export function subscribeShopCatalogue(shopSlug, onChanged) {
  if (!shopSlug || typeof window === 'undefined') return () => {}

  let socket
  try {
    socket = io(socketUrl(), {
      path: '/socket.io',
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionDelay: 1_500,
      reconnectionDelayMax: 15_000,
      auth: { scope: 'storefront', shopSlug },
    })
  } catch {
    return () => {}
  }

  socket.on('catalogue:changed', (payload) => {
    if (payload?.shopSlug && payload.shopSlug !== shopSlug) return
    onChanged?.(payload)
  })
  // After a dropped connection, reload once to catch any change missed offline.
  socket.io.on('reconnect', () => onChanged?.({ reason: 'reconnect' }))

  return () => socket.disconnect()
}
