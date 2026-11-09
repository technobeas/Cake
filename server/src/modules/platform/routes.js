import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { makeShopSlug } from '../../lib/identifiers.js'
import { hashPassword } from '../../lib/password.js'
import { validate } from '../../lib/validation.js'
import { requireAuth, requirePlatformAdmin } from '../../middleware/auth.js'

const router = Router()
router.use(requireAuth, requirePlatformAdmin)

const shopSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens.')
    .min(3)
    .max(60)
    .optional(),
  ownerName: z.string().trim().min(2).max(100),
  ownerEmail: z.string().trim().toLowerCase().email(),
  ownerPassword: z.string().min(8).max(200),
  planCode: z.string().trim().default('growth'),
  status: z.enum(['TRIAL', 'ACTIVE']).default('TRIAL'),
  trialDays: z.coerce.number().int().min(1).max(90).default(14),
})

router.get('/plans', async (req, res) => {
  const plans = await prisma.plan.findMany({
    where: { isActive: true },
    orderBy: { priceMonthlyPaise: 'asc' },
  })
  res.json({ data: { plans } })
})

router.get('/shops', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1)
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20))
  const search = String(req.query.q ?? '').trim()
  const status = String(req.query.status ?? '').trim()

  const where = {
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { slug: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [shops, total] = await Promise.all([
    prisma.shop.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        members: {
          where: { role: 'OWNER' },
          include: { user: { select: { id: true, name: true, email: true } } },
        },
        subscriptions: {
          where: { status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] } },
          include: { plan: { select: { code: true, name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    }),
    prisma.shop.count({ where }),
  ])

  res.json({
    data: {
      shops: shops.map((shop) => ({
        id: shop.id,
        slug: shop.slug,
        name: shop.name,
        status: shop.status,
        createdAt: shop.createdAt,
        owner: shop.members[0]?.user ?? null,
        subscription: shop.subscriptions[0] ?? null,
      })),
    },
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  })
})

router.post('/shops', validate(shopSchema), async (req, res) => {
  const { name, ownerName, ownerEmail, ownerPassword, planCode, status, trialDays } = req.body
  const slug = req.body.slug || makeShopSlug(name)

  if (!slug) {
    throw ApiError.badRequest('INVALID_SLUG', 'Choose a valid storefront slug.')
  }

  const plan = await prisma.plan.findUnique({ where: { code: planCode } })
  if (!plan?.isActive) {
    throw ApiError.badRequest('PLAN_NOT_FOUND', 'That subscription plan is not available.')
  }

  const existingUser = await prisma.user.findUnique({ where: { email: ownerEmail } })
  if (existingUser) {
    throw ApiError.conflict('EMAIL_IN_USE', 'A user with that email already exists.')
  }

  const trialEndsAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000)
  const passwordHash = await hashPassword(ownerPassword)

  const created = await prisma.$transaction(async (tx) => {
    const shop = await tx.shop.create({
      data: {
        slug,
        name,
        status,
      },
    })

    const user = await tx.user.create({
      data: {
        name: ownerName,
        email: ownerEmail,
        passwordHash,
      },
    })

    await tx.shopUser.create({
      data: {
        shopId: shop.id,
        userId: user.id,
        role: 'OWNER',
      },
    })

    await tx.subscription.create({
      data: {
        shopId: shop.id,
        planId: plan.id,
        status: status === 'TRIAL' ? 'TRIALING' : 'ACTIVE',
        currentPeriodEnd: trialEndsAt,
        trialEndsAt: status === 'TRIAL' ? trialEndsAt : null,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: req.user.id,
        shopId: shop.id,
        action: 'shop.created',
        entity: 'shop',
        entityId: shop.id,
        metadata: { slug: shop.slug, planCode, status },
      },
    })

    return { shop, owner: user }
  })

  res.status(201).json({
    data: {
      shop: {
        id: created.shop.id,
        slug: created.shop.slug,
        name: created.shop.name,
        status: created.shop.status,
      },
      owner: {
        id: created.owner.id,
        name: created.owner.name,
        email: created.owner.email,
      },
    },
  })
})

export default router
