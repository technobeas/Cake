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
import { publicShop } from '../../middleware/tenant.js'
import { calculateCheckout, placeOrder } from './service.js'

const router = Router()
router.use(publicShop())

const checkoutLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
})

const selectionsSchema = z
  .record(z.string().min(1), z.array(z.string().min(1)).max(20))
  .default({})

const itemSchema = z.object({
  productId: idSchema,
  quantity: z.number().int().min(1).max(20),
  selections: selectionsSchema,
  message: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(300).optional(),
})

const calculateSchema = z.object({
  items: z.array(itemSchema).min(1).max(20),
  couponCode: z
    .string()
    .trim()
    .max(40)
    .transform((value) => value.toUpperCase())
    .optional(),
})

const orderSchema = calculateSchema.extend({
  customer: z.object({
    name: z.string().trim().min(2).max(80),
    phone: phoneSchema,
    email: z.union([emailSchema, z.literal('')]).optional(),
  }),
  pickup: z.object({
    date: dateOnlySchema,
    windowId: idSchema,
    instructions: z.string().trim().max(300).optional(),
  }),
  paymentChoice: z.enum(['ADVANCE', 'FULL']).default('ADVANCE'),
  notes: z.string().trim().max(1000).optional(),
})

router.post('/calculate', checkoutLimiter, validate(calculateSchema), async (req, res) => {
  const result = await calculateCheckout(req.shop, req.body)
  res.json({ data: result })
})

router.post('/place-order', checkoutLimiter, validate(orderSchema), async (req, res) => {
  const result = await placeOrder(req.shop, req.body)
  res.status(201).json({ data: result })
})

export default router
