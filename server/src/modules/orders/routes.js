import { Router } from 'express'
import { Prisma } from '@prisma/client'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { makePaymentReference } from '../../lib/identifiers.js'
import { serializeOrder } from '../../lib/serializers.js'
import { buildUpiUri } from '../../lib/upi.js'
import { phoneSchema, validate } from '../../lib/validation.js'
import { publicShop } from '../../middleware/tenant.js'
import { holdPickupForProof } from '../pickup/service.js'
import { holdDeliveryForProof } from '../delivery/service.js'
import { notifyPaymentProofSubmitted } from '../notifications/events.js'
import {
  cancelRescheduleRequest,
  serializeRescheduleRequest,
  submitRescheduleRequest,
} from '../reschedules/service.js'

const router = Router()
router.use(publicShop())

const lookupLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many order lookup attempts. Please wait a minute and try again.',
    },
  },
})

const orderInclude = {
  items: true,
  payments: { orderBy: { createdAt: 'asc' } },
  statusHistory: { orderBy: { createdAt: 'asc' } },
  pickupWindow: true,
}

const lookupSchema = z.object({
  code: z.string().trim().toUpperCase().min(4).max(40),
  phone: phoneSchema,
})

const balanceSchema = z.object({
  phone: phoneSchema,
})

const rescheduleSchema = z.object({
  phone: phoneSchema,
  fulfilment: z.enum(['PICKUP', 'DELIVERY']).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid date.'),
  windowId: z.string().trim().min(1).max(64),
  address: z
    .object({
      line1: z.string().trim().min(5).max(120),
      line2: z.string().trim().max(120).optional(),
      area: z.string().trim().min(2).max(80),
      landmark: z.string().trim().max(80).optional(),
      city: z.string().trim().min(2).max(60),
      state: z.string().trim().min(2).max(60),
      pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code.'),
      instructions: z.string().trim().max(200).optional(),
    })
    .optional(),
  note: z.string().trim().max(300).optional(),
})

const cancelRequestSchema = z.object({
  phone: phoneSchema,
})

const proofSchema = z.object({
  phone: phoneSchema,
  utr: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(
      z
        .string()
        .regex(/^[A-Z0-9]{8,30}$/, 'Enter the UPI reference / UTR shown in your payment app.'),
    ),
  proofUrl: z
    .string()
    .trim()
    .max(500)
    .refine((value) => value.startsWith('https://'), 'Proof must be a secure https image link.')
    .optional(),
})

/** The last few change requests, newest first, so tracking can show the outcome. */
async function rescheduleRequestsFor(orderId) {
  const requests = await prisma.orderRescheduleRequest.findMany({
    where: { orderId },
    orderBy: { createdAt: 'desc' },
    take: 5,
  })
  return requests.map(serializeRescheduleRequest)
}

function paymentInstruction(shop, order) {
  const payment = order.payments.find((entry) =>
    ['PENDING', 'AWAITING_VERIFICATION', 'REJECTED'].includes(entry.status),
  )
  if (!payment) return null

  return {
    reference: payment.reference,
    kind: payment.kind,
    amountPaise: payment.amountPaise,
    status: payment.status,
    upiUri: buildUpiUri({
      upiId: shop.upiId,
      payeeName: shop.upiName || shop.name,
      amountPaise: payment.amountPaise,
      note: `${shop.name} ${order.code}`,
      reference: payment.reference,
    }),
  }
}

async function findOrderForCustomer(shop, code, phone) {
  const order = await prisma.order.findFirst({
    where: { shopId: shop.id, code },
    include: orderInclude,
  })
  if (!order || order.customerPhone !== phone) {
    throw ApiError.notFound('ORDER_NOT_FOUND', 'No order matches that code and phone number.')
  }
  return order
}

router.post('/lookup', lookupLimiter, validate(lookupSchema), async (req, res) => {
  const order = await findOrderForCustomer(req.shop, req.body.code, req.body.phone)
  res.json({
    data: {
      order: serializeOrder(order),
      payment: paymentInstruction(req.shop, order),
      rescheduleRequests: await rescheduleRequestsFor(order.id),
    },
  })
})

router.get('/:code', lookupLimiter, validate(lookupSchema.pick({ phone: true }), 'query'), async (req, res) => {
  const code = String(req.params.code).trim().toUpperCase()
  const order = await findOrderForCustomer(req.shop, code, req.validatedQuery.phone)
  res.json({
    data: {
      order: serializeOrder(order),
      payment: paymentInstruction(req.shop, order),
      rescheduleRequests: await rescheduleRequestsFor(order.id),
    },
  })
})

router.post(
  '/:code/reschedule-requests',
  lookupLimiter,
  validate(rescheduleSchema),
  async (req, res) => {
    const code = String(req.params.code).trim().toUpperCase()
    const order = await findOrderForCustomer(req.shop, code, req.body.phone)
    const request = await submitRescheduleRequest(req.shop, order, req.body)
    res.status(201).json({ data: { request } })
  },
)

router.post(
  '/:code/reschedule-requests/:requestId/cancel',
  lookupLimiter,
  validate(cancelRequestSchema),
  async (req, res) => {
    const code = String(req.params.code).trim().toUpperCase()
    const order = await findOrderForCustomer(req.shop, code, req.body.phone)
    const request = await cancelRescheduleRequest(req.shop, order, req.params.requestId)
    res.json({ data: { request } })
  },
)

router.post(
  '/:code/payment-proof',
  lookupLimiter,
  validate(proofSchema),
  async (req, res) => {
    const code = String(req.params.code).trim().toUpperCase()
    const order = await findOrderForCustomer(req.shop, code, req.body.phone)

    if (['CANCELLED', 'REFUNDED'].includes(order.status)) {
      throw ApiError.conflict('ORDER_CLOSED', 'This order is closed and cannot receive a payment.')
    }

    const payment = order.payments.find((entry) =>
      ['PENDING', 'AWAITING_VERIFICATION', 'REJECTED'].includes(entry.status),
    )
    if (!payment) {
      throw ApiError.conflict('PAYMENT_NOT_PENDING', 'There is no pending payment for this order.')
    }

    const duplicate = await prisma.payment.findFirst({
      where: { utr: req.body.utr, id: { not: payment.id } },
    })
    if (duplicate) {
      throw ApiError.conflict('UTR_ALREADY_USED', 'That UPI reference has already been submitted.')
    }

    try {
      const updated = await prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            utr: req.body.utr,
            proofUrl: req.body.proofUrl || null,
            submittedAt: new Date(),
            status: 'AWAITING_VERIFICATION',
          },
        })

        await tx.order.update({
          where: { id: order.id },
          data: {
            paymentStatus: order.paidPaise > 0 ? 'PARTIALLY_PAID' : 'AWAITING_VERIFICATION',
          },
        })

        // A proof keeps the slot while the bakery reviews it. If the unpaid
        // hold already expired, capacity is re-checked and re-held.
        if (order.fulfilment === 'DELIVERY') {
          await holdDeliveryForProof(tx, req.shop, order)
        } else {
          await holdPickupForProof(tx, req.shop, order)
        }

        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            status: order.status,
            note: 'Payment proof submitted. Awaiting bakery verification.',
          },
        })

        return tx.order.findUnique({ where: { id: order.id }, include: orderInclude })
      })

      await notifyPaymentProofSubmitted(req.shop, order.code, {
        reference: req.body.utr,
      }).catch(() => {
      })

      res.json({ data: { order: serializeOrder(updated) } })
    } catch (error) {
      if (error?.code === 'P2002') {
        throw ApiError.conflict('UTR_ALREADY_USED', 'That UPI reference has already been submitted.')
      }
      throw error
    }
  },
)

router.post(
  '/:code/balance-payment',
  lookupLimiter,
  validate(balanceSchema),
  async (req, res) => {
    const code = String(req.params.code).trim().toUpperCase()
    const order = await findOrderForCustomer(req.shop, code, req.body.phone)

    if (['CANCELLED', 'REFUNDED'].includes(order.status)) {
      throw ApiError.conflict('ORDER_CLOSED', 'This order is closed.')
    }
    if (order.paidPaise >= order.totalPaise) {
      throw ApiError.conflict('BALANCE_SETTLED', 'This order is already fully paid.')
    }
    if (order.paymentStatus !== 'PARTIALLY_PAID') {
      throw ApiError.badRequest(
        'ADVANCE_NOT_VERIFIED',
        'The advance payment must be verified before paying the balance.',
      )
    }

    const existing = order.payments.find(
      (payment) =>
        payment.kind === 'BALANCE' &&
        ['PENDING', 'AWAITING_VERIFICATION'].includes(payment.status),
    )

    if (existing) {
      const upiUri = buildUpiUri({
        upiId: req.shop.upiId,
        payeeName: req.shop.upiName || req.shop.name,
        amountPaise: existing.amountPaise,
        note: `${req.shop.name} ${order.code}`,
        reference: existing.reference,
      })
      res.json({
        data: {
          order: serializeOrder(order),
          payment: {
            reference: existing.reference,
            kind: 'BALANCE',
            amountPaise: existing.amountPaise,
            upiUri,
          },
        },
      })
      return
    }

    let created
    try {
      created = await prisma.$transaction(
        async (tx) => {
          const current = await tx.order.findUnique({ where: { id: order.id } })
          if (!current || current.paidPaise !== order.paidPaise) {
            throw ApiError.conflict(
              'BALANCE_CHANGED',
              'The balance changed. Please refresh and try again.',
            )
          }
          if (current.paidPaise >= current.totalPaise) {
            throw ApiError.conflict('BALANCE_SETTLED', 'This order is already fully paid.')
          }

          const alreadyRequested = await tx.payment.findFirst({
            where: {
              orderId: order.id,
              kind: 'BALANCE',
              status: { in: ['PENDING', 'AWAITING_VERIFICATION'] },
            },
          })
          if (alreadyRequested) {
            throw ApiError.conflict(
              'BALANCE_ALREADY_REQUESTED',
              'A balance payment is already awaiting completion.',
            )
          }

          await tx.payment.create({
            data: {
              orderId: order.id,
              kind: 'BALANCE',
              method: 'UPI',
              amountPaise: current.totalPaise - current.paidPaise,
              status: 'PENDING',
              reference: makePaymentReference(),
            },
          })

          return tx.order.findUnique({ where: { id: order.id }, include: orderInclude })
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      )
    } catch (error) {
      if (error?.code === 'P2034') {
        throw ApiError.conflict('BALANCE_BUSY', 'A balance request is already being created.')
      }
      throw error
    }

    const payment = created.payments.find(
      (entry) => entry.kind === 'BALANCE' && entry.status === 'PENDING',
    )
    const upiUri = buildUpiUri({
      upiId: req.shop.upiId,
      payeeName: req.shop.upiName || req.shop.name,
      amountPaise: payment.amountPaise,
      note: `${req.shop.name} ${order.code}`,
      reference: payment.reference,
    })

    res.status(201).json({
      data: {
        order: serializeOrder(created),
        payment: {
          reference: payment.reference,
          kind: 'BALANCE',
          amountPaise: payment.amountPaise,
          upiUri,
        },
      },
    })
  },
)

export default router
