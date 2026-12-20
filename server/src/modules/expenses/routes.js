import { Router } from 'express'
import { z } from 'zod'
import { dateOnlySchema, validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'
import {
  createExpense,
  createExpenseCategory,
  ensureExpenseCategories,
  listExpenses,
  profitabilitySummary,
  serializeExpenseCategory,
  updateExpense,
  updateExpenseCategory,
} from './service.js'

const router = Router()

const dateRangeSchema = z.object({
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
})

const listSchema = dateRangeSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  categoryId: z.string().trim().max(64).optional(),
  q: z.string().trim().max(100).optional(),
})

const expenseCreateSchema = z.object({
  categoryId: z.string().trim().min(1).max(64),
  amountPaise: z.coerce.number().int().min(1).max(100_000_000),
  spentOn: dateOnlySchema,
  vendor: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional(),
})

const expenseUpdateSchema = z.object({
  categoryId: z.string().trim().min(1).max(64).optional(),
  amountPaise: z.coerce.number().int().min(1).max(100_000_000).optional(),
  spentOn: dateOnlySchema.optional(),
  vendor: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional(),
})

const categoryCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
})

const categoryUpdateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  isActive: z.boolean().optional(),
})

router.get('/', shopMember('expenses.view'), validate(listSchema, 'query'), async (req, res) => {
  const result = await listExpenses(req.shop, req.validatedQuery)
  res.json({
    data: {
      expenses: result.expenses,
      categories: result.categories,
      range: result.range,
      totals: result.totals,
    },
    meta: result.meta,
  })
})

router.get(
  '/summary',
  shopMember('expenses.view'),
  validate(dateRangeSchema, 'query'),
  async (req, res) => {
    res.json({ data: await profitabilitySummary(req.shop, req.validatedQuery) })
  },
)

router.get('/categories', shopMember('expenses.view'), async (req, res) => {
  const categories = await ensureExpenseCategories(req.shop.id)
  res.json({ data: { categories: categories.map(serializeExpenseCategory) } })
})

router.post(
  '/categories',
  shopMember('expenses.manage'),
  validate(categoryCreateSchema),
  async (req, res) => {
    const category = await createExpenseCategory(req.shop, req.body, req.user, req.ip)
    res.status(201).json({ data: { category } })
  },
)

router.patch(
  '/categories/:categoryId',
  shopMember('expenses.manage'),
  validate(categoryUpdateSchema),
  async (req, res) => {
    const category = await updateExpenseCategory(
      req.shop,
      req.params.categoryId,
      req.body,
      req.user,
      req.ip,
    )
    res.json({ data: { category } })
  },
)

router.post('/', shopMember('expenses.manage'), validate(expenseCreateSchema), async (req, res) => {
  const expense = await createExpense(req.shop, req.body, req.user, req.ip)
  res.status(201).json({ data: { expense } })
})

router.patch(
  '/:id',
  shopMember('expenses.manage'),
  validate(expenseUpdateSchema),
  async (req, res) => {
    const expense = await updateExpense(
      req.shop,
      req.params.id,
      req.body,
      req.user,
      req.ip,
    )
    res.json({ data: { expense } })
  },
)

export default router
