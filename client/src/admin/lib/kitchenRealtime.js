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

export function connectKitchenRealtime({ onChange, onNotification, onStatus } = {}) {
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
    if (refreshing || NO_REFRESH_CODES.has(error?.data?.code)) return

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
