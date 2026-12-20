import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { serializeProduct } from '../../lib/serializers.js'
import { validate } from '../../lib/validation.js'
import { publicShop } from '../../middleware/tenant.js'
import {
  findDeliveryZone,
  getDeliveryDays,
  isValidPincode,
  normalizePincode,
  serializeDeliveryZone,
} from '../delivery/service.js'
import { getPickupDays, serializePublicShop } from './service.js'
import { loadHolidays, shopAcceptsFulfilment } from '../../lib/shopSchedule.js'
import { isoToDate, todayISO } from '../../lib/dates.js'
import { loadCartPreparationHours } from '../../lib/preparation.js'
import { isProductInSeason } from '../../lib/productAvailability.js'
import { emailSchema, phoneSchema } from '../../lib/validation.js'

const router = Router()
router.use(publicShop())

const productQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  category: z.string().trim().max(80).optional(),
  q: z.string().trim().max(100).optional(),
  featured: z.enum(['true', 'false']).optional(),
  bestseller: z.enum(['true', 'false']).optional(),
})

const contactMessageLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many messages. Please wait a minute and try again.',
    },
  },
})

const contactMessageSchema = z.object({
  name: z.string().trim().min(2, 'Please tell us your name.').max(80),
  phone: phoneSchema,
  email: z.union([emailSchema, z.literal('')]).optional(),
  message: z.string().trim().min(10, 'A little more detail helps us help you.').max(2000),
})

const pickupQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(100).default(10),
  productIds: z.string().trim().max(2000).optional(),
})

const deliveryQuerySchema = z.object({
  pincode: z.string().trim().max(12).default(''),
  days: z.coerce.number().int().min(1).max(21).default(10),
  productIds: z.string().trim().max(2000).optional(),
})

async function requestPreparationHours(shopId, rawIds) {
  const ids = String(rawIds ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  return loadCartPreparationHours(prisma, shopId, ids)
}

const productInclude = {
  category: true,
  images: { orderBy: { position: 'asc' } },
  options: {
    orderBy: { position: 'asc' },
    include: { values: { orderBy: { position: 'asc' } } },
  },
  pairings: {
    orderBy: { position: 'asc' },
    include: { pairedProduct: { select: { slug: true } } },
  },
}

router.get('/shop', async (req, res) => {
  const [activeZones, holidays] = await Promise.all([
    prisma.deliveryZone.count({
      where: { shopId: req.shop.id, isActive: true },
    }),
    loadHolidays(req.shop.id, { from: todayISO(req.shop.timezone) }),
  ])
  const deliveryEnabled = activeZones > 0 && shopAcceptsFulfilment(req.shop, 'DELIVERY')
  res.json({
    data: { shop: serializePublicShop(req.shop, { deliveryEnabled, holidays }) },
  })
})

router.post(
  '/contact',
  contactMessageLimiter,
  validate(contactMessageSchema),
  async (req, res) => {
    const { name, phone, email, message } = req.body
    const saved = await prisma.contactMessage.create({
      data: {
        shopId: req.shop.id,
        name,
        phone,
        email: email || null,
        message,
      },
    })
    res.status(201).json({ data: { received: true, id: saved.id } })
  },
)

router.get('/categories', async (req, res) => {
  const categories = await prisma.category.findMany({
    where: { shopId: req.shop.id, isActive: true },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, slug: true, description: true },
  })
  res.json({ data: { categories } })
})

router.get('/products', validate(productQuerySchema, 'query'), async (req, res) => {
  const { page, limit, category, q, featured, bestseller } = req.validatedQuery
  const today = todayISO(req.shop.timezone)
  const todayDate = isoToDate(today)
  const where = {
    shopId: req.shop.id,
    status: 'ACTIVE',
    AND: [
      { OR: [{ availableFrom: null }, { availableFrom: { lte: todayDate } }] },
      { OR: [{ availableUntil: null }, { availableUntil: { gte: todayDate } }] },
    ],
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...(category ? { category: { slug: category } } : {}),
    ...(featured === 'true' ? { isFeatured: true } : {}),
    ...(bestseller === 'true' ? { isBestseller: true } : {}),
  }

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: productInclude,
      orderBy: [{ isBestseller: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.product.count({ where }),
  ])

  res.json({
    data: { products: products.map((product) => serializeProduct(product, { today })) },
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  })
})

router.get('/products/:slug', async (req, res) => {
  const product = await prisma.product.findFirst({
    where: { shopId: req.shop.id, slug: req.params.slug, status: 'ACTIVE' },
    include: productInclude,
  })
  const today = todayISO(req.shop.timezone)
  if (!product || !isProductInSeason(product, today)) {
    throw ApiError.notFound('PRODUCT_NOT_FOUND', 'That cake is not available.')
  }
  res.json({ data: { product: serializeProduct(product, { today }) } })
})

router.get('/pickup-days', validate(pickupQuerySchema, 'query'), async (req, res) => {
  const preparationHours = await requestPreparationHours(
    req.shop.id,
    req.validatedQuery.productIds,
  )
  const days = shopAcceptsFulfilment(req.shop, 'PICKUP')
    ? await getPickupDays(req.shop, req.validatedQuery.days, preparationHours)
    : []
  res.json({ data: { days } })
})

router.get('/delivery-options', validate(deliveryQuerySchema, 'query'), async (req, res) => {
  if (!shopAcceptsFulfilment(req.shop, 'DELIVERY')) {
    res.json({
      data: {
        delivery: {
          serviceable: false,
          available: false,
          code: 'DELIVERY_DISABLED',
          message: 'This bakery is not offering delivery right now.',
          days: [],
        },
      },
    })
    return
  }

  const pincode = normalizePincode(req.validatedQuery.pincode)
  if (!isValidPincode(pincode)) {
    res.json({
      data: {
        delivery: {
          serviceable: false,
          available: false,
          code: 'DELIVERY_PINCODE_INVALID',
          message: 'Enter a valid 6-digit PIN code.',
          days: [],
        },
      },
    })
    return
  }

  const zone = await findDeliveryZone(req.shop.id, pincode)
  if (!zone) {
    res.json({
      data: {
        delivery: {
          serviceable: false,
          available: false,
          code: 'DELIVERY_UNAVAILABLE',
          message: `We do not deliver to ${pincode} yet. Pickup from the studio is always available.`,
          days: [],
        },
      },
    })
    return
  }

  const preparationHours = await requestPreparationHours(
    req.shop.id,
    req.validatedQuery.productIds,
  )
  const days = await getDeliveryDays(
    req.shop,
    zone,
    req.validatedQuery.days,
    undefined,
    preparationHours,
  )
  res.json({
    data: {
      delivery: {
        serviceable: true,
        available: true,
        code: 'DELIVERY_AVAILABLE',
        message: `We deliver to ${zone.area}.`,
        noticeHours: Math.max(
          req.shop.preparationLeadDays * 24,
          zone.preparationLeadDays * 24,
          preparationHours,
        ),
        zone: serializeDeliveryZone(zone),
        days,
      },
    },
  })
})

export default router
