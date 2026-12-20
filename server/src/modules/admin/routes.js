import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { getShopEntitlements } from '../../lib/entitlements.js'
import { entitlementCatalog } from '../../lib/entitlementCatalog.js'
import {
  dateOnlySchema,
  emailSchema,
  googleMapsUrlSchema,
  idSchema,
  phoneSchema,
  validate,
} from '../../lib/validation.js'
import { dateToISO, isoToDate } from '../../lib/dates.js'
import { normalizeCustomCakeConfig } from '../../lib/customCakeConfig.js'
import { serializeDeliveryZone } from '../delivery/service.js'
import { serializeOrder } from '../../lib/serializers.js'
import { requireAuth } from '../../middleware/auth.js'
import { shopMember } from '../../middleware/tenant.js'
import { emitKitchenUpdate } from '../../lib/realtime.js'
import {
  formatMinute,
  loadHolidays,
  normalizeWorkingDays,
  serializeHoliday,
  workingDaysLabel,
} from '../../lib/shopSchedule.js'
import { removeShopImage, saveShopImage } from '../../lib/uploads.js'
import { uploadLimiter } from '../../middleware/rateLimit.js'
import { consumeOrderIngredients, inventorySettings } from '../inventory/service.js'
import {
  confirmPickupForOrder,
  releasePickupForOrder,
  releasePickupHoldForOrder,
} from '../pickup/service.js'
import {
  confirmDeliveryForOrder,
  releaseDeliveryForOrder,
  releaseDeliveryHoldForOrder,
} from '../delivery/service.js'
import { awardOrderCompletion, reverseOrderRedemption } from '../customers/loyalty.js'
import { accrueOrderCommission, reverseOrderCommission } from '../../lib/commissionLedger.js'
import { serializePublicShop } from '../storefront/service.js'
import { placeOrder } from '../checkout/service.js'
import { getAdminStorefrontContent, normalizeStorefrontContent } from '../storefront/content.js'
import couponAdminRoutes from '../coupons/adminRoutes.js'
import birthdayAdminRoutes from '../birthdays/routes.js'
import customRequestAdminRoutes from './customRequests.js'
import messageAdminRoutes from './messages.js'
import customerAdminRoutes from './customers.js'
import loyaltyAdminRoutes from './loyalty.js'
import kitchenRoutes from '../kitchen/routes.js'
import inventoryRoutes from '../inventory/routes.js'
import recipeRoutes from '../recipes/routes.js'
import expenseRoutes from '../expenses/routes.js'
import staffRoutes from './staff.js'
import {
  notifyInventoryLevels,
  notifyOrderPlaced,
  notifyOrderStatusChanged,
  notifyPaymentApproved,
  notifyPaymentRejected,
} from '../notifications/events.js'

const router = Router()
router.use(requireAuth)
router.use('/staff', staffRoutes)
router.use('/custom-requests', customRequestAdminRoutes)
router.use('/messages', messageAdminRoutes)
router.use('/customers', customerAdminRoutes)
router.use('/loyalty', loyaltyAdminRoutes)
router.use('/coupons', couponAdminRoutes)
router.use('/birthdays', birthdayAdminRoutes)
router.use('/kitchen', kitchenRoutes)
router.use('/inventory', inventoryRoutes)
router.use('/recipes', recipeRoutes)
router.use('/expenses', expenseRoutes)

const orderInclude = {
  items: true,
  payments: { orderBy: { createdAt: 'asc' } },
  statusHistory: { orderBy: { createdAt: 'asc' } },
  pickupWindow: true,
}

const RECENT_COMPLETED_WINDOW_MS = 2 * 24 * 60 * 60 * 1000

/**
 * Completed orders stay in the working desk for two days, then move to history.
 * They are still retained and available through the explicit history filter.
 */
function recentActivityFilter(history) {
  if (history) return {}
  return {
    NOT: {
      status: 'COMPLETED',
      completedAt: { lt: new Date(Date.now() - RECENT_COMPLETED_WINDOW_MS) },
    },
  }
}

const timezoneSchema = z
  .string()
  .trim()
  .max(60)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date())
      return true
    } catch {
      return false
    }
  }, 'Choose a valid IANA time zone, for example Asia/Kolkata.')

const socialLinkSchema = z.union([z.string().trim().url().max(200), z.literal('')])

const shopUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(600).optional(),
  phone: z.string().trim().max(20).optional(),
  whatsapp: z.string().trim().max(20).optional(),
  email: z.union([z.string().trim().toLowerCase().email(), z.literal('')]).optional(),
  logoUrl: z.string().trim().max(500).optional(),
  bannerUrl: z.string().trim().max(500).optional(),
  address: z.string().trim().max(300).optional(),
  mapsUrl: z.union([z.string().trim().url().max(500), z.literal('')]).optional(),
  pickupLocation: z.string().trim().max(120).optional(),
  pickupInstructions: z.string().trim().max(600).optional(),
  socialLinks: z
    .object({
      instagram: socialLinkSchema.optional(),
      facebook: socialLinkSchema.optional(),
      pinterest: socialLinkSchema.optional(),
      youtube: socialLinkSchema.optional(),
      website: socialLinkSchema.optional(),
    })
    .strict()
    .optional(),
  checkoutMode: z.enum(['PICKUP_ONLY', 'DELIVERY_ONLY', 'BOTH']).optional(),
  minimumOrderPaise: z.coerce.number().int().min(0).max(10_000_000).optional(),
  workingDays: z.array(z.coerce.number().int().min(0).max(6)).min(1).max(7).optional(),
  openingMinute: z.coerce.number().int().min(0).max(1_439).optional(),
  closingMinute: z.coerce.number().int().min(1).max(1_440).optional(),
  cancellationHours: z.coerce.number().int().min(0).max(720).optional(),
  cancellationPolicy: z.string().trim().max(600).optional(),
  customCakeRequestsEnabled: z.boolean().optional(),
  customCake: z
    .object({
      occasions: z
        .array(
          z.object({
            value: z.string().trim().min(1).max(60),
            hint: z.string().trim().max(140).optional().default(''),
          }),
        )
        .min(1)
        .max(12),
      servings: z
        .array(
          z.object({
            value: z.coerce.number().int().min(1).max(500),
            label: z.string().trim().max(20).optional().default(''),
            hint: z.string().trim().max(60).optional().default(''),
          }),
        )
        .min(1)
        .max(12),
      shapes: z
        .array(
          z.object({
            value: z.string().trim().min(1).max(60),
            meta: z.string().trim().max(140).optional().default(''),
          }),
        )
        .min(1)
        .max(12),
      flavours: z
        .array(
          z.object({
            value: z.string().trim().min(1).max(80),
            meta: z.string().trim().max(200).optional().default(''),
          }),
        )
        .min(1)
        .max(20),
      sizes: z
        .array(
          z.object({
            value: z.string().trim().min(1).max(60),
            meta: z.string().trim().max(140).optional().default(''),
            note: z.string().trim().max(140).optional().default(''),
          }),
        )
        .min(1)
        .max(12)
        .optional(),
      themes: z
        .array(
          z.object({
            value: z.string().trim().min(1).max(80),
            meta: z.string().trim().max(200).optional().default(''),
            image: z.string().trim().max(500).optional().default(''),
          }),
        )
        .min(1)
        .max(12)
        .optional(),
      colours: z
        .array(
          z.object({
            name: z.string().trim().min(1).max(40),
            hex: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour such as #E7C6C2.'),
          }),
        )
        .min(1)
        .max(12)
        .optional(),
      leadDays: z.coerce.number().int().min(0).max(60),
      budgetMinPaise: z.coerce.number().int().min(50_000).max(10_000_000),
      budgetMaxPaise: z.coerce.number().int().min(50_000).max(10_000_000),
    })
    .refine(
      (value) => value.budgetMinPaise <= value.budgetMaxPaise,
      'The starting budget cannot exceed the top of the range.',
    )
    .optional(),
  timezone: timezoneSchema.optional(),
  currency: z.enum(['INR']).optional(),
  upiId: z
    .string()
    .trim()
    .max(80)
    .refine(
      (value) => value === '' || /^[\w.-]{2,50}@[a-zA-Z]{2,30}$/.test(value),
      'Enter a valid UPI ID, for example bakery@upi.',
    )
    .optional(),
  upiName: z.string().trim().max(80).optional(),
  advancePercent: z.coerce.number().int().min(1).max(100).optional(),
  minAdvancePaise: z.coerce.number().int().min(0).max(1_000_000).optional(),
  allowFullPayment: z.boolean().optional(),
  paymentProofRequired: z.boolean().optional(),
  preparationLeadDays: z.coerce.number().int().min(0).max(30).optional(),
  maxAdvanceDays: z.coerce.number().int().min(1).max(90).optional(),
  autoDeductIngredients: z.boolean().optional(),
})

const optionalImageSchema = z.union([
  z.string().trim().url().max(500),
  z.string().trim().regex(/^\/uploads\/[A-Za-z0-9/_-]+$/).max(500),
  z.literal(''),
])

const storefrontPathSchema = z
  .string()
  .trim()
  .max(160)
  .regex(/^\/[A-Za-z0-9][A-Za-z0-9/?=&._-]*$/, 'Use a path inside the storefront, for example /shop.')

const storefrontContentSchema = z.object({
  announcement: z.object({
    enabled: z.boolean(),
    link: z.union([storefrontPathSchema, z.literal('')]).optional().default('/shop'),
    messages: z.array(z.string().trim().min(1).max(140)).min(1).max(6),
  }),
  home: z.object({
    eyebrow: z.string().trim().min(1).max(160),
    heading: z.string().trim().min(1).max(80),
    headingAccent: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(600),
    primaryLabel: z.string().trim().min(1).max(60),
    secondaryLabel: z.string().trim().min(1).max(60),
    heroImage: optionalImageSchema,
  }),
  story: z.object({
    eyebrow: z.string().trim().min(1).max(80),
    heading: z.string().trim().min(1).max(140),
    intro: z.string().trim().min(1).max(900),
    paragraphs: z.array(z.string().trim().min(1).max(1_500)).max(10),
    quote: z.object({
      text: z.string().trim().min(1).max(500),
      attribution: z.string().trim().min(1).max(120),
    }),
    values: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(80),
          body: z.string().trim().min(1).max(400),
        }),
      )
      .max(8),
    milestones: z
      .array(
        z.object({
          year: z.string().trim().min(1).max(12),
          title: z.string().trim().min(1).max(100),
          body: z.string().trim().min(1).max(400),
        }),
      )
      .max(12),
    images: z.object({
      hero: optionalImageSchema,
      detail: optionalImageSchema,
      craft: optionalImageSchema,
    }),
    signature: z.string().trim().min(1).max(120),
    signatureNote: z.string().trim().min(1).max(160),
  }),
  gallery: z.object({
    heading: z.string().trim().min(1).max(140),
    description: z.string().trim().min(1).max(500),
    items: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(80),
          src: optionalImageSchema.refine((value) => Boolean(value), 'Add an image to every gallery item.'),
          alt: z.string().trim().min(1).max(200),
          category: z.string().trim().min(1).max(40),
          caption: z.string().trim().min(1).max(120),
        }),
      )
      .max(30),
  }),
  contact: z.object({
    heroEyebrow: z.string().trim().min(1).max(80),
    heroTitle: z.string().trim().min(1).max(140),
    heroDescription: z.string().trim().min(1).max(400),
    eyebrow: z.string().trim().min(1).max(80),
    heading: z.string().trim().min(1).max(140),
    description: z.string().trim().min(1).max(400),
    notice: z.string().trim().min(1).max(600),
    faqs: z
      .array(
        z.object({
          question: z.string().trim().min(1).max(160),
          answer: z.string().trim().min(1).max(1_200),
        }),
      )
      .max(10),
  }),
  testimonials: z.object({
    eyebrow: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1).max(140),
    description: z.string().trim().min(1).max(400),
    rating: z.coerce.number().min(0).max(5),
    reviewsLabel: z.string().trim().min(1).max(60),
    items: z
      .array(
        z.object({
          quote: z.string().trim().min(1).max(600),
          name: z.string().trim().min(1).max(80),
          context: z.string().trim().max(120).optional().default(''),
          occasion: z.string().trim().max(120).optional().default(''),
          rating: z.coerce.number().int().min(1).max(5),
        }),
      )
      .max(12),
  }),
  homeSections: z.object({
    proof: z.object({
      rating: z.coerce.number().min(0).max(5),
      reviewsLabel: z.string().trim().min(1).max(80),
      cakesLine1: z.string().trim().min(1).max(80),
      cakesLine2: z.string().trim().min(1).max(80),
    }),
    values: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(80),
          body: z.string().trim().min(1).max(120),
        }),
      )
      .min(1)
      .max(6),
    collections: z.object({
      eyebrow: z.string().trim().min(1).max(80),
      title: z.string().trim().min(1).max(140),
      description: z.string().trim().min(1).max(400),
      linkLabel: z.string().trim().min(1).max(60),
    }),
    bestsellers: z.object({
      eyebrow: z.string().trim().min(1).max(80),
      title: z.string().trim().min(1).max(140),
      description: z.string().trim().min(1).max(400),
      linkLabel: z.string().trim().min(1).max(60),
    }),
    customCake: z.object({
      badge: z.string().trim().min(1).max(60),
      eyebrow: z.string().trim().min(1).max(80),
      titleLine1: z.string().trim().min(1).max(100),
      titleLine2: z.string().trim().min(1).max(100),
      description: z.string().trim().min(1).max(700),
      buttonLabel: z.string().trim().min(1).max(60),
      noteLine1: z.string().trim().min(1).max(100),
      noteLine2: z.string().trim().min(1).max(100),
      image: optionalImageSchema,
    }),
    customSteps: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(100),
          body: z.string().trim().min(1).max(300),
        }),
      )
      .min(1)
      .max(6),
    contactStrip: z.object({
      eyebrow: z.string().trim().min(1).max(80),
      title: z.string().trim().min(1).max(140),
      description: z.string().trim().min(1).max(400),
      contactLabel: z.string().trim().min(1).max(60),
      directionsLabel: z.string().trim().min(1).max(60),
    }),
  }),
})

const holidaySchema = z.object({
  date: dateOnlySchema,
  label: z.string().trim().max(80).optional(),
})

const shopImageSchema = z.object({
  kind: z.enum(['logo', 'banner', 'gallery']),
  dataUrl: z.string().trim().min(100).max(700_000),
})

const deliveryZoneFields = {
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code.'),
  area: z.string().trim().min(2).max(80),
  feePaise: z.coerce.number().int().min(0).max(1_000_000),
  minOrderPaise: z.coerce.number().int().min(0).max(10_000_000),
  freeAbovePaise: z.union([z.coerce.number().int().min(0).max(10_000_000), z.null()]).optional(),
  etaMinutes: z.coerce.number().int().min(15).max(1_440),
  preparationLeadDays: z.coerce.number().int().min(0).max(90),
  isActive: z.boolean(),
}

const deliveryZoneCreateSchema = z
  .object(deliveryZoneFields)
  .extend({ isActive: z.boolean().default(true) })
const deliveryZoneUpdateSchema = z.object(deliveryZoneFields).partial()

const orderListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum([
      'PAYMENT_REVIEW',
      'CONFIRMED',
      'PREPARING',
      'READY',
      'COMPLETED',
      'AWAITING_BALANCE',
      'ON_HOLD',
      'CANCELLED',
      'REFUNDED',
    ])
    .optional(),
  paymentStatus: z
    .enum(['PENDING', 'AWAITING_VERIFICATION', 'PARTIALLY_PAID', 'PAID', 'REFUNDED'])
    .optional(),
  q: z.string().trim().max(100).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  history: z.enum(['true', 'false']).optional(),
})

const orderCalendarSchema = z.object({
  from: dateOnlySchema,
  to: dateOnlySchema,
})

const statusSchema = z.object({
  status: z.enum([
    'CONFIRMED',
    'PREPARING',
    'READY',
    'COMPLETED',
    'AWAITING_BALANCE',
    'ON_HOLD',
    'CANCELLED',
  ]),
  note: z.string().trim().max(300).optional(),
})

const paymentListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum(['PENDING', 'AWAITING_VERIFICATION', 'APPROVED', 'REJECTED', 'REFUNDED'])
    .default('AWAITING_VERIFICATION'),
  history: z.enum(['true', 'false']).optional(),
})

const reviewSchema = z.object({
  note: z.string().trim().max(300).optional(),
})

const rejectSchema = z.object({
  note: z.string().trim().min(3).max(300),
})

function serializePayment(payment) {
  return {
    id: payment.id,
    reference: payment.reference,
    kind: payment.kind,
    amountPaise: payment.amountPaise,
    status: payment.status,
    utr: payment.utr,
    proofUrl: payment.proofUrl,
    submittedAt: payment.submittedAt,
    reviewedAt: payment.reviewedAt,
    note: payment.note,
    order: payment.order
      ? {
          id: payment.order.id,
          code: payment.order.code,
          status: payment.order.status,
          paymentStatus: payment.order.paymentStatus,
          totalPaise: payment.order.totalPaise,
          paidPaise: payment.order.paidPaise,
          balancePaise: payment.order.balancePaise,
          customerName: payment.order.customerName,
          customerPhone: payment.order.customerPhone,
          fulfilment: payment.order.fulfilment,
          pickupDate: payment.order.pickupDate,
          deliveryDate: payment.order.deliveryDate,
          deliveryWindow: payment.order.deliveryWindow,
        }
      : null,
  }
}

function serializeAdminShop(shop, holidays = []) {
  return {
    ...serializePublicShop(shop, {
      deliveryEnabled: shop.checkoutMode !== 'PICKUP_ONLY',
      holidays,
    }),
    status: shop.status,
    createdAt: shop.createdAt,
    settings: shop.settings,
    customCake: normalizeCustomCakeConfig(shop.settings),
    content: getAdminStorefrontContent(shop),
    subdomain: shop.subdomain,
    customDomain: shop.customDomain,
    commissionBps: shop.commissionBps,
    advancePercent: shop.advancePercent,
    minAdvancePaise: shop.minAdvancePaise,
    allowFullPayment: shop.allowFullPayment,
    paymentProofRequired: shop.paymentProofRequired,
    preparationLeadDays: shop.preparationLeadDays,
    maxAdvanceDays: shop.maxAdvanceDays,
    hoursLabel: `${workingDaysLabel(shop.workingDays)}, ${formatMinute(
      shop.openingMinute,
    )} – ${formatMinute(shop.closingMinute)}`,
    scheduling: {
      preparationLeadDays: shop.preparationLeadDays,
      maxAdvanceDays: shop.maxAdvanceDays,
      minimumOrderPaise: shop.minimumOrderPaise,
      workingDays: normalizeWorkingDays(shop.workingDays),
      openingMinute: shop.openingMinute,
      closingMinute: shop.closingMinute,
      cancellationHours: shop.cancellationHours,
      cancellationPolicy: shop.cancellationPolicy,
      customCakeRequestsEnabled: shop.customCakeRequestsEnabled,
    },
  }
}

router.get('/shop', shopMember(), async (req, res) => {
  const [entitlements, holidays] = await Promise.all([
    getShopEntitlements(req.shop.id, { includeUsage: true }),
    loadHolidays(req.shop.id),
  ])
  res.json({
    data: {
      shop: serializeAdminShop(req.shop, holidays),
      holidays: holidays.map(serializeHoliday),
      membership: { role: req.membership.role, permissions: req.membership.permissions },
      entitlements,
      catalog: entitlementCatalog(),
    },
  })
})

router.post('/shop/images', uploadLimiter, shopMember('settings.manage'), validate(shopImageSchema), async (req, res) => {
  const { kind, dataUrl } = req.body
  const field = kind === 'logo' ? 'logoUrl' : kind === 'banner' ? 'bannerUrl' : null
  const previous = field ? req.shop[field] : null
  const url = await saveShopImage(dataUrl, kind)

  if (!field) {
    await prisma.auditLog.create({
      data: {
        actorUserId: req.user.id,
        shopId: req.shop.id,
        action: 'shop.gallery_image_uploaded',
        entity: 'shop',
        entityId: req.shop.id,
        metadata: { kind },
        ip: req.ip,
      },
    })
    return res.status(201).json({ data: { url } })
  }

  const shop = await prisma.shop.update({
    where: { id: req.shop.id },
    data: { [field]: url },
  })
  await removeShopImage(previous)

  await prisma.auditLog.create({
    data: {
      actorUserId: req.user.id,
      shopId: req.shop.id,
      action: 'shop.image_updated',
      entity: 'shop',
      entityId: req.shop.id,
      metadata: { kind },
      ip: req.ip,
    },
  })

  res.json({ data: { url, shop: serializeAdminShop(shop) } })
})

router.patch(
  '/shop/storefront',
  shopMember('settings.manage'),
  validate(storefrontContentSchema),
  async (req, res) => {
    const previous = getAdminStorefrontContent(req.shop)
    const content = normalizeStorefrontContent(req.shop, req.body)
    const shop = await prisma.shop.update({
      where: { id: req.shop.id },
      data: {
        settings: {
          ...req.shop.settings,
          storefront: content,
        },
      },
    })

    const nextImages = new Set([
      content.home.heroImage,
      content.homeSections.customCake.image,
      content.story.images.hero,
      content.story.images.detail,
      content.story.images.craft,
      ...content.gallery.items.map((item) => item.src),
    ])
    const removedImages = [
      previous.home.heroImage,
      previous.story.images.hero,
      previous.story.images.detail,
      previous.story.images.craft,
      ...previous.gallery.items.map((item) => item.src),
    ].filter((url) => url && !nextImages.has(url))
    await Promise.all([...new Set(removedImages)].map((url) => removeShopImage(url)))

    await prisma.auditLog.create({
      data: {
        actorUserId: req.user.id,
        shopId: req.shop.id,
        action: 'shop.storefront_updated',
        entity: 'shop',
        entityId: req.shop.id,
        metadata: {
          galleryItems: content.gallery.items.length,
          announcementMessages: content.announcement.messages.length,
        },
        ip: req.ip,
      },
    })

    res.json({ data: { shop: serializeAdminShop(shop), content } })
  },
)

router.get('/shop/holidays', shopMember('settings.manage'), async (req, res) => {
  const holidays = await loadHolidays(req.shop.id)
  res.json({ data: { holidays: holidays.map(serializeHoliday) } })
})

router.post(
  '/shop/holidays',
  shopMember('settings.manage'),
  validate(holidaySchema),
  async (req, res) => {
    const existing = await prisma.shopHoliday.findUnique({
      where: { shopId_date: { shopId: req.shop.id, date: isoToDate(req.body.date) } },
    })
    if (existing) {
      throw ApiError.conflict('HOLIDAY_EXISTS', 'That date is already marked as a holiday.')
    }

    const holiday = await prisma.shopHoliday.create({
      data: {
        shopId: req.shop.id,
        date: isoToDate(req.body.date),
        label: req.body.label || null,
      },
    })

    await prisma.auditLog.create({
      data: {
        actorUserId: req.user.id,
        shopId: req.shop.id,
        action: 'shop.holiday_added',
        entity: 'shop_holiday',
        entityId: holiday.id,
        metadata: { date: req.body.date, label: holiday.label },
        ip: req.ip,
      },
    })

    res.status(201).json({ data: { holiday: serializeHoliday(holiday) } })
  },
)

router.delete('/shop/holidays/:id', shopMember('settings.manage'), async (req, res) => {
  const holiday = await prisma.shopHoliday.findFirst({
    where: { id: req.params.id, shopId: req.shop.id },
  })
  if (!holiday) throw ApiError.notFound('That holiday is no longer on the calendar.')

  await prisma.shopHoliday.delete({ where: { id: holiday.id } })
  await prisma.auditLog.create({
    data: {
      actorUserId: req.user.id,
      shopId: req.shop.id,
      action: 'shop.holiday_removed',
      entity: 'shop_holiday',
      entityId: holiday.id,
      metadata: { date: dateToISO(holiday.date), label: holiday.label },
      ip: req.ip,
    },
  })

  res.status(204).end()
})

router.patch('/shop', shopMember('settings.manage'), validate(shopUpdateSchema), async (req, res) => {
  const body = req.body
  const leadDays = body.preparationLeadDays ?? req.shop.preparationLeadDays
  const maxAdvanceDays = body.maxAdvanceDays ?? req.shop.maxAdvanceDays
  if (leadDays > maxAdvanceDays) {
    throw ApiError.badRequest(
      'INVALID_WINDOW',
      'Preparation lead days cannot exceed the maximum advance booking window.',
    )
  }

  const openingMinute = body.openingMinute ?? req.shop.openingMinute
  const closingMinute = body.closingMinute ?? req.shop.closingMinute
  if (openingMinute >= closingMinute) {
    throw ApiError.badRequest('INVALID_HOURS', 'Closing time must be later than opening time.')
  }

  const workingDays = body.workingDays
    ? normalizeWorkingDays(body.workingDays)
    : undefined
  if (body.workingDays && workingDays.length === 0) {
    throw ApiError.badRequest('INVALID_WORKING_DAYS', 'Choose at least one working day.')
  }

  const currentSettings = req.shop.settings ?? {}
  let settingsPayload = null
  if (body.autoDeductIngredients !== undefined) {
    settingsPayload = {
      ...(settingsPayload ?? currentSettings),
      inventory: {
        ...currentSettings.inventory,
        autoDeductOnPreparation: body.autoDeductIngredients,
      },
    }
  }
  if (body.customCake !== undefined) {
    settingsPayload = {
      ...(settingsPayload ?? currentSettings),
      customCake: body.customCake,
    }
  }
  const settings = settingsPayload ?? undefined

  const shop = await prisma.shop.update({
    where: { id: req.shop.id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description || null } : {}),
      ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
      ...(body.whatsapp !== undefined ? { whatsapp: body.whatsapp || null } : {}),
      ...(body.email !== undefined ? { email: body.email || null } : {}),
      ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl || null } : {}),
      ...(body.bannerUrl !== undefined ? { bannerUrl: body.bannerUrl || null } : {}),
      ...(body.address !== undefined ? { address: body.address || null } : {}),
      ...(body.mapsUrl !== undefined ? { mapsUrl: body.mapsUrl || null } : {}),
      ...(body.pickupLocation !== undefined
        ? { pickupLocation: body.pickupLocation || null }
        : {}),
      ...(body.pickupInstructions !== undefined
        ? { pickupInstructions: body.pickupInstructions || null }
        : {}),
      ...(body.socialLinks !== undefined ? { socialLinks: body.socialLinks } : {}),
      ...(body.checkoutMode !== undefined ? { checkoutMode: body.checkoutMode } : {}),
      ...(body.minimumOrderPaise !== undefined
        ? { minimumOrderPaise: body.minimumOrderPaise }
        : {}),
      ...(workingDays !== undefined ? { workingDays } : {}),
      ...(body.openingMinute !== undefined ? { openingMinute: body.openingMinute } : {}),
      ...(body.closingMinute !== undefined ? { closingMinute: body.closingMinute } : {}),
      ...(body.cancellationHours !== undefined
        ? { cancellationHours: body.cancellationHours }
        : {}),
      ...(body.cancellationPolicy !== undefined
        ? { cancellationPolicy: body.cancellationPolicy || null }
        : {}),
      ...(body.customCakeRequestsEnabled !== undefined
        ? { customCakeRequestsEnabled: body.customCakeRequestsEnabled }
        : {}),
      ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
      ...(body.currency !== undefined ? { currency: body.currency } : {}),
      ...(body.upiId !== undefined ? { upiId: body.upiId || null } : {}),
      ...(body.upiName !== undefined ? { upiName: body.upiName || null } : {}),
      ...(body.advancePercent !== undefined ? { advancePercent: body.advancePercent } : {}),
      ...(body.minAdvancePaise !== undefined ? { minAdvancePaise: body.minAdvancePaise } : {}),
      ...(body.allowFullPayment !== undefined ? { allowFullPayment: body.allowFullPayment } : {}),
      ...(body.paymentProofRequired !== undefined
        ? { paymentProofRequired: body.paymentProofRequired }
        : {}),
      ...(body.preparationLeadDays !== undefined
        ? { preparationLeadDays: body.preparationLeadDays }
        : {}),
      ...(body.maxAdvanceDays !== undefined ? { maxAdvanceDays: body.maxAdvanceDays } : {}),
      ...(settings ? { settings } : {}),
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: req.user.id,
      shopId: req.shop.id,
      action: 'shop.updated',
      entity: 'shop',
      entityId: req.shop.id,
      metadata: { fields: Object.keys(body) },
      ip: req.ip,
    },
  })

  const holidays = await loadHolidays(req.shop.id)
  res.json({ data: { shop: serializeAdminShop(shop, holidays) } })
})

router.get('/delivery-zones', shopMember('delivery.view'), async (req, res) => {
  const zones = await prisma.deliveryZone.findMany({
    where: { shopId: req.shop.id },
    orderBy: { pincode: 'asc' },
  })
  res.json({ data: { zones: zones.map(serializeDeliveryZone) } })
})

router.post(
  '/delivery-zones',
  shopMember('delivery.manage'),
  validate(deliveryZoneCreateSchema),
  async (req, res) => {
    if (req.body.preparationLeadDays > req.shop.maxAdvanceDays) {
      throw ApiError.badRequest(
        'INVALID_DELIVERY_LEAD',
        'Delivery preparation lead days cannot exceed the maximum advance booking window.',
      )
    }

    try {
      const zone = await prisma.deliveryZone.create({
        data: {
          shopId: req.shop.id,
          pincode: req.body.pincode,
          area: req.body.area,
          feePaise: req.body.feePaise,
          minOrderPaise: req.body.minOrderPaise,
          freeAbovePaise: req.body.freeAbovePaise ?? null,
          etaMinutes: req.body.etaMinutes,
          preparationLeadDays: req.body.preparationLeadDays,
          isActive: req.body.isActive,
        },
      })

      await prisma.auditLog.create({
        data: {
          actorUserId: req.user.id,
          shopId: req.shop.id,
          action: 'delivery_zone.created',
          entity: 'delivery_zone',
          entityId: zone.id,
          metadata: { pincode: zone.pincode, feePaise: zone.feePaise },
          ip: req.ip,
        },
      })

      res.status(201).json({ data: { zone: serializeDeliveryZone(zone) } })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw ApiError.conflict(
          'DELIVERY_ZONE_EXISTS',
          'A delivery zone already exists for that PIN code.',
        )
      }
      throw error
    }
  },
)

router.patch(
  '/delivery-zones/:id',
  shopMember('delivery.manage'),
  validate(deliveryZoneUpdateSchema),
  async (req, res) => {
    const existing = await prisma.deliveryZone.findFirst({
      where: { id: req.params.id, shopId: req.shop.id },
    })
    if (!existing) {
      throw ApiError.notFound('DELIVERY_ZONE_NOT_FOUND', 'That delivery zone does not exist.')
    }

    const preparationLeadDays = req.body.preparationLeadDays ?? existing.preparationLeadDays
    if (preparationLeadDays > req.shop.maxAdvanceDays) {
      throw ApiError.badRequest(
        'INVALID_DELIVERY_LEAD',
        'Delivery preparation lead days cannot exceed the maximum advance booking window.',
      )
    }

    try {
      const zone = await prisma.deliveryZone.update({
        where: { id: existing.id },
        data: {
          ...(req.body.pincode !== undefined ? { pincode: req.body.pincode } : {}),
          ...(req.body.area !== undefined ? { area: req.body.area } : {}),
          ...(req.body.feePaise !== undefined ? { feePaise: req.body.feePaise } : {}),
          ...(req.body.minOrderPaise !== undefined
            ? { minOrderPaise: req.body.minOrderPaise }
            : {}),
          ...(req.body.freeAbovePaise !== undefined
            ? { freeAbovePaise: req.body.freeAbovePaise }
            : {}),
          ...(req.body.etaMinutes !== undefined ? { etaMinutes: req.body.etaMinutes } : {}),
          ...(req.body.preparationLeadDays !== undefined
            ? { preparationLeadDays: req.body.preparationLeadDays }
            : {}),
          ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
        },
      })

      await prisma.auditLog.create({
        data: {
          actorUserId: req.user.id,
          shopId: req.shop.id,
          action: 'delivery_zone.updated',
          entity: 'delivery_zone',
          entityId: zone.id,
          metadata: { fields: Object.keys(req.body), pincode: zone.pincode },
          ip: req.ip,
        },
      })

      res.json({ data: { zone: serializeDeliveryZone(zone) } })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw ApiError.conflict(
          'DELIVERY_ZONE_EXISTS',
          'A delivery zone already exists for that PIN code.',
        )
      }
      throw error
    }
  },
)

const adminOrderItemSchema = z.object({
  productId: idSchema,
  quantity: z.coerce.number().int().min(1).max(20),
  selections: z.record(z.string().min(1), z.array(z.string().min(1)).max(20)).default({}),
  message: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(300).optional(),
})

const adminOrderDeliverySchema = z.object({
  line1: z.string().trim().min(5).max(120),
  line2: z.string().trim().max(120).optional(),
  area: z.string().trim().min(2).max(80),
  landmark: z.string().trim().max(80).optional(),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code.'),
  mapUrl: googleMapsUrlSchema.optional(),
  instructions: z.string().trim().max(200).optional(),
})

const adminOrderSchema = z
  .object({
    customer: z.object({
      name: z.string().trim().min(2).max(80),
      phone: phoneSchema,
      email: z.union([emailSchema, z.literal('')]).optional(),
    }),
    items: z.array(adminOrderItemSchema).min(1).max(20),
    fulfilment: z.enum(['PICKUP', 'DELIVERY']).default('PICKUP'),
    pickup: z
      .object({
        date: dateOnlySchema,
        windowId: idSchema,
        address: z.string().trim().max(300).optional(),
        instructions: z.string().trim().max(300).optional(),
      })
      .optional(),
    delivery: z
      .object({
        date: dateOnlySchema,
        windowId: idSchema,
        address: adminOrderDeliverySchema,
      })
      .optional(),
    paymentChoice: z.enum(['ADVANCE', 'FULL']).default('ADVANCE'),
    couponCode: z.string().trim().max(40).optional(),
    redeemPoints: z.coerce.number().int().min(0).max(100_000).default(0),
    notes: z.string().trim().max(1000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.fulfilment === 'PICKUP' && !value.pickup) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pickup'],
        message: 'Choose a pickup date and window.',
      })
    }
    if (value.fulfilment === 'DELIVERY' && !value.delivery) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['delivery'],
        message: 'Add a delivery address, date and window.',
      })
    }
  })

router.post('/orders', shopMember('orders.create'), validate(adminOrderSchema), async (req, res) => {
  const result = await placeOrder(req.shop, req.body, null)

  await prisma.auditLog.create({
    data: {
      actorUserId: req.user.id,
      shopId: req.shop.id,
      action: 'order.created_by_staff',
      entity: 'order',
      entityId: result.order.id,
      metadata: {
        orderCode: result.order.code,
        customerPhone: req.body.customer.phone,
        fulfilment: req.body.fulfilment,
      },
      ip: req.ip,
    },
  })

  await notifyOrderPlaced(req.shop, result.order.code).catch(() => {
  })

  res.status(201).json({ data: { order: result.order } })
})

router.get('/orders', shopMember('orders.view'), validate(orderListSchema, 'query'), async (req, res) => {
  const { page, limit, status, paymentStatus, q, from, to, history } = req.validatedQuery
  const includeHistory = history === 'true'
  const where = {
    shopId: req.shop.id,
    ...recentActivityFilter(includeHistory),
    ...(status ? { status } : {}),
    ...(paymentStatus ? { paymentStatus } : {}),
    ...(from || to
      ? {
          placedAt: {
            ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
            ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { customerName: { contains: q, mode: 'insensitive' } },
            { customerPhone: { contains: q } },
          ],
        }
      : {}),
  }

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { placedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.order.count({ where }),
  ])

  res.json({
    data: { orders: orders.map(serializeOrder) },
    meta: { page, limit, total, pages: Math.ceil(total / limit), history: includeHistory },
  })
})

router.get(
  '/orders/calendar',
  shopMember('orders.view'),
  validate(orderCalendarSchema, 'query'),
  async (req, res) => {
    const { from, to } = req.validatedQuery
    const rangeStart = isoToDate(from)
    const rangeEnd = isoToDate(to)
    if (!rangeStart || !rangeEnd || rangeStart > rangeEnd) {
      throw ApiError.badRequest('INVALID_RANGE', 'Choose a valid calendar date range.')
    }

    const orders = await prisma.order.findMany({
      where: {
        shopId: req.shop.id,
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
        OR: [
          { pickupDate: { gte: rangeStart, lte: rangeEnd } },
          { deliveryDate: { gte: rangeStart, lte: rangeEnd } },
        ],
      },
      include: orderInclude,
      orderBy: [{ pickupDate: 'asc' }, { deliveryDate: 'asc' }],
    })

    const customRequests = await prisma.customCakeRequest.findMany({
      where: {
        shopId: req.shop.id,
        status: { notIn: ['REJECTED', 'CANCELLED', 'CONVERTED'] },
        eventDate: { gte: rangeStart, lte: rangeEnd },
      },
      include: { customer: true },
      orderBy: { eventDate: 'asc' },
    })

    res.json({
      data: {
        orders: orders.map((order) => ({
          ...serializeOrder(order),
          scheduleDate: dateToISO(order.pickupDate ?? order.deliveryDate),
        })),
        customRequests: customRequests.map((request) => ({
          id: request.id,
          code: request.code,
          kind: 'CUSTOM_CAKE',
          scheduleDate: dateToISO(request.eventDate),
          status: request.status,
          occasion: request.occasion,
          servings: request.servings,
          size: request.size,
          shape: request.shape,
          flavour: request.flavour,
          theme: request.theme,
          tiers: request.tiers,
          message: request.message,
          description: request.description,
          dietary: request.dietary,
          budgetMinPaise: request.budgetMinPaise,
          budgetMaxPaise: request.budgetMaxPaise,
          pickupDate: dateToISO(request.pickupDate),
          pickupWindow: request.pickupWindow,
          customer: request.customer
            ? { name: request.customer.name, phone: request.customer.phone }
            : { name: 'Customer', phone: '' },
        })),
        range: { from, to },
      },
    })
  },
)

router.get('/orders/:code', shopMember('orders.view'), async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { shopId: req.shop.id, code: req.params.code.toUpperCase() },
    include: orderInclude,
  })
  if (!order) throw ApiError.notFound('ORDER_NOT_FOUND', 'That order does not exist.')
  res.json({ data: { order: serializeOrder(order) } })
})

router.patch(
  '/orders/:code/status',
  shopMember('orders.update_status'),
  validate(statusSchema),
  async (req, res) => {
    const { status, note } = req.body
    const changedAt = new Date()

    const { order, inventory } = await prisma.$transaction(async (tx) => {
      const current = await tx.order.findFirst({
        where: { shopId: req.shop.id, code: req.params.code.toUpperCase() },
      })
      if (!current) throw ApiError.notFound('ORDER_NOT_FOUND', 'That order does not exist.')

      if (['CANCELLED', 'REFUNDED', 'COMPLETED'].includes(current.status)) {
        throw ApiError.conflict('ORDER_CLOSED', 'This order can no longer change status.')
      }
      if (current.status === status) {
        throw ApiError.conflict('STATUS_UNCHANGED', `The order is already ${status.toLowerCase()}.`)
      }
      if (status === 'CONFIRMED' && !['PARTIALLY_PAID', 'PAID'].includes(current.paymentStatus)) {
        throw ApiError.badRequest(
          'PAYMENT_NOT_VERIFIED',
          'Verify the payment before confirming this order.',
        )
      }
      if (status === 'COMPLETED' && current.paymentStatus !== 'PAID') {
        throw ApiError.badRequest(
          'BALANCE_PENDING',
          'The full payment must be verified before completing this order.',
        )
      }

      let inventory = null
      if (
        status === 'PREPARING' &&
        current.status !== 'PREPARING' &&
        inventorySettings(req.shop).autoDeductOnPreparation
      ) {
        inventory = await consumeOrderIngredients(tx, req.shop, current.id, req.user.id)
      }

      await tx.order.update({
        where: { id: current.id },
        data: {
          status,
          ...(status === 'PREPARING' && current.kitchenStatus === 'QUEUED'
            ? { kitchenStatus: 'PREPARING', kitchenStartedAt: changedAt }
            : {}),
          ...(status === 'READY'
            ? { kitchenStatus: 'READY', kitchenReadyAt: current.kitchenReadyAt ?? changedAt }
            : {}),
          ...(status === 'COMPLETED' ? { completedAt: changedAt } : {}),
          ...(status === 'CANCELLED' ? { cancelledAt: changedAt } : {}),
        },
      })

      await tx.orderStatusHistory.create({
        data: {
          orderId: current.id,
          status,
          note: note || null,
          changedByUserId: req.user.id,
        },
      })

      if (status === 'CONFIRMED') {
        if (current.fulfilment === 'DELIVERY') {
          await confirmDeliveryForOrder(tx, req.shop, current)
        } else {
          await confirmPickupForOrder(tx, req.shop, current)
        }
      }
      if (status === 'CANCELLED') {
        if (current.fulfilment === 'DELIVERY') {
          await releaseDeliveryForOrder(tx, current.id)
        } else {
          await releasePickupForOrder(tx, current.id)
        }
        await reverseOrderRedemption(tx, req.shop, current)
      }
      if (status === 'COMPLETED') {
        await awardOrderCompletion(tx, req.shop, current)
        // Commission is earned only when an order is completed. The rate and
        // base are frozen on the ledger row at this point.
        await accrueOrderCommission(
          tx,
          { ...current, completedAt: changedAt },
          { actorUserId: req.user.id },
        )
      }
      if (['CANCELLED', 'REFUNDED'].includes(status)) {
        await reverseOrderCommission(tx, current, {
          actorUserId: req.user.id,
          reason: note || `Order ${status.toLowerCase()}`,
        })
      }

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          shopId: req.shop.id,
          action: 'order.status_changed',
          entity: 'order',
          entityId: current.id,
          metadata: { from: current.status, to: status, note: note || null },
          ip: req.ip,
        },
      })

      const saved = await tx.order.findUnique({ where: { id: current.id }, include: orderInclude })
      return { order: saved, inventory }
    })

    emitKitchenUpdate(req.shop.id, {
      reason: 'order.status_changed',
      orderCode: order.code,
      kitchenStatus: order.kitchenStatus,
    })
    await notifyOrderStatusChanged(req.shop, order.code, status).catch(() => {
    })
    if (inventory?.ingredientIds?.length) {
      await notifyInventoryLevels(req.shop, inventory.ingredientIds).catch(() => {
      })
    }

    res.json({ data: { order: serializeOrder(order), inventory } })
  },
)

router.get('/payments', shopMember('payments.view'), validate(paymentListSchema, 'query'), async (req, res) => {
  const { page, limit, status, history } = req.validatedQuery
  const includeHistory = history === 'true'
  const where = {
    status,
    order: {
      shopId: req.shop.id,
      ...recentActivityFilter(includeHistory),
    },
  }

  const [payments, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: { order: true },
      orderBy: { submittedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.payment.count({ where }),
  ])

  res.json({
    data: { payments: payments.map(serializePayment) },
    meta: { page, limit, total, pages: Math.ceil(total / limit), history: includeHistory },
  })
})

router.post(
  '/payments/:id/approve',
  shopMember('payments.verify'),
  validate(reviewSchema),
  async (req, res) => {
    const result = await prisma.$transaction(
      async (tx) => {
        const payment = await tx.payment.findFirst({
          where: { id: req.params.id, order: { shopId: req.shop.id } },
          include: { order: true, ledgerEntry: true },
        })
        if (!payment) throw ApiError.notFound('PAYMENT_NOT_FOUND', 'That payment does not exist.')
        if (payment.status === 'APPROVED' || payment.ledgerEntry) {
          throw ApiError.conflict('PAYMENT_ALREADY_APPROVED', 'This payment is already verified.')
        }
        if (payment.status === 'REFUNDED') {
          throw ApiError.conflict('PAYMENT_REFUNDED', 'This payment has been refunded.')
        }
        if (['CANCELLED', 'REFUNDED'].includes(payment.order.status)) {
          throw ApiError.conflict('ORDER_CLOSED', 'This order is closed and cannot be paid.')
        }

        // An expired unpaid hold must re-check capacity before the order is
        // confirmed; if the slot was taken meanwhile the whole approval fails.
        if (payment.order.fulfilment === 'DELIVERY') {
          await confirmDeliveryForOrder(tx, req.shop, payment.order)
        } else {
          await confirmPickupForOrder(tx, req.shop, payment.order)
        }

        const reviewedAt = new Date()
        const updatedPayment = await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: 'APPROVED',
            reviewedAt,
            reviewedByUserId: req.user.id,
            note: req.body.note || payment.note,
          },
          include: { order: true },
        })

        await tx.paymentLedgerEntry.create({
          data: {
            shopId: req.shop.id,
            orderId: payment.orderId,
            paymentId: payment.id,
            type: 'CREDIT',
            amountPaise: payment.amountPaise,
            note: `${payment.kind} payment verified`,
          },
        })

        const paidPaise = payment.order.paidPaise + payment.amountPaise
        const balancePaise = Math.max(0, payment.order.totalPaise - paidPaise)
        const paymentStatus = paidPaise >= payment.order.totalPaise ? 'PAID' : 'PARTIALLY_PAID'
        const nextOrderStatus =
          payment.order.status === 'PAYMENT_REVIEW' ? 'CONFIRMED' : payment.order.status

        const order = await tx.order.update({
          where: { id: payment.orderId },
          data: { paidPaise, balancePaise, paymentStatus, status: nextOrderStatus },
          include: orderInclude,
        })

        if (nextOrderStatus !== payment.order.status) {
          await tx.orderStatusHistory.create({
            data: {
              orderId: payment.orderId,
              status: nextOrderStatus,
              note: 'Payment verified. Order confirmed.',
              changedByUserId: req.user.id,
            },
          })
        }

        await tx.auditLog.create({
          data: {
            actorUserId: req.user.id,
            shopId: req.shop.id,
            action: 'payment.approved',
            entity: 'payment',
            entityId: payment.id,
            metadata: {
              orderCode: payment.order.code,
              amountPaise: payment.amountPaise,
              utr: payment.utr,
            },
            ip: req.ip,
          },
        })

        return {
          order: serializeOrder(order),
          payment: serializePayment(updatedPayment),
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5000, timeout: 10000 },
    )

    emitKitchenUpdate(req.shop.id, {
      reason: 'payment.approved',
      orderCode: result.order.code,
      kitchenStatus: result.order.kitchenStatus,
    })
    await notifyPaymentApproved(req.shop, result.order.code, result.payment.id).catch(() => {
    })
    await notifyOrderStatusChanged(req.shop, result.order.code, result.order.status).catch(
      () => {
      },
    )

    res.json({ data: result })
  },
)

router.post(
  '/payments/:id/reject',
  shopMember('payments.verify'),
  validate(rejectSchema),
  async (req, res) => {
    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { id: req.params.id, order: { shopId: req.shop.id } },
        include: { order: true },
      })
      if (!payment) throw ApiError.notFound('PAYMENT_NOT_FOUND', 'That payment does not exist.')
      if (payment.status === 'APPROVED') {
        throw ApiError.conflict('PAYMENT_ALREADY_APPROVED', 'A verified payment cannot be rejected.')
      }
      if (payment.status === 'REJECTED') {
        throw ApiError.conflict('PAYMENT_ALREADY_REJECTED', 'This payment is already rejected.')
      }

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: 'REJECTED',
          reviewedAt: new Date(),
          reviewedByUserId: req.user.id,
          note: req.body.note,
        },
        include: { order: true },
      })

      // A rejected proof leaves the order unpaid, so the slot is released and
      // can be taken by another customer. Approving later re-books it.
      if (payment.order.fulfilment === 'DELIVERY') {
        await releaseDeliveryHoldForOrder(tx, payment.orderId)
      } else {
        await releasePickupHoldForOrder(tx, payment.orderId)
      }

      const paymentStatus = payment.order.paidPaise > 0 ? 'PARTIALLY_PAID' : 'PENDING'
      const order = await tx.order.update({
        where: { id: payment.orderId },
        data: { paymentStatus },
        include: orderInclude,
      })

      await tx.orderStatusHistory.create({
        data: {
          orderId: payment.orderId,
          status: order.status,
          note: `Payment proof rejected: ${req.body.note}`,
          changedByUserId: req.user.id,
        },
      })

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          shopId: req.shop.id,
          action: 'payment.rejected',
          entity: 'payment',
          entityId: payment.id,
          metadata: { orderCode: payment.order.code, note: req.body.note },
          ip: req.ip,
        },
      })

      return {
        order: serializeOrder(order),
        payment: serializePayment(updatedPayment),
      }
    })

    await notifyPaymentRejected(req.shop, result.order.code, result.payment.id).catch(() => {
    })

    res.json({ data: result })
  },
)

export default router
