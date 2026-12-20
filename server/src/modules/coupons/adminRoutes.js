import { Router } from 'express'
import { z } from 'zod'
import { dateOnlySchema, idSchema, validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'
import {
  couponOptions,
  createCoupon,
  getCoupon,
  getCouponReport,
  listCoupons,
  updateCoupon,
} from './service.js'

const router = Router()

const nullableMoney = z.union([
  z.coerce.number().int().min(1).max(10_000_000),
  z.null(),
])

const nullableLimit = z.union([z.coerce.number().int().min(1).max(100_000), z.null()])

const couponFields = {
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(3, 'Use at least 3 characters.')
    .max(40)
    .regex(/^[A-Z0-9][A-Z0-9_-]*$/, 'Use letters, numbers, hyphens or underscores only.'),
  label: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  type: z.enum(['PERCENT', 'FIXED']),
  value: z.coerce.number().int().min(1).max(10_000_000),
  minOrderPaise: z.coerce.number().int().min(0).max(10_000_000),
  maxDiscountPaise: nullableMoney.optional(),
  usageLimit: nullableLimit.optional(),
  perCustomerLimit: nullableLimit.optional(),
  startsAt: z.union([dateOnlySchema, z.null()]).optional(),
  endsAt: z.union([dateOnlySchema, z.null()]).optional(),
  isActive: z.boolean(),
  firstOrderOnly: z.boolean(),
  newCustomerOnly: z.boolean(),
  birthdayOnly: z.boolean(),
  birthdayTemplate: z.boolean(),
  eligibleProductIds: z.array(idSchema).max(200),
  eligibleCategoryIds: z.array(idSchema).max(100),
}

const createSchema = z.object({
  ...couponFields,
  description: z.string().trim().max(300).optional(),
  minOrderPaise: couponFields.minOrderPaise.default(0),
  isActive: couponFields.isActive.default(true),
  firstOrderOnly: couponFields.firstOrderOnly.default(false),
  newCustomerOnly: couponFields.newCustomerOnly.default(false),
  birthdayOnly: couponFields.birthdayOnly.default(false),
  birthdayTemplate: couponFields.birthdayTemplate.default(false),
  eligibleProductIds: couponFields.eligibleProductIds.default([]),
  eligibleCategoryIds: couponFields.eligibleCategoryIds.default([]),
})

const updateSchema = z.object(couponFields).partial()

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z
    .enum(['ALL', 'ACTIVE', 'SCHEDULED', 'EXPIRED', 'EXHAUSTED', 'INACTIVE'])
    .default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

const reportSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

router.get('/options', shopMember('coupons.view', { feature: 'coupons' }), async (req, res) => {
  const options = await couponOptions(req.shop.id)
  res.json({ data: options })
})

router.get('/', shopMember('coupons.view', { feature: 'coupons' }), validate(listSchema, 'query'), async (req, res) => {
  const result = await listCoupons(req.shop.id, req.validatedQuery)
  res.json({
    data: { coupons: result.coupons, summary: result.summary },
    meta: result.meta,
  })
})

router.get(
  '/:id/report',
  shopMember('coupons.view', { feature: 'coupons' }),
  validate(reportSchema, 'query'),
  async (req, res) => {
    const result = await getCouponReport(req.shop.id, req.params.id, req.validatedQuery)
    res.json({
      data: {
        coupon: result.coupon,
        redemptions: result.redemptions,
        summary: result.summary,
      },
      meta: result.meta,
    })
  },
)

router.get('/:id', shopMember('coupons.view', { feature: 'coupons' }), async (req, res) => {
  const result = await getCoupon(req.shop.id, req.params.id)
  res.json({ data: result })
})

router.post('/', shopMember('coupons.manage', { feature: 'coupons' }), validate(createSchema), async (req, res) => {
  const coupon = await createCoupon(req.shop.id, req.body, {
    actorUserId: req.user.id,
    ip: req.ip,
  })
  res.status(201).json({ data: { coupon } })
})

router.patch('/:id', shopMember('coupons.manage', { feature: 'coupons' }), validate(updateSchema), async (req, res) => {
  const coupon = await updateCoupon(req.shop.id, req.params.id, req.body, {
    actorUserId: req.user.id,
    ip: req.ip,
  })
  res.json({ data: { coupon } })
})

export default router
