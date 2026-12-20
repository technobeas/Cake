import { io } from 'socket.io-client'
import {
  getAdminAccessToken,
  getShopSlug,
  getAdminSocketUrl,
  refreshAdminSession,
} from './adminApi'

const NO_REFRESH_CODES = new Set([
  'ACCOUNT_INACTIVE',
  'SHOP_REQUIRED',
  'SHOP_NOT_FOUND',
  'KITCHEN_FORBIDDEN',
])

function realtimeDisabled() {
  return typeof window !== 'undefined' && window.__CAKE_ATELIER_REALTIME_ENABLED__ === false
}

export function connectKitchenRealtime({ onChange, onNotification, onStatus } = {}) {
  if (typeof window === 'undefined' || realtimeDisabled()) return () => {}

  let refreshing = false
  const socket = io(getAdminSocketUrl(), {
    path: '/socket.io',
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 8_000,
    auth: (callback) =>
      callback({
        token: getAdminAccessToken(),
        shopSlug: getShopSlug(),
      }),
  })

  socket.on('connect', () => onStatus?.('live'))
  socket.on('disconnect', () => onStatus?.('offline'))
  socket.on('connect_error', async (error) => {
    onStatus?.('offline')
    const status = error?.context?.status
    const code = error?.data?.code
    // No Socket.IO server on this deployment: stop retrying.
    if (status === 404) {
      socket.close()
      return
    }
    // Only an authentication failure needs a new access token. Network errors
    // and server errors are handled by Socket.IO's normal reconnect.
    if (status !== 401 && code !== 'UNAUTHORIZED' && code !== 'TOKEN_EXPIRED') return
    if (refreshing || NO_REFRESH_CODES.has(code)) return

    refreshing = true
    try {
      await refreshAdminSession()
    } catch {
      // The next automatic reconnect will try again with whatever session remains.
    } finally {
      refreshing = false
    }
  })
  socket.on('kitchen:changed', (payload) => onChange?.(payload))
  socket.on('notification:new', (payload) => onNotification?.(payload))

  return () => socket.close()
}
