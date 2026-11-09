import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { getShopEntitlements } from '../../lib/entitlements.js'
import { dateOnlySchema, validate } from '../../lib/validation.js'
import { serializeOrder } from '../../lib/serializers.js'
import { requireAuth } from '../../middleware/auth.js'
import { shopMember } from '../../middleware/tenant.js'
import { serializePublicShop } from '../storefront/service.js'
import customRequestAdminRoutes from './customRequests.js'

const router = Router()
router.use(requireAuth)
router.use('/custom-requests', customRequestAdminRoutes)

const orderInclude = {
  items: true,
  payments: { orderBy: { createdAt: 'asc' } },
  statusHistory: { orderBy: { createdAt: 'asc' } },
  pickupWindow: true,
}

const shopUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  logoUrl: z.string().trim().max(500).optional(),
  upiId: z
    .string()
    .trim()
    .max(80)
    .regex(/^[\w.-]{2,50}@[a-zA-Z]{2,30}$/, 'Enter a valid UPI ID, for example bakery@upi.')
    .optional(),
  upiName: z.string().trim().max(80).optional(),
  advancePercent: z.coerce.number().int().min(1).max(100).optional(),
  minAdvancePaise: z.coerce.number().int().min(0).max(1_000_000).optional(),
  allowFullPayment: z.boolean().optional(),
  paymentProofRequired: z.boolean().optional(),
  preparationLeadDays: z.coerce.number().int().min(0).max(30).optional(),
  maxAdvanceDays: z.coerce.number().int().min(1).max(90).optional(),
})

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
          pickupDate: payment.order.pickupDate,
        }
      : null,
  }
}

router.get('/shop', shopMember(), async (req, res) => {
  const entitlements = await getShopEntitlements(req.shop.id)
  res.json({
    data: {
      shop: {
        ...serializePublicShop(req.shop),
        status: req.shop.status,
        createdAt: req.shop.createdAt,
        settings: req.shop.settings,
      },
      membership: { role: req.membership.role, permissions: req.membership.permissions },
      entitlements,
    },
  })
})

router.patch('/shop', shopMember('shop.manage'), validate(shopUpdateSchema), async (req, res) => {
  const body = req.body
  const leadDays = body.preparationLeadDays ?? req.shop.preparationLeadDays
  const maxAdvanceDays = body.maxAdvanceDays ?? req.shop.maxAdvanceDays
  if (leadDays > maxAdvanceDays) {
    throw ApiError.badRequest(
      'INVALID_WINDOW',
      'Preparation lead days cannot exceed the maximum advance booking window.',
    )
  }

  const shop = await prisma.shop.update({
    where: { id: req.shop.id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
      ...(body.email !== undefined ? { email: body.email || null } : {}),
      ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl || null } : {}),
      ...(body.upiId !== undefined ? { upiId: body.upiId } : {}),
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

  res.json({ data: { shop: serializePublicShop(shop) } })
})

router.get('/orders', shopMember('orders.view'), validate(orderListSchema, 'query'), async (req, res) => {
  const { page, limit, status, paymentStatus, q, from, to } = req.validatedQuery
  const where = {
    shopId: req.shop.id,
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
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  })
})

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

    const order = await prisma.$transaction(async (tx) => {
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

      await tx.order.update({
        where: { id: current.id },
        data: {
          status,
          ...(status === 'COMPLETED' ? { completedAt: new Date() } : {}),
          ...(status === 'CANCELLED' ? { cancelledAt: new Date() } : {}),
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
        await tx.pickupReservation.updateMany({
          where: { orderId: current.id },
          data: { status: 'CONFIRMED' },
        })
      }
      if (status === 'CANCELLED') {
        await tx.pickupReservation.updateMany({
          where: { orderId: current.id },
          data: { status: 'RELEASED' },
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

      return tx.order.findUnique({ where: { id: current.id }, include: orderInclude })
    })

    res.json({ data: { order: serializeOrder(order) } })
  },
)

router.get('/payments', shopMember('payments.view'), validate(paymentListSchema, 'query'), async (req, res) => {
  const { page, limit, status } = req.validatedQuery
  const where = { order: { shopId: req.shop.id }, status }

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
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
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

        await tx.pickupReservation.updateMany({
          where: { orderId: payment.orderId },
          data: { status: 'CONFIRMED' },
        })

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

    res.json({ data: result })
  },
)

export default router
