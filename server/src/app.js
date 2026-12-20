import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { env } from './config/env.js'
import { prisma, requestPrismaScope } from './db/prisma.js'
import { UPLOADS_ROOT } from './lib/uploads.js'
import { errorHandler, notFoundHandler } from './middleware/errors.js'
import { apiLimiter } from './middleware/rateLimit.js'
import { emitCatalogueUpdate } from './lib/realtime.js'
import authRoutes from './modules/auth/routes.js'
import customerAuthRoutes from './modules/customers/authRoutes.js'
import customerRoutes from './modules/customers/routes.js'
import platformRoutes from './modules/platform/routes.js'
import storefrontRoutes from './modules/storefront/routes.js'
import checkoutRoutes from './modules/checkout/routes.js'
import orderRoutes from './modules/orders/routes.js'
import readyOrderRoutes from './modules/orders/readyRoutes.js'
import rescheduleRoutes from './modules/reschedules/routes.js'
import reportRoutes from './modules/reports/routes.js'
import backupRoutes from './modules/backup/routes.js'
import customRequestRoutes from './modules/custom-requests/routes.js'
import catalogueRoutes from './modules/catalogue/routes.js'
import pickupRoutes from './modules/pickup/routes.js'
import adminRoutes from './modules/admin/routes.js'
import notificationAdminRoutes from './modules/notifications/adminRoutes.js'
import notificationCustomerRoutes from './modules/notifications/customerRoutes.js'

export const app = express()

app.disable('x-powered-by')
app.set('trust proxy', 1)
app.use(
  helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  }),
)
app.use(
  cors({
    origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    credentials: true,
  }),
)
app.use(express.json({ limit: '2mb' }))
app.use(cookieParser())
app.use('/api/v1', requestPrismaScope)
app.use('/api/v1', apiLimiter)

// Any studio change that shapes the storefront tells open storefront tabs to
// reload their public catalogue. Orders and kitchen writes are not included.
app.use('/api/v1/admin', (req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next()
  if (
    !/^\/api\/v1\/admin\/(catalogue|shop|pickup|delivery|coupons|loyalty|birthdays)(\/|$|\?)/.test(
      req.originalUrl,
    )
  ) {
    return next()
  }
  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 400 && req.shop?.id) {
      emitCatalogueUpdate(req.shop.id, {
        reason: `${req.method} ${req.originalUrl}`,
        shopSlug: req.shop.slug,
      })
    }
  })
  next()
})

app.use(
  '/uploads',
  (req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
    next()
  },
  express.static(UPLOADS_ROOT, { maxAge: '7d', fallthrough: true }),
)

app.get('/api/v1/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({ data: { status: 'ok', database: 'up' } })
  } catch {
    res.status(503).json({ data: { status: 'degraded', database: 'down' } })
  }
})

app.use('/api/v1/auth/customer', customerAuthRoutes)
app.use('/api/v1/auth', authRoutes)
app.use('/api/v1/customer/notifications', notificationCustomerRoutes)
app.use('/api/v1/customer', customerRoutes)
app.use('/api/v1/platform', platformRoutes)
app.use('/api/v1/storefront', storefrontRoutes)
app.use('/api/v1/checkout', checkoutRoutes)
app.use('/api/v1/orders', orderRoutes)
app.use('/api/v1/custom-requests', customRequestRoutes)
app.use('/api/v1/admin/catalogue', catalogueRoutes)
app.use('/api/v1/admin/pickup', pickupRoutes)
app.use('/api/v1/admin/notifications', notificationAdminRoutes)
app.use('/api/v1/admin/ready', readyOrderRoutes)
app.use('/api/v1/admin/reschedules', rescheduleRoutes)
app.use('/api/v1/admin/reports', reportRoutes)
app.use('/api/v1/admin/backup', backupRoutes)
app.use('/api/v1/admin', adminRoutes)

app.use(notFoundHandler)
app.use(errorHandler)

export default app
