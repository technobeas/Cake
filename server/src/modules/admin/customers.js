import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'
import {
  adjustCustomerLoyalty,
  getCustomerDetail,
  listCustomers,
  listDeletionRequests,
  recordStudioConsent,
  resolveDeletionRequest,
  updateInternalNotes,
} from '../customers/adminService.js'

const router = Router()

const flagSchema = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional()

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(['recent', 'name', 'orders', 'lifetime', 'points']).default('recent'),
  marketing: flagSchema,
  birthday: flagSchema,
  push: flagSchema,
})

const deletionListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(['PENDING', 'PROCESSED', 'REJECTED', 'ALL']).default('PENDING'),
})

const notesSchema = z.object({
  internalNotes: z.string().trim().max(2000),
})

const loyaltySchema = z.object({
  points: z
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((value) => value !== 0, 'Enter a positive or negative point adjustment.'),
  reason: z.string().trim().min(3).max(200),
})

const consentSchema = z.object({
  type: z.enum(['MARKETING', 'BIRTHDAY', 'PUSH']),
  granted: z.boolean(),
})

const resolveSchema = z.object({
  action: z.enum(['PROCESSED', 'REJECTED']),
  note: z.string().trim().max(500).optional(),
})

router.get('/deletion-requests', shopMember('customers.view'), validate(deletionListSchema, 'query'), async (req, res) => {
  const result = await listDeletionRequests(req.shop, req.validatedQuery)
  res.json({ data: { requests: result.requests }, meta: result.meta })
})

router.post(
  '/deletion-requests/:id/resolve',
  shopMember('customers.manage'),
  validate(resolveSchema),
  async (req, res) => {
    const result = await resolveDeletionRequest(req.shop, req.params.id, {
      ...req.body,
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: result })
  },
)

router.get('/', shopMember('customers.view'), validate(listSchema, 'query'), async (req, res) => {
  const result = await listCustomers(req.shop, req.validatedQuery)
  res.json({ data: { customers: result.customers }, meta: result.meta })
})

router.get('/:id', shopMember('customers.view'), async (req, res) => {
  const detail = await getCustomerDetail(req.shop, req.params.id)
  res.json({ data: detail })
})

router.patch(
  '/:id',
  shopMember('customers.manage'),
  validate(notesSchema),
  async (req, res) => {
    const result = await updateInternalNotes(req.shop, req.params.id, {
      internalNotes: req.body.internalNotes,
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: result })
  },
)

router.post(
  '/:id/loyalty',
  shopMember('customers.manage', { feature: 'loyalty' }),
  validate(loyaltySchema),
  async (req, res) => {
    const result = await adjustCustomerLoyalty(req.shop, req.params.id, {
      ...req.body,
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: result })
  },
)

router.post(
  '/:id/consents',
  shopMember('customers.manage'),
  validate(consentSchema),
  async (req, res) => {
    const result = await recordStudioConsent(req.shop, req.params.id, {
      ...req.body,
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: result })
  },
)

export default router
