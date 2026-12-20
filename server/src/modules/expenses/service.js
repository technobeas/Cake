import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { isoToDate, todayISO, dateToISO } from '../../lib/dates.js'
import { makeShopSlug } from '../../lib/identifiers.js'

export const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Rent', slug: 'rent' },
  { name: 'Ingredients', slug: 'ingredients' },
  { name: 'Packaging', slug: 'packaging' },
  { name: 'Electricity & gas', slug: 'electricity-gas' },
  { name: 'Delivery', slug: 'delivery' },
  { name: 'Equipment', slug: 'equipment' },
  { name: 'Marketing', slug: 'marketing' },
  { name: 'Miscellaneous', slug: 'miscellaneous' },
]

export async function ensureExpenseCategories(shopId, client = prisma) {
  await client.expenseCategory.createMany({
    data: DEFAULT_EXPENSE_CATEGORIES.map((category, index) => ({
      shopId,
      name: category.name,
      slug: category.slug,
      position: index,
    })),
    skipDuplicates: true,
  })

  return client.expenseCategory.findMany({
    where: { shopId },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
  })
}

export function serializeExpenseCategory(category) {
  if (!category) return null
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    isActive: category.isActive,
    position: category.position,
  }
}

export function serializeExpense(expense) {
  if (!expense) return null
  return {
    id: expense.id,
    categoryId: expense.categoryId,
    category: expense.category
      ? { id: expense.category.id, name: expense.category.name, slug: expense.category.slug }
      : null,
    amountPaise: expense.amountPaise,
    spentOn: dateToISO(expense.spentOn),
    vendor: expense.vendor,
    note: expense.note,
    createdBy: expense.createdBy ? { name: expense.createdBy.name } : null,
    createdAt: expense.createdAt,
    updatedAt: expense.updatedAt,
  }
}

export function monthRangeISO(shop, today = todayISO(shop.timezone)) {
  return { from: `${today.slice(0, 7)}-01`, to: today }
}

function rangeWhere(shop, query) {
  const range = monthRangeISO(shop)
  const from = query.from ?? range.from
  const to = query.to ?? range.to
  return {
    from,
    to,
    where: {
      shopId: shop.id,
      spentOn: { gte: isoToDate(from), lte: isoToDate(to) },
    },
  }
}

export async function listExpenses(shop, query) {
  const categories = await ensureExpenseCategories(shop.id)
  const { from, to, where } = rangeWhere(shop, query)
  const filtered = {
    ...where,
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.q
      ? {
          OR: [
            { vendor: { contains: query.q, mode: 'insensitive' } },
            { note: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [expenses, total, aggregate, byCategory] = await Promise.all([
    prisma.expense.findMany({
      where: filtered,
      include: { category: true, createdBy: { select: { name: true } } },
      orderBy: [{ spentOn: 'desc' }, { createdAt: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.expense.count({ where: filtered }),
    prisma.expense.aggregate({ where: filtered, _sum: { amountPaise: true } }),
    prisma.expense.groupBy({
      by: ['categoryId'],
      where: filtered,
      _sum: { amountPaise: true },
    }),
  ])

  const categoryNameById = new Map(categories.map((category) => [category.id, category.name]))

  return {
    expenses: expenses.map(serializeExpense),
    categories: categories.filter((category) => category.isActive).map(serializeExpenseCategory),
    range: { from, to },
    totals: {
      amountPaise: aggregate._sum.amountPaise ?? 0,
      count: total,
      byCategory: byCategory
        .map((row) => ({
          categoryId: row.categoryId,
          name: categoryNameById.get(row.categoryId) ?? 'Uncategorised',
          amountPaise: row._sum.amountPaise ?? 0,
        }))
        .sort((a, b) => b.amountPaise - a.amountPaise),
    },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  }
}

export async function profitabilitySummary(shop, query = {}) {
  const { from, to } = rangeWhere(shop, query)
  const start = isoToDate(from)
  const end = new Date(`${to}T23:59:59.999Z`)
  const categories = await ensureExpenseCategories(shop.id)

  const [orders, expenses, consumption, wastage] = await Promise.all([
    prisma.order.aggregate({
      where: {
        shopId: shop.id,
        placedAt: { gte: start, lte: end },
        status: { notIn: ['CANCELLED', 'REFUNDED'] },
      },
      _sum: { totalPaise: true, discountPaise: true, deliveryFeePaise: true },
      _count: { _all: true },
    }),
    prisma.expense.groupBy({
      by: ['categoryId'],
      where: {
        shopId: shop.id,
        spentOn: { gte: isoToDate(from), lte: isoToDate(to) },
      },
      _sum: { amountPaise: true },
    }),
    prisma.stockMovement.aggregate({
      where: {
        shopId: shop.id,
        type: 'CONSUMPTION',
        createdAt: { gte: start, lte: end },
      },
      _sum: { valuePaise: true },
    }),
    prisma.stockMovement.aggregate({
      where: {
        shopId: shop.id,
        type: 'WASTAGE',
        createdAt: { gte: start, lte: end },
      },
      _sum: { valuePaise: true },
    }),
  ])

  const categoryNameById = new Map(categories.map((category) => [category.id, category.name]))
  const expenseBreakdown = expenses
    .map((row) => ({
      categoryId: row.categoryId,
      name: categoryNameById.get(row.categoryId) ?? 'Uncategorised',
      amountPaise: row._sum.amountPaise ?? 0,
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise)

  const salesPaise = orders._sum.totalPaise ?? 0
  const expensesPaise = expenseBreakdown.reduce((sum, row) => sum + row.amountPaise, 0)
  const ingredientCostPaise = consumption._sum.valuePaise ?? 0
  const wastageCostPaise = wastage._sum.valuePaise ?? 0
  const estimatedProfitPaise = salesPaise - ingredientCostPaise - wastageCostPaise - expensesPaise

  return {
    range: { from, to },
    salesPaise,
    orderCount: orders._count._all ?? 0,
    discountsPaise: orders._sum.discountPaise ?? 0,
    deliveryFeePaise: orders._sum.deliveryFeePaise ?? 0,
    ingredientCostPaise,
    wastageCostPaise,
    expensesPaise,
    expenseBreakdown,
    estimatedProfitPaise,
    marginPercent: salesPaise > 0 ? Math.round((estimatedProfitPaise / salesPaise) * 100) : 0,
    note:
      'Estimated operating profit. Ingredient cost uses recorded stock consumption at the latest purchase price and is not an audited accounting figure.',
  }
}

export async function createExpense(shop, payload, user, ip) {
  await ensureExpenseCategories(shop.id)
  const category = await prisma.expenseCategory.findFirst({
    where: { id: payload.categoryId, shopId: shop.id },
  })
  if (!category) {
    throw ApiError.badRequest('EXPENSE_CATEGORY_NOT_FOUND', 'Choose a valid expense category.')
  }

  const spentOn = isoToDate(payload.spentOn)
  if (!spentOn) {
    throw ApiError.badRequest('INVALID_EXPENSE_DATE', 'Use an ISO date for the expense.')
  }

  const expense = await prisma.$transaction(async (tx) => {
    const created = await tx.expense.create({
      data: {
        shopId: shop.id,
        categoryId: category.id,
        amountPaise: payload.amountPaise,
        spentOn,
        vendor: payload.vendor || null,
        note: payload.note || null,
        createdByUserId: user?.id ?? null,
      },
      include: { category: true, createdBy: { select: { name: true } } },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: user?.id ?? null,
        shopId: shop.id,
        action: 'expenses.created',
        entity: 'expense',
        entityId: created.id,
        metadata: {
          amountPaise: created.amountPaise,
          category: category.name,
          spentOn: payload.spentOn,
        },
        ip,
      },
    })

    return created
  })

  return serializeExpense(expense)
}

export async function updateExpense(shop, expenseId, payload, user, ip) {
  const existing = await prisma.expense.findFirst({
    where: { id: expenseId, shopId: shop.id },
  })
  if (!existing) {
    throw ApiError.notFound('EXPENSE_NOT_FOUND', 'That expense does not exist.')
  }

  if (payload.categoryId) {
    const category = await prisma.expenseCategory.findFirst({
      where: { id: payload.categoryId, shopId: shop.id },
    })
    if (!category) {
      throw ApiError.badRequest('EXPENSE_CATEGORY_NOT_FOUND', 'Choose a valid expense category.')
    }
  }

  let spentOn
  if (payload.spentOn) {
    spentOn = isoToDate(payload.spentOn)
    if (!spentOn) {
      throw ApiError.badRequest('INVALID_EXPENSE_DATE', 'Use an ISO date for the expense.')
    }
  }

  const expense = await prisma.$transaction(async (tx) => {
    const updated = await tx.expense.update({
      where: { id: existing.id },
      data: {
        ...(payload.categoryId !== undefined ? { categoryId: payload.categoryId } : {}),
        ...(payload.amountPaise !== undefined ? { amountPaise: payload.amountPaise } : {}),
        ...(spentOn ? { spentOn } : {}),
        ...(payload.vendor !== undefined ? { vendor: payload.vendor || null } : {}),
        ...(payload.note !== undefined ? { note: payload.note || null } : {}),
      },
      include: { category: true, createdBy: { select: { name: true } } },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: user?.id ?? null,
        shopId: shop.id,
        action: 'expenses.updated',
        entity: 'expense',
        entityId: updated.id,
        metadata: { fields: Object.keys(payload) },
        ip,
      },
    })

    return updated
  })

  return serializeExpense(expense)
}

export async function createExpenseCategory(shop, payload, user, ip) {
  const slug = makeShopSlug(payload.name)
  if (!slug) {
    throw ApiError.badRequest('INVALID_CATEGORY_NAME', 'Give the category a clearer name.')
  }

  const existing = await prisma.expenseCategory.findFirst({
    where: { shopId: shop.id, slug },
  })
  if (existing) {
    throw ApiError.conflict('EXPENSE_CATEGORY_EXISTS', 'That expense category already exists.')
  }

  const count = await prisma.expenseCategory.count({ where: { shopId: shop.id } })
  const category = await prisma.$transaction(async (tx) => {
    const created = await tx.expenseCategory.create({
      data: { shopId: shop.id, name: payload.name, slug, position: count },
    })
    await tx.auditLog.create({
      data: {
        actorUserId: user?.id ?? null,
        shopId: shop.id,
        action: 'expenses.category_created',
        entity: 'expense_category',
        entityId: created.id,
        metadata: { name: created.name },
        ip,
      },
    })
    return created
  })

  return serializeExpenseCategory(category)
}

export async function updateExpenseCategory(shop, categoryId, payload, user, ip) {
  const existing = await prisma.expenseCategory.findFirst({
    where: { id: categoryId, shopId: shop.id },
  })
  if (!existing) {
    throw ApiError.notFound('EXPENSE_CATEGORY_NOT_FOUND', 'That category does not exist.')
  }

  const category = await prisma.$transaction(async (tx) => {
    const updated = await tx.expenseCategory.update({
      where: { id: existing.id },
      data: {
        ...(payload.name !== undefined ? { name: payload.name } : {}),
        ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
      },
    })
    await tx.auditLog.create({
      data: {
        actorUserId: user?.id ?? null,
        shopId: shop.id,
        action: 'expenses.category_updated',
        entity: 'expense_category',
        entityId: updated.id,
        metadata: { fields: Object.keys(payload) },
        ip,
      },
    })
    return updated
  })

  return serializeExpenseCategory(category)
}
