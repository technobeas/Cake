import { Server } from 'socket.io'
import { env } from '../config/env.js'
import { prisma } from '../db/prisma.js'
import { verifyAccessToken } from './tokens.js'

let io = null

const allowedOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim())

function connectionError(code, message) {
  const error = new Error(message)
  error.data = { code }
  return error
}

export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  })

  io.use(async (socket, next) => {
    try {
      const scope = String(socket.handshake.auth?.scope ?? '').trim()
      const token = String(socket.handshake.auth?.token ?? '').trim()
      const shopSlug = String(
        socket.handshake.auth?.shopSlug ?? socket.handshake.headers['x-shop-slug'] ?? '',
      )
        .trim()
        .toLowerCase()

      if (!shopSlug) throw connectionError('SHOP_REQUIRED', 'Bakery context is required.')

      const shop = await prisma.shop.findUnique({ where: { slug: shopSlug } })
      if (!shop || !['ACTIVE', 'TRIAL'].includes(shop.status)) {
        throw connectionError('SHOP_NOT_FOUND', 'This bakery is not available.')
      }
      socket.data.shopId = shop.id

      // Storefront visitors are anonymous. They only listen for public catalogue
      // updates, never for orders, customers or staff events.
      if (scope === 'storefront') {
        socket.data.public = true
        next()
        return
      }

      if (!token) throw connectionError('AUTH_REQUIRED', 'Sign in to receive live updates.')

      const payload = verifyAccessToken(token)
      const user = await prisma.user.findUnique({ where: { id: payload.sub } })
      if (!user?.isActive) throw connectionError('ACCOUNT_INACTIVE', 'This account is not active.')

      const membership = await prisma.shopUser.findUnique({
        where: { shopId_userId: { shopId: shop.id, userId: user.id } },
      })
      if (!membership?.isActive) {
        throw connectionError('STAFF_FORBIDDEN', 'Your role cannot receive studio updates.')
      }

      socket.data.userId = user.id
      next()
    } catch (error) {
      if (!error.data && error.code) {
        error.data = { code: error.code, status: error.statusCode }
      }
      next(error)
    }
  })

  io.on('connection', (socket) => {
    const shopId = socket.data.shopId
    if (socket.data.public) {
      socket.join(`public:${shopId}`)
      return
    }
    socket.join(`shop:${shopId}`)
    socket.emit('kitchen:ready', {
      shopId,
      at: new Date().toISOString(),
    })
  })

  return io
}

export function emitKitchenUpdate(shopId, payload = {}) {
  if (!io || !shopId) return
  io.to(`shop:${shopId}`).emit('kitchen:changed', {
    ...payload,
    at: new Date().toISOString(),
  })
}

export function emitCatalogueUpdate(shopId, payload = {}) {
  if (!io || !shopId) return
  io.to(`public:${shopId}`).emit('catalogue:changed', {
    ...payload,
    at: new Date().toISOString(),
  })
}

export function emitNotification(shopId, payload = {}) {
  if (!io || !shopId) return
  io.to(`shop:${shopId}`).emit('notification:new', {
    ...payload,
    at: new Date().toISOString(),
  })
}
