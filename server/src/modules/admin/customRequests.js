import { Router } from 'express'
import { z } from 'zod'
import { dateOnlySchema, validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'
import { notifyOrderPlaced } from '../notifications/events.js'
import {
  convertCustomRequest,
  createQuotation,
  getAdminCustomRequest,
  listCustomRequests,
  sendDraftQuotation,
  updateAdminRequestStatus,
} from '../custom-requests/service.js'

const router = Router()

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum([
      'NEW',
      'UNDER_REVIEW',
      'INFO_REQUESTED',
      'QUOTATION_PREPARED',
      'QUOTE_SENT',
      'REVISION_REQUESTED',
      'APPROVED',
      'REJECTED',
      'CONVERTED',
      'CANCELLED',
    ])
    .optional(),
  q: z.string().trim().max(100).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
})

const statusSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'INFO_REQUESTED', 'REJECTED', 'CANCELLED']),
  note: z.string().trim().max(300).optional(),
})

const quotationSchema = z.object({
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(120),
        amountPaise: z.coerce.number().int().min(0).max(10_000_000),
      }),
    )
    .min(1)
    .max(12),
  advancePaise: z.coerce.number().int().min(1).max(10_000_000),
  validUntil: dateOnlySchema,
  notes: z.string().trim().max(1000).optional(),
  send: z.boolean().default(true),
})

const convertSchema = z.object({
  paymentChoice: z.enum(['ADVANCE', 'FULL']).default('ADVANCE'),
})

router.get(
  '/',
  shopMember('custom_cakes.view', { feature: 'custom_cake_requests' }),
  validate(listSchema, 'query'),
  async (req, res) => {
    const result = await listCustomRequests(req.shop, req.validatedQuery)
    res.json({ data: { requests: result.requests }, meta: result.meta })
  },
)

router.get('/:code', shopMember('custom_cakes.view', { feature: 'custom_cake_requests' }), async (req, res) => {
  const request = await getAdminCustomRequest(req.shop, req.params.code)
  res.json({ data: { request } })
})

router.patch(
  '/:code/status',
  shopMember('custom_cakes.quote', { feature: 'custom_cake_requests' }),
  validate(statusSchema),
  async (req, res) => {
    const request = await updateAdminRequestStatus(
      req.shop,
      req.params.code,
      req.body.status,
      req.body.note,
      req.user,
      req.ip,
    )
    res.json({ data: { request } })
  },
)

router.post(
  '/:code/quotations',
  shopMember('custom_cakes.quote', { feature: 'custom_cake_requests' }),
  validate(quotationSchema),
  async (req, res) => {
    const request = await createQuotation(
      req.shop,
      req.params.code,
      req.body,
      req.user,
      req.ip,
    )
    res.status(201).json({ data: { request } })
  },
)

router.post(
  '/:code/quotations/:quotationId/send',
  shopMember('custom_cakes.quote', { feature: 'custom_cake_requests' }),
  async (req, res) => {
    const request = await sendDraftQuotation(
      req.shop,
      req.params.code,
      req.params.quotationId,
      req.user,
      req.ip,
    )
    res.json({ data: { request } })
  },
)

router.post(
  '/:code/convert',
  shopMember('custom_cakes.quote', { feature: 'custom_cake_requests' }),
  validate(convertSchema),
  async (req, res) => {
    const result = await convertCustomRequest(
      req.shop,
      req.params.code,
      req.body,
      req.user,
      req.ip,
    )
    await notifyOrderPlaced(req.shop, result.order.code).catch(() => {
    })
    res.status(201).json({ data: result })
  },
)

export default router
