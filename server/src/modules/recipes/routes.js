import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'
import { clearRecipe, getRecipe, listRecipes, saveRecipe } from './service.js'

const router = Router()

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(100).optional(),
})

const saveSchema = z.object({
  items: z
    .array(
      z.object({
        ingredientId: z.string().trim().min(1).max(64),
        quantity: z.coerce.number().positive().max(1_000_000),
        note: z.string().trim().max(120).optional(),
      }),
    )
    .min(1)
    .max(40),
  notes: z.string().trim().max(500).optional(),
})

router.get('/', shopMember('recipes.view'), validate(listSchema, 'query'), async (req, res) => {
  const result = await listRecipes(req.shop, req.validatedQuery)
  res.json({ data: { rows: result.rows, summary: result.summary }, meta: result.meta })
})

router.get('/:productId', shopMember('recipes.view'), async (req, res) => {
  const result = await getRecipe(req.shop, req.params.productId)
  res.json({ data: result })
})

router.put(
  '/:productId',
  shopMember('recipes.manage'),
  validate(saveSchema),
  async (req, res) => {
    const result = await saveRecipe(
      req.shop,
      req.params.productId,
      req.body,
      req.user,
      req.ip,
    )
    res.status(201).json({ data: result })
  },
)

router.delete('/:productId', shopMember('recipes.manage'), async (req, res) => {
  const result = await clearRecipe(req.shop, req.params.productId, req.user, req.ip)
  res.json({ data: result })
})

export default router
