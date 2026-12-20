import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { baseToDisplay, displayToBase, unitFactor, unitMeta } from '../inventory/service.js'

const productInclude = {
  category: { select: { id: true, name: true, slug: true } },
  recipes: {
    orderBy: { version: 'desc' },
    include: { items: { include: { ingredient: true } } },
  },
}

export function recipeCostPaise(recipe) {
  if (!recipe?.items?.length) return 0
  const exact = recipe.items.reduce((sum, item) => {
    if (!item.ingredient) return sum
    return (
      sum +
      (Number(item.quantity) * Number(item.ingredient.costPerUnitPaise || 0)) /
        unitFactor(item.ingredient.unit)
    )
  }, 0)
  return Math.round(exact)
}

export function serializeRecipeItem(item) {
  const ingredient = item.ingredient
  const meta = unitMeta(ingredient.unit)
  const lineCostPaise = Math.round(
    (Number(item.quantity) * Number(ingredient.costPerUnitPaise || 0)) /
      unitFactor(ingredient.unit),
  )
  const availableBase = Number(ingredient.onHand || 0)

  return {
    id: item.id,
    ingredientId: ingredient.id,
    name: ingredient.name,
    category: ingredient.category,
    unit: ingredient.unit,
    unitLabel: meta.label,
    displayUnit: meta.displayUnit,
    quantityBase: item.quantity,
    quantity: baseToDisplay(ingredient.unit, item.quantity),
    available: baseToDisplay(ingredient.unit, availableBase),
    costPerUnitPaise: ingredient.costPerUnitPaise,
    lineCostPaise,
    sufficient: availableBase >= item.quantity,
    isActive: ingredient.isActive,
    note: item.note,
  }
}

export function serializeRecipe(recipe, product) {
  if (!recipe) return null
  const items = (recipe.items ?? []).map(serializeRecipeItem)
  const costPaise = recipeCostPaise(recipe)
  const pricePaise = Number(product?.basePricePaise ?? 0)
  const marginPaise = pricePaise - costPaise
  const shortages = items.filter((item) => !item.sufficient).length

  return {
    id: recipe.id,
    version: recipe.version,
    isActive: recipe.isActive,
    notes: recipe.notes,
    createdAt: recipe.createdAt,
    updatedAt: recipe.updatedAt,
    items,
    itemCount: items.length,
    costPaise,
    pricePaise,
    marginPaise,
    marginPercent: pricePaise > 0 ? Math.round((marginPaise / pricePaise) * 100) : 0,
    foodCostPercent: pricePaise > 0 ? Math.round((costPaise / pricePaise) * 100) : 0,
    availability: items.length === 0 ? 'NO_RECIPE' : shortages > 0 ? 'SHORT' : 'READY',
    shortages,
  }
}

function serializeProductRecipes(product) {
  const versions = product.recipes ?? []
  const active = versions.find((recipe) => recipe.isActive) ?? null

  return {
    product: {
      id: product.id,
      name: product.name,
      slug: product.slug,
      status: product.status,
      basePricePaise: product.basePricePaise,
      category: product.category ? { name: product.category.name } : null,
    },
    recipe: serializeRecipe(active, product),
    history: versions.map((recipe) => ({
      id: recipe.id,
      version: recipe.version,
      isActive: recipe.isActive,
      itemCount: recipe.items?.length ?? 0,
      costPaise: recipeCostPaise(recipe),
      createdAt: recipe.createdAt,
    })),
  }
}

export async function listRecipes(shop, query) {
  const where = {
    shopId: shop.id,
    status: { not: 'ARCHIVED' },
    ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
  }

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: productInclude,
      orderBy: [{ name: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.product.count({ where }),
  ])

  const rows = products.map(serializeProductRecipes)
  const summary = {
    products: total,
    withRecipe: rows.filter((row) => row.recipe).length,
    missingRecipe: rows.filter((row) => !row.recipe).length,
    belowCost: rows.filter((row) => row.recipe && row.recipe.marginPaise < 0).length,
    shortStock: rows.filter((row) => row.recipe?.availability === 'SHORT').length,
  }

  return {
    rows,
    summary,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  }
}

export async function getRecipe(shop, productId) {
  const product = await prisma.product.findFirst({
    where: { id: productId, shopId: shop.id },
    include: productInclude,
  })
  if (!product) {
    throw ApiError.notFound('PRODUCT_NOT_FOUND', 'That cake does not exist.')
  }
  return serializeProductRecipes(product)
}

export async function saveRecipe(shop, productId, payload, user, ip) {
  const product = await prisma.product.findFirst({
    where: { id: productId, shopId: shop.id },
    select: { id: true, name: true },
  })
  if (!product) {
    throw ApiError.notFound('PRODUCT_NOT_FOUND', 'That cake does not exist.')
  }

  const ingredientIds = [...new Set(payload.items.map((item) => item.ingredientId))]
  if (ingredientIds.length !== payload.items.length) {
    throw ApiError.badRequest(
      'DUPLICATE_INGREDIENT',
      'Each ingredient can appear only once in a recipe.',
    )
  }

  const ingredients = await prisma.ingredient.findMany({
    where: { shopId: shop.id, id: { in: ingredientIds } },
  })
  if (ingredients.length !== ingredientIds.length) {
    throw ApiError.badRequest(
      'INGREDIENT_NOT_FOUND',
      'One of the ingredients is not part of this bakery.',
    )
  }

  const ingredientById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]))
  const items = payload.items.map((item) => {
    const ingredient = ingredientById.get(item.ingredientId)
    const quantity = displayToBase(ingredient.unit, item.quantity)
    if (quantity <= 0) {
      throw ApiError.badRequest(
        'INVALID_RECIPE_QUANTITY',
        `Enter a quantity greater than zero for ${ingredient.name}.`,
      )
    }
    return {
      ingredientId: ingredient.id,
      quantity,
      note: item.note || null,
    }
  })

  const saved = await prisma.$transaction(
    async (tx) => {
      const latest = await tx.recipe.findFirst({
        where: { shopId: shop.id, productId: product.id },
        orderBy: { version: 'desc' },
      })
      const version = (latest?.version ?? 0) + 1

      await tx.recipe.updateMany({
        where: { shopId: shop.id, productId: product.id, isActive: true },
        data: { isActive: false },
      })

      const recipe = await tx.recipe.create({
        data: {
          shopId: shop.id,
          productId: product.id,
          version,
          isActive: true,
          notes: payload.notes || null,
          items: { create: items },
        },
      })

      await tx.auditLog.create({
        data: {
          actorUserId: user?.id ?? null,
          shopId: shop.id,
          action: 'recipes.version_created',
          entity: 'recipe',
          entityId: recipe.id,
          metadata: {
            productId: product.id,
            productName: product.name,
            version,
            itemCount: items.length,
          },
          ip,
        },
      })

      return recipe
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5000, timeout: 10000 },
  )

  if (!saved) throw ApiError.conflict('RECIPE_NOT_SAVED', 'The recipe could not be saved.')
  return getRecipe(shop, product.id)
}

export async function clearRecipe(shop, productId, user, ip) {
  const product = await prisma.product.findFirst({
    where: { id: productId, shopId: shop.id },
    select: { id: true, name: true },
  })
  if (!product) {
    throw ApiError.notFound('PRODUCT_NOT_FOUND', 'That cake does not exist.')
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.recipe.updateMany({
      where: { shopId: shop.id, productId: product.id, isActive: true },
      data: { isActive: false },
    })

    if (result.count > 0) {
      await tx.auditLog.create({
        data: {
          actorUserId: user?.id ?? null,
          shopId: shop.id,
          action: 'recipes.cleared',
          entity: 'product',
          entityId: product.id,
          metadata: { productName: product.name, versions: result.count },
          ip,
        },
      })
    }

    return result
  })

  return {
    ...(await getRecipe(shop, product.id)),
    cleared: updated.count,
  }
}
