import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { requireAuth } from '../../middleware/auth.js'
import { shopMember } from '../../middleware/tenant.js'
import { validate } from '../../lib/validation.js'
import { BROADCAST_TYPES } from './templates.js'
import {
  broadcastMarketing,
  clearAllNotifications,
  clearNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationSummary,
  pushConfiguration,
  registerAdminPushSubscription,
  removeAdminPushSubscription,
  syncOperationalNotifications,
} from './service.js'

const router = Router()

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unread: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((value) => value === true || value === 'true'),
  sync: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .default(false)
    .transform((value) => value === true || value === 'true'),
})

const broadcastSchema = z.object({
  type: z.enum(BROADCAST_TYPES),
  title: z.string().trim().min(3).max(80),
  body: z.string().trim().min(5).max(240),
  couponCode: z
    .string()
    .trim()
    .toUpperCase()
    .max(40)
    .regex(/^[A-Z0-9-]*$/, 'Use letters, numbers or dashes for the coupon code.')
    .optional(),
  link: z
    .string()
    .trim()
    .max(160)
    .regex(/^\/[A-Za-z0-9][A-Za-z0-9/?=&._-]*$/, 'Use a path inside the storefront, for example /shop.')
    .optional(),
})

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
  audience: 'ADMIN',
  userId: req.user.id,
})

router.use(requireAuth)
router.use(shopMember('notifications.view'))

router.get('/', validate(listSchema, 'query'), async (req, res) => {
  const { page, limit, unread, sync } = req.validatedQuery
  if (sync && page === 1 && !unread) {
    try {
      await syncOperationalNotifications(req.shop)
    } catch {
      // Operational sweeps are best effort; the inbox must still open.
    }
  }
  const result = await listNotifications({ ...scope(req), page, limit, unreadOnly: unread })
  res.json({ data: { notifications: result.notifications }, meta: result.meta })
})

router.get('/summary', async (req, res) => {
  res.json({ data: await notificationSummary(scope(req)) })
})

router.get('/push', shopMember('notifications.view'), async (req, res) => {
  const [devices, customers, marketingDevices, transactionalDevices] = await Promise.all([
    prisma.pushSubscription.count({ where: { shopId: req.shop.id, customerId: { not: null } } }),
    prisma.pushSubscription.findMany({
      where: { shopId: req.shop.id, customerId: { not: null } },
      distinct: ['customerId'],
      select: { customerId: true },
    }),
    prisma.pushSubscription.count({
      where: {
        shopId: req.shop.id,
        customerId: { not: null },
        customer: {
          marketingConsent: true,
          pushConsent: true,
          notificationPreference: { is: { pushEnabled: true, pushMarketing: true } },
        },
      },
    }),
    prisma.pushSubscription.count({
      where: {
        shopId: req.shop.id,
        customerId: { not: null },
        customer: {
          pushConsent: true,
          notificationPreference: { is: { pushEnabled: true, pushTransactional: true } },
        },
      },
    }),
  ])
  res.json({
    data: {
      ...pushConfiguration(),
      devices,
      customers: customers.length,
      marketingDevices,
      transactionalDevices,
    },
  })
})

router.post(
  '/push/subscribe',
  validate(pushSubscribeSchema),
  async (req, res) => {
    const subscription = await registerAdminPushSubscription(
      req.shop,
      req.user,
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
      },
    })
  },
)

router.delete('/push/subscribe', validate(pushUnsubscribeSchema), async (req, res) => {
  res.json({ data: await removeAdminPushSubscription(req.shop, req.user, req.body.endpoint) })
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

router.post(
  '/broadcast',
  shopMember('notifications.manage'),
  validate(broadcastSchema),
  async (req, res) => {
    const result = await broadcastMarketing(req.shop, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.status(201).json({ data: result })
  },
)

export default router
