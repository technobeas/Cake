import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { validate } from '../../lib/validation.js'
import { requireAuth } from '../../middleware/auth.js'
import { publicShop } from '../../middleware/tenant.js'
import { resolveCustomer } from '../customers/middleware.js'
import {
  clearAllNotifications,
  clearNotification,
  flushPendingPush,
  getCustomerPreferences,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationSummary,
  pushConfiguration,
  registerPushSubscription,
  removePushSubscription,
  updateCustomerPreferences,
} from './service.js'

const router = Router()
router.use(publicShop())
router.use(requireAuth)
router.use(resolveCustomer)

const pushLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many notification changes. Please wait a while and try again.',
    },
  },
})

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unread: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((value) => value === true || value === 'true'),
  days: z.coerce.number().int().min(1).max(90).default(3),
})

const preferencesSchema = z
  .object({
    orderUpdates: z.boolean().optional(),
    paymentUpdates: z.boolean().optional(),
    offers: z.boolean().optional(),
    birthdayOffers: z.boolean().optional(),
    bakeryUpdates: z.boolean().optional(),
    pushEnabled: z.boolean().optional(),
    pushTransactional: z.boolean().optional(),
    pushMarketing: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Choose at least one preference.')

const pushSubscribeSchema = z.object({
  endpoint: z.string().trim().url().max(1000),
  keys: z.object({
    p256dh: z.string().trim().min(20).max(500),
    auth: z.string().trim().min(8).max(200),
  }),
})

const pushUnsubscribeSchema = z.object({
  endpoint: z.string().trim().max(1000),
})

const scope = (req) => ({
  shopId: req.shop.id,
  audience: 'CUSTOMER',
  customerId: req.customer.id,
})

router.get('/', validate(listSchema, 'query'), async (req, res) => {
  const result = await listNotifications({
    ...scope(req),
    page: req.validatedQuery.page,
    limit: req.validatedQuery.limit,
    unreadOnly: req.validatedQuery.unread,
    days: req.validatedQuery.days,
  })
  void flushPendingPush(req.shop.id)
  res.json({ data: { notifications: result.notifications }, meta: result.meta })
})

router.get('/summary', async (req, res) => {
  res.json({ data: await notificationSummary({ ...scope(req), days: 3 }) })
})

router.get('/preferences', async (req, res) => {
  res.json({
    data: {
      preferences: await getCustomerPreferences(req.shop.id, req.customer.id),
      push: pushConfiguration(),
    },
  })
})

router.patch('/preferences', validate(preferencesSchema), async (req, res) => {
  const preferences = await updateCustomerPreferences(
    req.shop.id,
    req.customer.id,
    req.body,
  )
  res.json({ data: { preferences, push: pushConfiguration() } })
})

router.post('/read-all', async (req, res) => {
  const updated = await markAllNotificationsRead(scope(req))
  res.json({ data: { updated } })
})

router.delete('/', async (req, res) => {
  const cleared = await clearAllNotifications(scope(req))
  res.json({ data: { cleared } })
})

router.patch('/:id/read', async (req, res) => {
  await markNotificationRead({ ...scope(req), id: req.params.id })
  res.json({ data: { read: true } })
})

router.delete('/:id', async (req, res) => {
  await clearNotification({ ...scope(req), id: req.params.id })
  res.status(204).end()
})

router.get('/push/key', async (req, res) => {
  res.json({ data: pushConfiguration() })
})

router.post('/push/subscribe', pushLimiter, validate(pushSubscribeSchema), async (req, res) => {
  const subscription = await registerPushSubscription(
    req.shop,
    req.customer,
    req.body,
    req.get('user-agent'),
  )
  res.status(201).json({
    data: {
      subscription: {
        id: subscription.id,
        endpoint: subscription.endpoint,
        createdAt: subscription.createdAt,
      },
      preferences: await getCustomerPreferences(req.shop.id, req.customer.id),
    },
  })
})

router.delete('/push/subscribe', pushLimiter, validate(pushUnsubscribeSchema), async (req, res) => {
  const result = await removePushSubscription(req.shop, req.customer, req.body.endpoint)
  res.json({ data: result })
})

export default router
