import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { isoToDate } from '../../lib/dates.js'
import { serializeOrder } from '../../lib/serializers.js'
import {
  dateOnlySchema,
  emailSchema,
  idSchema,
  paginationSchema,
  phoneSchema,
  validate,
} from '../../lib/validation.js'
import { requireAuth } from '../../middleware/auth.js'
import { publicShop } from '../../middleware/tenant.js'
import { resolveCustomer } from './middleware.js'
import {
  CONSENT_TYPES,
  POLICY_VERSION,
  customerDashboard,
  listConsentState,
  recordConsent,
  serializeAddress,
  serializeCustomer,
  setDefaultAddress,
} from './service.js'
import {
  attachReferral,
  ensureReferralCode,
  loyaltyConfig,
  publicLoyaltyConfig,
} from './loyalty.js'
import { cancelOrderRescheduleRequest, requestOrderReschedule } from '../reschedules/service.js'

const router = Router()
router.use(publicShop())
router.use(requireAuth)
router.use(resolveCustomer)

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: z.union([emailSchema, z.literal('')]).optional(),
  phone: phoneSchema.optional(),
  birthday: z
    .union([dateOnlySchema, z.literal(''), z.null()])
    .optional(),
})

const addressFields = {
  label: z.string().trim().min(1).max(30).default('Home'),
  recipient: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  line1: z.string().trim().min(5).max(120),
  line2: z.string().trim().max(120).optional(),
  area: z.string().trim().min(2).max(80),
  landmark: z.string().trim().max(80).optional(),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code.'),
  instructions: z.string().trim().max(200).optional(),
  isDefault: z.boolean().default(false),
}

const addressCreateSchema = z.object(addressFields)
const addressUpdateSchema = z.object(addressFields).partial()

const consentSchema = z.object({
  type: z.enum(CONSENT_TYPES),
  granted: z.boolean(),
})

const referralSchema = z.object({
  code: z.string().trim().toUpperCase().min(3).max(20),
})

const referralApplyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Too many referral attempts. Please wait a few minutes and try again.',
    },
  },
})

const deletionSchema = z.object({
  reason: z.string().trim().max(300).optional(),
})

async function defaultAddressAfterChange(tx, shopId, customerId) {
  const remaining = await tx.customerAddress.findFirst({
    where: { shopId, customerId },
    orderBy: { createdAt: 'asc' },
  })
  if (!remaining) return
  const stillDefault = await tx.customerAddress.count({
    where: { shopId, customerId, isDefault: true },
  })
  if (stillDefault === 0) {
    await tx.customerAddress.update({ where: { id: remaining.id }, data: { isDefault: true } })
  }
}

router.get('/profile', async (req, res) => {
  const dashboard = await customerDashboard(req.shop, req.customer)
  res.json({ data: dashboard })
})

router.patch('/profile', validate(profileUpdateSchema), async (req, res) => {
  const { name, email, phone, birthday } = req.body
  const customer = req.customer

  if (email !== undefined && email !== (customer.email ?? '')) {
    throw ApiError.badRequest(
      'EMAIL_MANAGED_BY_GOOGLE',
      'Your email is managed by your Google account.',
    )
  }

  if (phone && phone !== customer.phone) {
    const clash = await prisma.customerProfile.findUnique({
      where: { shopId_phone: { shopId: req.shop.id, phone } },
    })
    if (clash && clash.id !== customer.id) {
      throw ApiError.conflict('PHONE_IN_USE', 'That mobile number is already on another account.')
    }
    const phoneOwner = await prisma.user.findUnique({ where: { phone } })
    if (phoneOwner && phoneOwner.id !== req.user.id) {
      throw ApiError.conflict('PHONE_IN_USE', 'That mobile number is already on another account.')
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (phone || name) {
      await tx.user.update({
        where: { id: req.user.id },
        data: {
          ...(phone ? { phone } : {}),
          ...(name ? { name } : {}),
        },
      })
    }

    return tx.customerProfile.update({
      where: { id: customer.id },
      data: {
        ...(name ? { name } : {}),
        ...(phone ? { phone } : {}),
        ...(birthday !== undefined
          ? { birthday: birthday ? isoToDate(birthday) : null }
          : {}),
      },
    })
  })

  res.json({ data: { customer: serializeCustomer(updated) } })
})

router.get('/orders', validate(paginationSchema, 'query'), async (req, res) => {
  const { page, limit } = req.validatedQuery
  const where = { shopId: req.shop.id, customerId: req.customer.id }

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: {
        items: true,
        payments: { orderBy: { createdAt: 'asc' } },
        pickupWindow: true,
      },
      orderBy: { placedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.order.count({ where }),
  ])

  res.json({
    data: { orders: orders.map(serializeOrder) },
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  })
})

const rescheduleAddressSchema = z.object({
  line1: z.string().trim().min(5).max(120),
  line2: z.string().trim().max(120).optional(),
  area: z.string().trim().min(2).max(80),
  landmark: z.string().trim().max(80).optional(),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code.'),
  instructions: z.string().trim().max(200).optional(),
})

const rescheduleRequestSchema = z.object({
  fulfilment: z.enum(['PICKUP', 'DELIVERY']).optional(),
  date: dateOnlySchema,
  windowId: idSchema,
  address: rescheduleAddressSchema.optional(),
  note: z.string().trim().max(300).optional(),
})

router.post(
  '/orders/:code/reschedule-requests',
  validate(rescheduleRequestSchema),
  async (req, res) => {
    const request = await requestOrderReschedule(
      req.shop,
      req.customer,
      req.params.code,
      req.body,
    )
    res.status(201).json({ data: { request } })
  },
)

router.post('/orders/:code/reschedule-requests/:requestId/cancel', async (req, res) => {
  const request = await cancelOrderRescheduleRequest(
    req.shop,
    req.customer,
    req.params.code,
    req.params.requestId,
  )
  res.json({ data: { request } })
})

router.get('/addresses', async (req, res) => {
  const addresses = await prisma.customerAddress.findMany({
    where: { shopId: req.shop.id, customerId: req.customer.id },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
  })
  res.json({ data: { addresses: addresses.map(serializeAddress) } })
})

router.post('/addresses', validate(addressCreateSchema), async (req, res) => {
  const count = await prisma.customerAddress.count({
    where: { shopId: req.shop.id, customerId: req.customer.id },
  })
  if (count >= 10) {
    throw ApiError.badRequest('ADDRESS_LIMIT', 'You can save up to 10 addresses.')
  }

  const address = await prisma.$transaction(async (tx) => {
    const isDefault = req.body.isDefault || count === 0
    if (isDefault) {
      await tx.customerAddress.updateMany({
        where: { shopId: req.shop.id, customerId: req.customer.id },
        data: { isDefault: false },
      })
    }
    return tx.customerAddress.create({
      data: {
        shopId: req.shop.id,
        customerId: req.customer.id,
        ...req.body,
        isDefault,
      },
    })
  })

  res.status(201).json({ data: { address: serializeAddress(address) } })
})

router.patch('/addresses/:id', validate(addressUpdateSchema), async (req, res) => {
  const existing = await prisma.customerAddress.findFirst({
    where: { id: req.params.id, shopId: req.shop.id, customerId: req.customer.id },
  })
  if (!existing) throw ApiError.notFound('ADDRESS_NOT_FOUND', 'That address was not found.')

  const address = await prisma.$transaction(async (tx) => {
    if (req.body.isDefault) {
      await tx.customerAddress.updateMany({
        where: { shopId: req.shop.id, customerId: req.customer.id },
        data: { isDefault: false },
      })
    }
    return tx.customerAddress.update({
      where: { id: existing.id },
      data: req.body,
    })
  })

  res.json({ data: { address: serializeAddress(address) } })
})

router.delete('/addresses/:id', async (req, res) => {
  const existing = await prisma.customerAddress.findFirst({
    where: { id: req.params.id, shopId: req.shop.id, customerId: req.customer.id },
  })
  if (!existing) throw ApiError.notFound('ADDRESS_NOT_FOUND', 'That address was not found.')

  await prisma.$transaction(async (tx) => {
    await tx.customerAddress.delete({ where: { id: existing.id } })
    if (existing.isDefault) {
      await defaultAddressAfterChange(tx, req.shop.id, req.customer.id)
    }
  })

  res.status(204).end()
})

router.post('/addresses/:id/default', async (req, res) => {
  const existing = await prisma.customerAddress.findFirst({
    where: { id: req.params.id, shopId: req.shop.id, customerId: req.customer.id },
  })
  if (!existing) throw ApiError.notFound('ADDRESS_NOT_FOUND', 'That address was not found.')

  const address = await prisma.$transaction((tx) =>
    setDefaultAddress(tx, req.shop.id, req.customer.id, existing.id),
  )
  res.json({ data: { address: serializeAddress(address) } })
})

router.get('/consents', async (req, res) => {
  const [consents, history] = await Promise.all([
    listConsentState(prisma, req.shop.id, req.customer.id),
    prisma.customerConsent.findMany({
      where: { shopId: req.shop.id, customerId: req.customer.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
  ])

  res.json({
    data: {
      policyVersion: POLICY_VERSION,
      consents,
      history: history.map((entry) => ({
        id: entry.id,
        type: entry.type,
        granted: entry.granted,
        source: entry.source,
        policyVersion: entry.policyVersion,
        createdAt: entry.createdAt,
        revokedAt: entry.revokedAt,
      })),
    },
  })
})

router.put('/consents', validate(consentSchema), async (req, res) => {
  await recordConsent(prisma, {
    shopId: req.shop.id,
    customerId: req.customer.id,
    type: req.body.type,
    granted: req.body.granted,
    source: 'account',
  })
  const consents = await listConsentState(prisma, req.shop.id, req.customer.id)
  res.json({ data: { consents } })
})

const RECENT_ACTIVITY_DAYS = 2

router.get('/loyalty', validate(paginationSchema, 'query'), async (req, res) => {
  const { limit } = req.validatedQuery
  const config = loyaltyConfig(req.shop)
  const account = await prisma.loyaltyAccount.findUnique({
    where: { customerId: req.customer.id },
  })

  // The account screen only shows recent activity, so keep the query small.
  const since = new Date(Date.now() - RECENT_ACTIVITY_DAYS * 24 * 60 * 60 * 1000)
  const transactions = await prisma.loyaltyTransaction.findMany({
    where: {
      shopId: req.shop.id,
      customerId: req.customer.id,
      createdAt: { gte: since },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })

  res.json({
    data: {
      balance: account?.balance ?? 0,
      lifetimeEarned: account?.lifetimeEarned ?? 0,
      lifetimeRedeemed: account?.lifetimeRedeemed ?? 0,
      recentDays: RECENT_ACTIVITY_DAYS,
      config: publicLoyaltyConfig(config),
      transactions: transactions.map((entry) => ({
        id: entry.id,
        type: entry.type,
        points: entry.points,
        balanceAfter: entry.balanceAfter,
        reason: entry.reason,
        orderId: entry.orderId,
        expiresAt: entry.expiresAt,
        createdAt: entry.createdAt,
      })),
    },
    meta: {
      page: 1,
      limit,
      total: transactions.length,
      pages: 1,
      recentDays: RECENT_ACTIVITY_DAYS,
    },
  })
})

router.get('/referrals', validate(paginationSchema, 'query'), async (req, res) => {
  const customer = await prisma.customerProfile.findUnique({ where: { id: req.customer.id } })
  const code = await ensureReferralCode(prisma, req.shop.id, customer)
  const { page, limit } = req.validatedQuery
  const where = { shopId: req.shop.id, referrerId: customer.id }
  const [referrals, total, rewarded, received] = await Promise.all([
    prisma.referral.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: { referee: { select: { name: true, createdAt: true } } },
    }),
    prisma.referral.count({ where }),
    prisma.referral.aggregate({
      where: { ...where, status: 'REWARDED' },
      _sum: { rewardPoints: true },
    }),
    prisma.referral.findFirst({
      where: { shopId: req.shop.id, refereeId: customer.id },
      select: {
        status: true,
        rewardPoints: true,
        createdAt: true,
        qualifiedAt: true,
        rewardedAt: true,
      },
    }),
  ])
  const config = loyaltyConfig(req.shop)

  res.json({
    data: {
      code,
      friendRewardPoints: config.referralPoints,
      referredBy: received
        ? {
            status: received.status,
            rewardPoints: received.rewardPoints,
            createdAt: received.createdAt,
            qualifiedAt: received.qualifiedAt,
            rewardedAt: received.rewardedAt,
          }
        : null,
      invited: referrals.map((entry) => ({
        id: entry.id,
        name: entry.referee.name,
        status: entry.status,
        rewardPoints: entry.rewardPoints,
        createdAt: entry.createdAt,
        qualifiedAt: entry.qualifiedAt,
        rewardedAt: entry.rewardedAt,
      })),
      rewardedPoints: rewarded._sum.rewardPoints ?? 0,
    },
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  })
})

router.post('/referrals/apply', referralApplyLimiter, validate(referralSchema), async (req, res) => {
  const referral = await prisma.$transaction((tx) =>
    attachReferral(tx, req.shop, req.customer, req.body.code),
  )
  res.status(201).json({ data: { referral: { status: referral.status } } })
})

router.post('/deletion-request', validate(deletionSchema), async (req, res) => {
  const pending = await prisma.customerDeletionRequest.findFirst({
    where: { shopId: req.shop.id, customerId: req.customer.id, status: 'PENDING' },
  })
  if (pending) {
    throw ApiError.conflict('DELETION_ALREADY_REQUESTED', 'A deletion request is already open.')
  }

  const request = await prisma.$transaction(async (tx) => {
    const created = await tx.customerDeletionRequest.create({
      data: {
        shopId: req.shop.id,
        customerId: req.customer.id,
        reason: req.body.reason || null,
      },
    })
    await tx.customerProfile.update({
      where: { id: req.customer.id },
      data: { deletionRequestedAt: new Date() },
    })
    await tx.refreshToken.updateMany({
      where: { userId: req.user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    return created
  })

  res.status(202).json({
    data: {
      request: { id: request.id, status: request.status, requestedAt: request.requestedAt },
      message:
        'Your request is with the studio. Order records are retained for tax and accounting, and the account is locked meanwhile.',
    },
  })
})

export default router
