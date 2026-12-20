import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import {
  dateOnlySchema,
  emailSchema,
  idSchema,
  phoneSchema,
  validate,
} from '../../lib/validation.js'
import { serializeCustomRequest } from '../../lib/serializers.js'
import { publicShop } from '../../middleware/tenant.js'
import { requireFeature } from '../../middleware/entitlements.js'
import { attachCustomer, requireCustomerAccount } from '../customers/middleware.js'
import {
  notifyCustomRequestCreated,
  notifyCustomRequestRevision,
  notifyQuotationApproved,
} from '../notifications/events.js'
import {
  approveCustomRequest,
  createCustomRequest,
  findCustomRequestForCustomer,
  rejectCustomRequest,
  requestCustomRequestRevision,
} from './service.js'

const router = Router()
router.use(publicShop())
router.use(attachCustomer)

const customRequestLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many custom cake requests. Please wait a minute and try again.',
    },
  },
})

const customerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema,
  email: z.union([emailSchema, z.literal('')]).optional(),
})

const imageSchema = z.object({
  name: z.string().trim().min(1).max(120),
  dataUrl: z.string().trim().min(100).max(600_000),
})

const createSchema = z.object({
  customer: customerSchema,
  occasion: z.string().trim().min(2).max(60),
  eventDate: dateOnlySchema,
  servings: z.coerce.number().int().min(1).max(500),
  size: z.string().trim().min(1).max(40),
  shape: z.string().trim().min(1).max(40),
  flavour: z.string().trim().min(1).max(80),
  egg: z.string().trim().min(1).max(40),
  dietary: z.string().trim().max(300).optional(),
  theme: z.string().trim().min(1).max(80),
  colours: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
  tiers: z.string().trim().min(1).max(10),
  message: z.string().trim().max(60).optional(),
  description: z.string().trim().max(2000).optional().default(''),
  budgetMinPaise: z.coerce.number().int().min(50_000).max(10_000_000),
  budgetMaxPaise: z.coerce.number().int().min(50_000).max(10_000_000),
  pickup: z.object({
    date: dateOnlySchema,
    windowId: idSchema,
  }),
  notes: z.string().trim().max(500).optional(),
  images: z.array(imageSchema).max(3).default([]),
})

const lookupSchema = z.object({
  code: z.string().trim().toUpperCase().min(4).max(40),
  phone: phoneSchema,
})

const phoneOnlySchema = z.object({
  phone: phoneSchema,
})

const revisionSchema = z.object({
  phone: phoneSchema,
  note: z.string().trim().min(5).max(300),
})

const rejectSchema = z.object({
  phone: phoneSchema,
  note: z.string().trim().max(300).optional(),
})

router.post(
  '/',
  customRequestLimiter,
  requireCustomerAccount,
  requireFeature('custom_cake_requests'),
  validate(createSchema),
  async (req, res) => {
    const request = await createCustomRequest(req.shop, req.body, req.customer)
    await notifyCustomRequestCreated(req.shop, request).catch(() => {
    })
    res.status(201).json({ data: { request } })
  },
)

router.post('/lookup', customRequestLimiter, validate(lookupSchema), async (req, res) => {
  const request = await findCustomRequestForCustomer(req.shop, req.body.code, req.body.phone)
  res.json({ data: { request: serializeCustomRequest(request) } })
})

router.post('/:code/approve', customRequestLimiter, validate(phoneOnlySchema), async (req, res) => {
  const request = await approveCustomRequest(req.shop, req.params.code, req.body.phone)
  await notifyQuotationApproved(req.shop, request).catch(() => {
  })
  res.json({ data: { request } })
})

router.post('/:code/revision', customRequestLimiter, validate(revisionSchema), async (req, res) => {
  const request = await requestCustomRequestRevision(
    req.shop,
    req.params.code,
    req.body.phone,
    req.body.note,
  )
  await notifyCustomRequestRevision(req.shop, request).catch(() => {
  })
  res.json({ data: { request } })
})

router.post('/:code/reject', customRequestLimiter, validate(rejectSchema), async (req, res) => {
  const request = await rejectCustomRequest(
    req.shop,
    req.params.code,
    req.body.phone,
    req.body.note,
  )
  res.json({ data: { request } })
})

export default router
