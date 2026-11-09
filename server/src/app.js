import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { env } from './config/env.js'
import { prisma } from './db/prisma.js'
import { UPLOADS_ROOT } from './lib/uploads.js'
import { errorHandler, notFoundHandler } from './middleware/errors.js'
import authRoutes from './modules/auth/routes.js'
import platformRoutes from './modules/platform/routes.js'
import storefrontRoutes from './modules/storefront/routes.js'
import checkoutRoutes from './modules/checkout/routes.js'
import orderRoutes from './modules/orders/routes.js'
import customRequestRoutes from './modules/custom-requests/routes.js'
import adminRoutes from './modules/admin/routes.js'

export const app = express()

app.disable('x-powered-by')
app.set('trust proxy', 1)
app.use(helmet())
app.use(
  cors({
    origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    credentials: true,
  }),
)
app.use(express.json({ limit: '2mb' }))
app.use(cookieParser())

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

app.use('/api/v1/auth', authRoutes)
app.use('/api/v1/platform', platformRoutes)
app.use('/api/v1/storefront', storefrontRoutes)
app.use('/api/v1/checkout', checkoutRoutes)
app.use('/api/v1/orders', orderRoutes)
app.use('/api/v1/custom-requests', customRequestRoutes)
app.use('/api/v1/admin', adminRoutes)

app.use(notFoundHandler)
app.use(errorHandler)

export default app
