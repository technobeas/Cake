import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../../lib/validation.js'
import { requireAuth } from '../../middleware/auth.js'
import { shopMember } from '../../middleware/tenant.js'
import {
  adjustReadyBalance,
  collectReadyBalance,
  completeReadyOrder,
  listReadyOrders,
  requestReadyBalance,
} from './readyService.js'

const router = Router()
router.use(requireAuth)

const collectSchema = z.object({
  method: z.enum(['CASH', 'ONLINE']).default('CASH'),
  note: z.string().trim().max(300).optional(),
})

const completeSchema = z.object({
  note: z.string().trim().max(300).optional(),
})

router.get('/', shopMember('orders.view'), async (req, res) => {
  res.json({ data: { orders: await listReadyOrders(req.shop) } })
})

router.post('/:code/balance', shopMember('payments.verify'), async (req, res) => {
  res.json({ data: await requestReadyBalance(req.shop, req.params.code) })
})

router.post(
  '/:code/collect',
  shopMember('payments.verify'),
  validate(collectSchema),
  async (req, res) => {
    res.json({ data: await collectReadyBalance(req.shop, req.params.code, req.body) })
  },
)

router.post(
  '/:code/adjust-balance',
  shopMember('payments.verify'),
  validate(
    z.object({
      balancePaise: z.coerce.number().int().min(0).max(100_000_000),
      note: z.string().trim().max(300).optional(),
    }),
  ),
  async (req, res) => {
    res.json({ data: await adjustReadyBalance(req.shop, req.params.code, req.body) })
  },
)

router.post(
  '/:code/complete',
  shopMember('orders.update_status'),
  validate(completeSchema),
  async (req, res) => {
    res.json({ data: await completeReadyOrder(req.shop, req.params.code, req.body) })
  },
)

export default router
