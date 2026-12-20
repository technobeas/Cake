import { Router } from 'express'
import { z } from 'zod'
import { dateOnlySchema, validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'
import { notifyInventoryLevels } from '../notifications/events.js'
import {
  INGREDIENT_UNITS,
  STOCK_MOVEMENT_TYPES,
  createIngredient,
  createSupplier,
  listIngredients,
  listMovements,
  listSuppliers,
  recordMovement,
  updateIngredient,
  updateSupplier,
} from './service.js'

const router = Router()

const ingredientListSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  includeInactive: z.coerce.boolean().optional(),
})

const ingredientCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().max(60).default('General'),
  unit: z.enum(INGREDIENT_UNITS),
  openingStock: z.coerce.number().min(0).max(10_000_000).default(0),
  reorderLevel: z.coerce.number().min(0).max(10_000_000).default(0),
  costPerUnitPaise: z.coerce.number().int().min(0).max(10_000_000).default(0),
  isActive: z.boolean().default(true),
  notes: z.string().trim().max(500).optional(),
})

const ingredientUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  category: z.string().trim().max(60).optional(),
  unit: z.enum(INGREDIENT_UNITS).optional(),
  reorderLevel: z.coerce.number().min(0).max(10_000_000).optional(),
  costPerUnitPaise: z.coerce.number().int().min(0).max(10_000_000).optional(),
  isActive: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
})

const movementSchema = z
  .object({
    type: z.enum(STOCK_MOVEMENT_TYPES),
    quantity: z.coerce.number().min(-10_000_000).max(10_000_000),
    totalCostPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
    expiresAt: dateOnlySchema.optional(),
    supplierId: z.string().trim().max(64).optional(),
    reason: z.string().trim().max(120).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.type === 'ADJUSTMENT') {
      if (value.quantity === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['quantity'],
          message: 'A stock adjustment cannot be zero.',
        })
      }
      return
    }
    if (value.quantity <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'Enter a quantity greater than zero.',
      })
    }
    if (value.type === 'PURCHASE' && value.totalCostPaise === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['totalCostPaise'],
        message: 'Enter the total amount paid for this purchase.',
      })
    }
  })

const movementListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  ingredientId: z.string().trim().max(64).optional(),
  type: z.enum(STOCK_MOVEMENT_TYPES).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
})

const supplierCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(20).optional(),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional(),
  isActive: z.boolean().default(true),
})

const supplierUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional(),
  isActive: z.boolean().optional(),
})

router.get(
  '/',
  shopMember('inventory.view', { feature: 'inventory' }),
  validate(ingredientListSchema, 'query'),
  async (req, res) => {
    const result = await listIngredients(req.shop, req.validatedQuery)
    res.json({ data: result })
  },
)

router.post(
  '/ingredients',
  shopMember('inventory.manage', { feature: 'inventory' }),
  validate(ingredientCreateSchema),
  async (req, res) => {
    const ingredient = await createIngredient(req.shop, req.body, req.user, req.ip)
    await notifyInventoryLevels(req.shop, [ingredient.id]).catch(() => {
    })
    res.status(201).json({ data: { ingredient } })
  },
)

router.patch(
  '/ingredients/:id',
  shopMember('inventory.manage', { feature: 'inventory' }),
  validate(ingredientUpdateSchema),
  async (req, res) => {
    const ingredient = await updateIngredient(
      req.shop,
      req.params.id,
      req.body,
      req.user,
      req.ip,
    )
    res.json({ data: { ingredient } })
  },
)

router.post(
  '/ingredients/:id/movements',
  shopMember('inventory.manage', { feature: 'inventory' }),
  validate(movementSchema),
  async (req, res) => {
    const result = await recordMovement(
      req.shop,
      req.params.id,
      req.body,
      req.user,
      req.ip,
    )
    await notifyInventoryLevels(req.shop, [result.ingredient.id]).catch(() => {
    })
    res.status(201).json({ data: result })
  },
)

router.get(
  '/movements',
  shopMember('inventory.view', { feature: 'inventory' }),
  validate(movementListSchema, 'query'),
  async (req, res) => {
    const result = await listMovements(req.shop, req.validatedQuery)
    res.json({ data: { movements: result.movements }, meta: result.meta })
  },
)

router.get('/suppliers', shopMember('inventory.view', { feature: 'inventory' }), async (req, res) => {
  const suppliers = await listSuppliers(req.shop)
  res.json({ data: { suppliers } })
})

router.post(
  '/suppliers',
  shopMember('inventory.manage', { feature: 'inventory' }),
  validate(supplierCreateSchema),
  async (req, res) => {
    const supplier = await createSupplier(req.shop, req.body, req.user, req.ip)
    res.status(201).json({ data: { supplier } })
  },
)

router.patch(
  '/suppliers/:id',
  shopMember('inventory.manage', { feature: 'inventory' }),
  validate(supplierUpdateSchema),
  async (req, res) => {
    const supplier = await updateSupplier(
      req.shop,
      req.params.id,
      req.body,
      req.user,
      req.ip,
    )
    res.json({ data: { supplier } })
  },
)

export default router
