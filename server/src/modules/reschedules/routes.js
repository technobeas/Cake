import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { dateOnlySchema, googleMapsUrlSchema, idSchema, validate } from '../../lib/validation.js'
import { requireAuth } from '../../middleware/auth.js'
import { shopMember } from '../../middleware/tenant.js'
import {
  adminRescheduleOrder,
  listRescheduleRequests,
  reviewRescheduleRequest,
} from './service.js'

const router = Router()
router.use(requireAuth)

const addressSchema = z.object({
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

const rescheduleSchema = z.object({
  fulfilment: z.enum(['PICKUP', 'DELIVERY']).optional(),
  date: dateOnlySchema,
  windowId: idSchema,
  address: addressSchema.optional(),
  instructions: z.string().trim().max(300).optional(),
  note: z.string().trim().max(300).optional(),
})

const listSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'ALL']).default('PENDING'),
})

const reviewSchema = z.object({
  adminNote: z.string().trim().max(300).optional(),
})

router.get('/', shopMember('orders.view'), validate(listSchema, 'query'), async (req, res) => {
  res.json({ data: { requests: await listRescheduleRequests(req.shop, req.validatedQuery) } })
})

router.post(
  '/orders/:code',
  shopMember('orders.update_status'),
  validate(rescheduleSchema),
  async (req, res) => {
    const order = await adminRescheduleOrder(req.shop, req.params.code, req.body, req.user.id)
    res.json({ data: { order } })
  },
)

router.post(
  '/:id/approve',
  shopMember('orders.update_status'),
  validate(reviewSchema),
  async (req, res) => {
    const request = await reviewRescheduleRequest(
      req.shop,
      req.params.id,
      { action: 'APPROVE', adminNote: req.body.adminNote },
      req.user.id,
    )
    await prisma.auditLog.create({
      data: {
        actorUserId: req.user.id,
        shopId: req.shop.id,
        action: 'order.reschedule_approved',
        entity: 'order_reschedule_request',
        entityId: request.id,
        metadata: { orderCode: request.order?.code ?? null },
        ip: req.ip,
      },
    })
    res.json({ data: { request } })
  },
)

router.post(
  '/:id/reject',
  shopMember('orders.update_status'),
  validate(reviewSchema),
  async (req, res) => {
    const request = await reviewRescheduleRequest(
      req.shop,
      req.params.id,
      { action: 'REJECT', adminNote: req.body.adminNote },
      req.user.id,
    )
    res.json({ data: { request } })
  },
)

export default router
