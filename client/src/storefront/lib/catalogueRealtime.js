import { io } from 'socket.io-client'
import { API_BASE } from './api'

function socketUrl() {
  if (/^https?:\/\//i.test(API_BASE)) return new URL(API_BASE).origin
  if (typeof window !== 'undefined') return window.location.origin
  return undefined
}

function realtimeDisabled() {
  return typeof window !== 'undefined' && window.__CAKE_ATELIER_REALTIME_ENABLED__ === false
}

/**
 * Listen for public catalogue updates from the API. This works across tabs,
 * browsers and devices, so an admin edit reaches every open storefront.
 */
export function subscribeShopCatalogue(shopSlug, onChanged) {
  if (!shopSlug || typeof window === 'undefined' || realtimeDisabled()) return () => {}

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
  socket.on('connect_error', (error) => {
    // No Socket.IO server on this deployment: stop retrying.
    if (error?.context?.status === 404) socket.close()
  })
  // After a dropped connection, reload once to catch any change missed offline.
  socket.io.on('reconnect', () => onChanged?.({ reason: 'reconnect' }))

  return () => socket.disconnect()
}
