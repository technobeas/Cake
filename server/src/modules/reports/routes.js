import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../../lib/validation.js'
import { requireAuth } from '../../middleware/auth.js'
import { shopMember } from '../../middleware/tenant.js'
import { buildReport, exportReport, resolveRange } from './service.js'

const router = Router()
router.use(requireAuth)

const reportDateSchema = z
  .string()
  .trim()
  .max(10)
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use an ISO date (YYYY-MM-DD).')

const rangeSchema = z.object({
  from: z.union([reportDateSchema, z.literal('')]).optional(),
  to: z.union([reportDateSchema, z.literal('')]).optional(),
})

const exportSchema = rangeSchema.extend({
  type: z.enum(['daily', 'products', 'customers', 'orders']).default('daily'),
})

router.get('/', shopMember('reports.view'), validate(rangeSchema, 'query'), async (req, res) => {
  const range = resolveRange(req.validatedQuery, req.shop)
  res.json({ data: await buildReport(req.shop, range) })
})

router.get(
  '/export',
  shopMember('reports.view'),
  validate(exportSchema, 'query'),
  async (req, res) => {
    const { csv, type, range } = await exportReport(req.shop, req.validatedQuery)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${req.shop.slug}-${type}-${range.from}-to-${range.to}.csv"`,
    )
    res.send(csv)
  },
)

export default router
