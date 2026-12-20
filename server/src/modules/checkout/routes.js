import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import {
  dateOnlySchema,
  emailSchema,
  googleMapsUrlSchema,
  idSchema,
  phoneSchema,
  validate,
} from '../../lib/validation.js'
import { publicShop } from '../../middleware/tenant.js'
import { notifyOrderPlaced, notifyPaymentProofSubmitted } from '../notifications/events.js'
import { requireFeature } from '../../middleware/entitlements.js'
import { attachCustomer, requireCustomerAccount } from '../customers/middleware.js'
import { calculateCheckout, createPaymentIntent, placeOrder } from './service.js'

const router = Router()
router.use(publicShop())
router.use(attachCustomer)

const checkoutLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many checkout attempts. Please wait a minute and try again.',
    },
  },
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

const pincodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code.')

const calculateSchema = z.object({
  items: z.array(itemSchema).min(1).max(20),
  couponCode: z
    .string()
    .trim()
    .max(40)
    .transform((value) => value.toUpperCase())
    .optional(),
  fulfilment: z.enum(['PICKUP', 'DELIVERY']).default('PICKUP'),
  pincode: pincodeSchema.optional(),
  redeemPoints: z.number().int().min(0).max(100_000).default(0),
})

const deliveryAddressSchema = z.object({
  line1: z.string().trim().min(5).max(120),
  line2: z.string().trim().max(120).optional(),
  area: z.string().trim().min(2).max(80),
  landmark: z.string().trim().max(80).optional(),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pincode: pincodeSchema,
  mapUrl: googleMapsUrlSchema.optional(),
  instructions: z.string().trim().max(200).optional(),
})

const paymentChoiceSchema = z.enum(['ADVANCE', 'FULL']).default('ADVANCE')

const paymentIntentSchema = calculateSchema.extend({
  paymentChoice: paymentChoiceSchema,
})

const orderSchema = calculateSchema
  .extend({
    paymentReference: z
      .string()
      .trim()
      .regex(/^PAY-[A-Z0-9-]{4,60}$/, 'Refresh the payment step and try again.')
      .optional(),
    utr: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .pipe(
        z
          .string()
          .regex(/^[A-Z0-9]{8,30}$/, 'Enter the UPI reference / UTR shown in your payment app.'),
      )
      .optional(),
    expectedAmountPaise: z.coerce.number().int().min(0).optional(),
    customer: z.object({
      name: z.string().trim().min(2).max(80),
      phone: phoneSchema,
      email: z.union([emailSchema, z.literal('')]).optional(),
    }),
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
        address: deliveryAddressSchema,
      })
      .optional(),
    paymentChoice: paymentChoiceSchema,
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

router.post('/calculate', checkoutLimiter, validate(calculateSchema), async (req, res) => {
  const result = await calculateCheckout(req.shop, req.body, req.customer ?? null)
  res.json({ data: result })
})

router.post(
  '/payment-intent',
  checkoutLimiter,
  requireCustomerAccount,
  requireFeature('online_orders'),
  validate(paymentIntentSchema),
  async (req, res) => {
    const result = await createPaymentIntent(req.shop, req.body, req.customer)
    res.json({ data: result })
  },
)

router.post(
  '/place-order',
  checkoutLimiter,
  requireCustomerAccount,
  requireFeature('online_orders'),
  validate(orderSchema),
  async (req, res) => {
    const result = await placeOrder(req.shop, req.body, req.customer)
    await notifyOrderPlaced(req.shop, result.order.code).catch(() => {
    })
    if (result.payment?.status === 'AWAITING_VERIFICATION') {
      await notifyPaymentProofSubmitted(req.shop, result.order.code, {
        reference: req.body.utr,
      }).catch(() => {
      })
    }
    res.status(201).json({ data: result })
  },
)

export default router
