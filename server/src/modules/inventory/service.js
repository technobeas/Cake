import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { addDaysISO, dateToISO, isoToDate, todayISO } from '../../lib/dates.js'
import { makeShopSlug } from '../../lib/identifiers.js'

export const INGREDIENT_UNITS = ['G', 'ML', 'PIECE']
export const STOCK_MOVEMENT_TYPES = ['PURCHASE', 'CONSUMPTION', 'WASTAGE', 'ADJUSTMENT']
export const EXPIRING_DAYS = 7

export const UNIT_META = {
  G: { label: 'g', displayUnit: 'kg', displayLabel: 'kg', basePerDisplay: 1000 },
  ML: { label: 'ml', displayUnit: 'L', displayLabel: 'L', basePerDisplay: 1000 },
  PIECE: { label: 'piece', displayUnit: 'piece', displayLabel: 'piece', basePerDisplay: 1 },
}

export const STOCK_STATUS_META = {
  OK: { label: 'In stock', tone: 'success' },
  LOW: { label: 'Low stock', tone: 'warning' },
  OUT: { label: 'Out of stock', tone: 'danger' },
}

export function unitMeta(unit) {
  return UNIT_META[unit] ?? UNIT_META.G
}

export function unitFactor(unit) {
  return unitMeta(unit).basePerDisplay
}

export function displayToBase(unit, value) {
  return Math.round(Number(value || 0) * unitFactor(unit))
}

export function baseToDisplay(unit, value) {
  const converted = Number(value || 0) / unitFactor(unit)
  return Number(converted.toFixed(3))
}

export function stockValuePaise(ingredient) {
  if (!ingredient) return 0
  return Math.round(
    (Number(ingredient.onHand || 0) * Number(ingredient.costPerUnitPaise || 0)) /
      unitFactor(ingredient.unit),
  )
}

export function ingredientCostPaise(ingredient, baseQuantity) {
  if (!ingredient) return 0
  return Math.round(
    (Number(baseQuantity || 0) * Number(ingredient.costPerUnitPaise || 0)) /
      unitFactor(ingredient.unit),
  )
}

export function stockStatus(ingredient) {
  if (Number(ingredient.onHand) <= 0) return 'OUT'
  if (Number(ingredient.reorderLevel) > 0 && Number(ingredient.onHand) <= Number(ingredient.reorderLevel)) {
    return 'LOW'
  }
  return 'OK'
}

export function compareFefo(a, b) {
  const aExpiry = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.POSITIVE_INFINITY
  const bExpiry = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.POSITIVE_INFINITY
  if (aExpiry !== bExpiry) return aExpiry - bExpiry
  const aReceived = a.receivedAt ? new Date(a.receivedAt).getTime() : 0
  const bReceived = b.receivedAt ? new Date(b.receivedAt).getTime() : 0
  if (aReceived !== bReceived) return aReceived - bReceived
  return String(a.id ?? '').localeCompare(String(b.id ?? ''))
}

export function allocateBatches(batches, neededBase) {
  const allocations = []
  let remaining = Math.max(0, Math.round(neededBase))
  const ordered = [...(batches ?? [])]
    .filter((batch) => Number(batch.quantityRemaining) > 0)
    .sort(compareFefo)

  for (const batch of ordered) {
    if (remaining <= 0) break
    const quantity = Math.min(remaining, Number(batch.quantityRemaining))
    if (quantity <= 0) continue
    allocations.push({
      batchId: batch.id,
      quantity,
      totalCostPaise: Number(batch.totalCostPaise || 0),
      quantityReceived: Number(batch.quantityReceived || 0),
      expiresAt: batch.expiresAt ?? null,
    })
    remaining -= quantity
  }

  return { allocations, shortfall: remaining }
}

export function inventorySettings(shop) {
  const raw = shop?.settings?.inventory
  return {
    autoDeductOnPreparation: raw?.autoDeductOnPreparation !== false,
  }
}

export function serializeSupplier(supplier) {
  if (!supplier) return null
  return {
    id: supplier.id,
    name: supplier.name,
    phone: supplier.phone,
    email: supplier.email,
    notes: supplier.notes,
    isActive: supplier.isActive,
    batchCount: supplier._count?.batches ?? undefined,
    createdAt: supplier.createdAt,
    updatedAt: supplier.updatedAt,
  }
}

export function serializeBatch(batch) {
  if (!batch) return null
  return {
    id: batch.id,
    quantityReceivedBase: batch.quantityReceived,
    quantityRemainingBase: batch.quantityRemaining,
    quantityReceived: baseToDisplay(batch.ingredient?.unit ?? batch.unit, batch.quantityReceived),
    quantityRemaining: baseToDisplay(
      batch.ingredient?.unit ?? batch.unit,
      batch.quantityRemaining,
    ),
    totalCostPaise: batch.totalCostPaise,
    costPerDisplayUnitPaise:
      batch.quantityReceived > 0
        ? Math.round(
            (batch.totalCostPaise * unitFactor(batch.ingredient?.unit ?? batch.unit)) /
              batch.quantityReceived,
          )
        : 0,
    expiresAt: batch.expiresAt,
    receivedAt: batch.receivedAt,
    note: batch.note,
    supplier: batch.supplier ? { id: batch.supplier.id, name: batch.supplier.name } : null,
  }
}

export function serializeMovement(movement) {
  if (!movement) return null
  const unit = movement.ingredient?.unit ?? movement.unit ?? 'G'
  return {
    id: movement.id,
    type: movement.type,
    ingredient: movement.ingredient
      ? { id: movement.ingredient.id, name: movement.ingredient.name, unit: movement.ingredient.unit }
      : null,
    quantityBase: movement.quantity,
    quantity: baseToDisplay(unit, movement.quantity),
    unitLabel: unitMeta(unit).label,
    quantityUnitLabel: unitMeta(unit).displayLabel,
    valuePaise: movement.valuePaise,
    reason: movement.reason,
    note: movement.note,
    expiresAt: movement.expiresAt,
    order: movement.order ? { code: movement.order.code } : null,
    supplier: movement.supplier ? { id: movement.supplier.id, name: movement.supplier.name } : null,
    batch: movement.batch
      ? { id: movement.batch.id, expiresAt: movement.batch.expiresAt }
      : null,
    createdBy: movement.createdBy ? { name: movement.createdBy.name } : null,
    createdAt: movement.createdAt,
  }
}

export function serializeIngredient(ingredient, { today = null, expiringBatch = null } = {}) {
  if (!ingredient) return null
  const meta = unitMeta(ingredient.unit)
  const status = stockStatus(ingredient)
  const expiringBase = expiringBatch?.quantity ?? 0

  return {
    id: ingredient.id,
    name: ingredient.name,
    slug: ingredient.slug,
    category: ingredient.category,
    unit: ingredient.unit,
    unitLabel: meta.label,
    displayUnit: meta.displayUnit,
    displayLabel: meta.displayLabel,
    onHandBase: ingredient.onHand,
    onHand: baseToDisplay(ingredient.unit, ingredient.onHand),
    reorderLevelBase: ingredient.reorderLevel,
    reorderLevel: baseToDisplay(ingredient.unit, ingredient.reorderLevel),
    costPerUnitPaise: ingredient.costPerUnitPaise,
    costPerDisplayUnitPaise: ingredient.costPerUnitPaise,
    stockValuePaise: stockValuePaise(ingredient),
    status,
    statusLabel: STOCK_STATUS_META[status].label,
    expiringBase,
    expiring: baseToDisplay(ingredient.unit, expiringBase),
    nextExpiry: expiringBatch?.nextExpiry ?? null,
    isActive: ingredient.isActive,
    notes: ingredient.notes,
    lastMovementAt: ingredient.lastMovementAt ?? null,
    batchCount: ingredient.batchCount ?? undefined,
    today,
    createdAt: ingredient.createdAt,
    updatedAt: ingredient.updatedAt,
  }
}

function uniqueSlug(name) {
  return makeShopSlug(name) || `ingredient-${Date.now().toString(36)}`
}

async function audit(shopId, userId, action, entity, entityId, metadata, ip) {
  await prisma.auditLog.create({
    data: {
      actorUserId: userId,
      shopId,
      action,
      entity,
      entityId,
      metadata,
      ip,
    },
  })
}

export async function listIngredients(shop, query = {}) {
  const today = todayISO(shop.timezone)
  const expiryCutoff = isoToDate(addDaysISO(today, EXPIRING_DAYS))
  const where = {
    shopId: shop.id,
    ...(query.includeInactive ? {} : { isActive: true }),
    ...(query.category ? { category: query.category } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: 'insensitive' } },
            { category: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [ingredients, expiringBatches, movementTotals, categories] = await Promise.all([
    prisma.ingredient.findMany({
      where,
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      take: 500,
      include: { _count: { select: { batches: { where: { quantityRemaining: { gt: 0 } } } } } },
    }),
    prisma.stockBatch.findMany({
      where: {
        shopId: shop.id,
        quantityRemaining: { gt: 0 },
        expiresAt: { not: null, lte: expiryCutoff },
      },
      orderBy: [{ expiresAt: 'asc' }, { receivedAt: 'asc' }],
    }),
    prisma.stockMovement.groupBy({
      by: ['ingredientId'],
      where: { shopId: shop.id },
      _max: { createdAt: true },
    }),
    prisma.ingredient.findMany({
      where: { shopId: shop.id, isActive: true },
      distinct: ['category'],
      select: { category: true },
      orderBy: { category: 'asc' },
    }),
  ])

  const expiringByIngredient = new Map()
  for (const batch of expiringBatches) {
    const current = expiringByIngredient.get(batch.ingredientId) ?? {
      quantity: 0,
      nextExpiry: null,
    }
    current.quantity += batch.quantityRemaining
    if (!current.nextExpiry) current.nextExpiry = dateToISO(batch.expiresAt)
    expiringByIngredient.set(batch.ingredientId, current)
  }

  const lastMovementByIngredient = new Map(
    movementTotals.map((row) => [row.ingredientId, row._max.createdAt]),
  )

  const serialized = ingredients.map((ingredient) => {
    const expiring = expiringByIngredient.get(ingredient.id) ?? null
    return serializeIngredient(
      {
        ...ingredient,
        lastMovementAt: lastMovementByIngredient.get(ingredient.id) ?? null,
        batchCount: ingredient._count?.batches ?? 0,
      },
      { today, expiringBatch: expiring },
    )
  })

  const summary = {
    ingredients: serialized.length,
    lowStock: serialized.filter((row) => row.status === 'LOW').length,
    outOfStock: serialized.filter((row) => row.status === 'OUT').length,
    expiring: serialized.filter((row) => row.expiringBase > 0).length,
    stockValuePaise: serialized.reduce((sum, row) => sum + row.stockValuePaise, 0),
    today,
  }

  return {
    ingredients: serialized,
    summary,
    categories: categories.map((row) => row.category),
    settings: inventorySettings(shop),
  }
}

export async function createIngredient(shop, payload, user, ip) {
  const slug = uniqueSlug(payload.name)
  const existing = await prisma.ingredient.findFirst({
    where: { shopId: shop.id, slug },
    select: { id: true },
  })
  if (existing) {
    throw ApiError.conflict(
      'INGREDIENT_EXISTS',
      'An ingredient with that name already exists in this bakery.',
    )
  }

  const openingBase = payload.openingStock ? displayToBase(payload.unit, payload.openingStock) : 0
  const costPerUnitPaise = payload.costPerUnitPaise ?? 0

  const ingredient = await prisma.$transaction(async (tx) => {
    const created = await tx.ingredient.create({
      data: {
        shopId: shop.id,
        name: payload.name,
        slug,
        category: payload.category || 'General',
        unit: payload.unit,
        reorderLevel: displayToBase(payload.unit, payload.reorderLevel ?? 0),
        costPerUnitPaise,
        onHand: openingBase,
        isActive: payload.isActive ?? true,
        notes: payload.notes || null,
      },
    })

    if (openingBase > 0) {
      const totalCostPaise = ingredientCostPaise(
        { unit: payload.unit, costPerUnitPaise },
        openingBase,
      )
      const batch = await tx.stockBatch.create({
        data: {
          shopId: shop.id,
          ingredientId: created.id,
          quantityReceived: openingBase,
          quantityRemaining: openingBase,
          totalCostPaise,
          note: 'Opening stock',
        },
      })
      await tx.stockMovement.create({
        data: {
          shopId: shop.id,
          ingredientId: created.id,
          batchId: batch.id,
          type: 'ADJUSTMENT',
          quantity: openingBase,
          valuePaise: totalCostPaise,
          reason: 'Opening stock',
          createdByUserId: user?.id ?? null,
        },
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: user?.id ?? null,
        shopId: shop.id,
        action: 'inventory.ingredient_created',
        entity: 'ingredient',
        entityId: created.id,
        metadata: {
          name: created.name,
          unit: created.unit,
          openingBase,
          costPerUnitPaise,
        },
        ip,
      },
    })

    return created
  })

  return serializeIngredient(ingredient, { today: todayISO(shop.timezone) })
}

export async function updateIngredient(shop, ingredientId, payload, user, ip) {
  const existing = await prisma.ingredient.findFirst({
    where: { id: ingredientId, shopId: shop.id },
  })
  if (!existing) {
    throw ApiError.notFound('INGREDIENT_NOT_FOUND', 'That ingredient does not exist.')
  }

  if (payload.unit && payload.unit !== existing.unit) {
    const movementCount = await prisma.stockMovement.count({
      where: { shopId: shop.id, ingredientId: existing.id },
    })
    if (movementCount > 0) {
      throw ApiError.conflict(
        'INGREDIENT_UNIT_LOCKED',
        'The unit cannot change once stock movements exist. Create a new ingredient instead.',
      )
    }
  }

  const unit = payload.unit ?? existing.unit
  const updated = await prisma.ingredient.update({
    where: { id: existing.id },
    data: {
      ...(payload.name !== undefined ? { name: payload.name } : {}),
      ...(payload.category !== undefined ? { category: payload.category || 'General' } : {}),
      ...(payload.unit !== undefined ? { unit: payload.unit } : {}),
      ...(payload.reorderLevel !== undefined
        ? { reorderLevel: displayToBase(unit, payload.reorderLevel) }
        : {}),
      ...(payload.costPerUnitPaise !== undefined
        ? { costPerUnitPaise: payload.costPerUnitPaise }
        : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
      ...(payload.notes !== undefined ? { notes: payload.notes || null } : {}),
    },
  })

  await audit(
    shop.id,
    user?.id,
    'inventory.ingredient_updated',
    'ingredient',
    updated.id,
    { fields: Object.keys(payload) },
    ip,
  )

  return serializeIngredient(updated, { today: todayISO(shop.timezone) })
}

async function decreaseStock(
  tx,
  { shopId, ingredient, quantityBase, type, reason, note, orderId, actorUserId },
) {
  const batches = await tx.stockBatch.findMany({
    where: { shopId, ingredientId: ingredient.id, quantityRemaining: { gt: 0 } },
    orderBy: [{ expiresAt: 'asc' }, { receivedAt: 'asc' }],
  })
  const { allocations, shortfall } = allocateBatches(batches, quantityBase)
  const movements = []
  let valuePaise = 0

  for (const allocation of allocations) {
    const batchValue =
      allocation.quantityReceived > 0
        ? Math.round(
            (allocation.totalCostPaise * allocation.quantity) / allocation.quantityReceived,
          )
        : 0
    valuePaise += batchValue
    await tx.stockBatch.update({
      where: { id: allocation.batchId },
      data: { quantityRemaining: { decrement: allocation.quantity } },
    })
    const movement = await tx.stockMovement.create({
      data: {
        shopId,
        ingredientId: ingredient.id,
        batchId: allocation.batchId,
        orderId: orderId ?? null,
        type,
        quantity: -allocation.quantity,
        valuePaise: batchValue,
        reason: reason || null,
        note: note || null,
        expiresAt: allocation.expiresAt,
        createdByUserId: actorUserId ?? null,
      },
    })
    movements.push(movement)
  }

  if (shortfall > 0) {
    const shortfallValue = ingredientCostPaise(ingredient, shortfall)
    valuePaise += shortfallValue
    const movement = await tx.stockMovement.create({
      data: {
        shopId,
        ingredientId: ingredient.id,
        orderId: orderId ?? null,
        type,
        quantity: -shortfall,
        valuePaise: shortfallValue,
        reason: reason || null,
        note: [note, 'Recorded beyond tracked batches.'].filter(Boolean).join(' '),
        createdByUserId: actorUserId ?? null,
      },
    })
    movements.push(movement)
  }

  await tx.ingredient.update({
    where: { id: ingredient.id },
    data: { onHand: { decrement: quantityBase } },
  })

  return { movements, valuePaise, shortfall }
}

async function increaseStock(
  tx,
  { shopId, ingredient, quantityBase, type, reason, note, totalCostPaise, expiresAt, supplierId, actorUserId },
) {
  const valuePaise =
    totalCostPaise ?? ingredientCostPaise(ingredient, quantityBase)
  const batch = await tx.stockBatch.create({
    data: {
      shopId,
      ingredientId: ingredient.id,
      supplierId: supplierId ?? null,
      quantityReceived: quantityBase,
      quantityRemaining: quantityBase,
      totalCostPaise: valuePaise,
      expiresAt: expiresAt ?? null,
      note: note || reason || null,
    },
  })
  const movement = await tx.stockMovement.create({
    data: {
      shopId,
      ingredientId: ingredient.id,
      batchId: batch.id,
      supplierId: supplierId ?? null,
      type,
      quantity: quantityBase,
      valuePaise,
      reason: reason || null,
      note: note || null,
      expiresAt: expiresAt ?? null,
      createdByUserId: actorUserId ?? null,
    },
  })
  await tx.ingredient.update({
    where: { id: ingredient.id },
    data: { onHand: { increment: quantityBase } },
  })
  return { movements: [movement], valuePaise, shortfall: 0 }
}

export async function recordMovement(shop, ingredientId, payload, user, ip) {
  const ingredient = await prisma.ingredient.findFirst({
    where: { id: ingredientId, shopId: shop.id },
  })
  if (!ingredient) {
    throw ApiError.notFound('INGREDIENT_NOT_FOUND', 'That ingredient does not exist.')
  }
  if (!ingredient.isActive && payload.type !== 'ADJUSTMENT') {
    throw ApiError.conflict(
      'INGREDIENT_INACTIVE',
      'Reactivate this ingredient before recording stock against it.',
    )
  }

  const quantityBase = displayToBase(ingredient.unit, payload.quantity)
  if (payload.type !== 'ADJUSTMENT' && quantityBase <= 0) {
    throw ApiError.badRequest('INVALID_QUANTITY', 'Enter a quantity greater than zero.')
  }

  if (payload.supplierId) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: payload.supplierId, shopId: shop.id },
      select: { id: true },
    })
    if (!supplier) {
      throw ApiError.badRequest('SUPPLIER_NOT_FOUND', 'That supplier does not belong to this bakery.')
    }
  }

  let expiresAt = null
  if (payload.expiresAt) {
    const parsed = isoToDate(payload.expiresAt)
    if (!parsed) {
      throw ApiError.badRequest('INVALID_EXPIRY', 'Use an ISO date for the expiry.')
    }
    expiresAt = parsed
  }

  const result = await prisma.$transaction(async (tx) => {
    if (payload.type === 'ADJUSTMENT' && quantityBase === 0) {
      throw ApiError.badRequest('INVALID_ADJUSTMENT', 'A stock adjustment cannot be zero.')
    }

    let outcome

    if (payload.type === 'PURCHASE') {
      outcome = await increaseStock(tx, {
        shopId: shop.id,
        ingredient,
        quantityBase,
        type: 'PURCHASE',
        reason: payload.reason || 'Stock purchase',
        note: payload.note,
        totalCostPaise: payload.totalCostPaise,
        expiresAt,
        supplierId: payload.supplierId,
        actorUserId: user?.id,
      })

      if (payload.totalCostPaise > 0) {
        const nextCost = Math.round(
          (payload.totalCostPaise * unitFactor(ingredient.unit)) / quantityBase,
        )
        await tx.ingredient.update({
          where: { id: ingredient.id },
          data: { costPerUnitPaise: nextCost },
        })
      }
    } else if (payload.type === 'ADJUSTMENT' && quantityBase > 0) {
      outcome = await increaseStock(tx, {
        shopId: shop.id,
        ingredient,
        quantityBase,
        type: 'ADJUSTMENT',
        reason: payload.reason || 'Stock adjustment',
        note: payload.note,
        totalCostPaise: payload.totalCostPaise,
        expiresAt,
        supplierId: null,
        actorUserId: user?.id,
      })
    } else {
      outcome = await decreaseStock(tx, {
        shopId: shop.id,
        ingredient,
        quantityBase: Math.abs(quantityBase),
        type: payload.type,
        reason: payload.reason,
        note: payload.note,
        actorUserId: user?.id,
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: user?.id ?? null,
        shopId: shop.id,
        action: 'inventory.movement_recorded',
        entity: 'ingredient',
        entityId: ingredient.id,
        metadata: {
          type: payload.type,
          quantityBase,
          valuePaise: outcome.valuePaise,
          supplierId: payload.supplierId ?? null,
        },
        ip,
      },
    })

    const [fresh, movements] = await Promise.all([
      tx.ingredient.findUnique({ where: { id: ingredient.id } }),
      Promise.all(
        outcome.movements.map((movement) =>
          tx.stockMovement.findUnique({
            where: { id: movement.id },
            include: { ingredient: true, supplier: true, order: true, batch: true, createdBy: true },
          }),
        ),
      ),
    ])

    return { ingredient: fresh, movements, shortfall: outcome.shortfall }
  })

  return {
    ingredient: serializeIngredient(result.ingredient, { today: todayISO(shop.timezone) }),
    movements: result.movements.map(serializeMovement),
    shortfall: baseToDisplay(ingredient.unit, result.shortfall),
  }
}

export async function listMovements(shop, query) {
  const where = {
    shopId: shop.id,
    ...(query.ingredientId ? { ingredientId: query.ingredientId } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: isoToDate(query.from) } : {}),
            ...(query.to
              ? { lte: new Date(`${query.to}T23:59:59.999Z`) }
              : {}),
          },
        }
      : {}),
  }

  const [movements, total] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      include: { ingredient: true, supplier: true, order: true, batch: true, createdBy: true },
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.stockMovement.count({ where }),
  ])

  return {
    movements: movements.map(serializeMovement),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  }
}

export async function listSuppliers(shop) {
  const suppliers = await prisma.supplier.findMany({
    where: { shopId: shop.id },
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    include: { _count: { select: { batches: true } } },
  })
  return suppliers.map(serializeSupplier)
}

export async function createSupplier(shop, payload, user, ip) {
  try {
    const supplier = await prisma.supplier.create({
      data: {
        shopId: shop.id,
        name: payload.name,
        phone: payload.phone || null,
        email: payload.email || null,
        notes: payload.notes || null,
        isActive: payload.isActive ?? true,
      },
    })
    await audit(shop.id, user?.id, 'inventory.supplier_created', 'supplier', supplier.id, {
      name: supplier.name,
    }, ip)
    return serializeSupplier(supplier)
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw ApiError.conflict('SUPPLIER_EXISTS', 'A supplier with that name already exists.')
    }
    throw error
  }
}

export async function updateSupplier(shop, supplierId, payload, user, ip) {
  const existing = await prisma.supplier.findFirst({
    where: { id: supplierId, shopId: shop.id },
  })
  if (!existing) {
    throw ApiError.notFound('SUPPLIER_NOT_FOUND', 'That supplier does not exist.')
  }

  try {
    const supplier = await prisma.supplier.update({
      where: { id: existing.id },
      data: {
        ...(payload.name !== undefined ? { name: payload.name } : {}),
        ...(payload.phone !== undefined ? { phone: payload.phone || null } : {}),
        ...(payload.email !== undefined ? { email: payload.email || null } : {}),
        ...(payload.notes !== undefined ? { notes: payload.notes || null } : {}),
        ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
      },
    })
    await audit(shop.id, user?.id, 'inventory.supplier_updated', 'supplier', supplier.id, {
      fields: Object.keys(payload),
    }, ip)
    return serializeSupplier(supplier)
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw ApiError.conflict('SUPPLIER_EXISTS', 'A supplier with that name already exists.')
    }
    throw error
  }
}

/**
 * Deduct the ingredients required by an order when preparation starts.
 * Recipe quantities are per sold item and are multiplied by item quantity.
 * Missing recipes are skipped; orders with no recipe deduction keep
 * `stockDeductedAt` empty so a later recipe can still capture the usage.
 */
export async function consumeOrderIngredients(tx, shop, orderId, actorUserId) {
  const order = await tx.order.findFirst({
    where: { id: orderId, shopId: shop.id },
    include: { items: true },
  })
  if (!order || order.stockDeductedAt) return null

  const productIds = [...new Set(order.items.map((item) => item.productId).filter(Boolean))]
  if (productIds.length === 0) return null

  const recipes = await tx.recipe.findMany({
    where: { shopId: shop.id, productId: { in: productIds }, isActive: true },
    include: { items: { include: { ingredient: true } } },
  })
  if (recipes.length === 0) return null

  const recipeByProduct = new Map(recipes.map((recipe) => [recipe.productId, recipe]))
  const requiredByIngredient = new Map()

  for (const item of order.items) {
    const recipe = recipeByProduct.get(item.productId)
    if (!recipe) continue
    for (const recipeItem of recipe.items) {
      const current = requiredByIngredient.get(recipeItem.ingredientId) ?? {
        ingredient: recipeItem.ingredient,
        quantityBase: 0,
      }
      current.quantityBase += recipeItem.quantity * item.quantity
      requiredByIngredient.set(recipeItem.ingredientId, current)
    }
  }

  if (requiredByIngredient.size === 0) return null

  let valuePaise = 0
  let movementCount = 0
  const shortages = []

  for (const { ingredient, quantityBase } of requiredByIngredient.values()) {
    const outcome = await decreaseStock(tx, {
      shopId: shop.id,
      ingredient,
      quantityBase,
      type: 'CONSUMPTION',
      reason: 'Order preparation',
      orderId: order.id,
      actorUserId,
    })
    valuePaise += outcome.valuePaise
    movementCount += outcome.movements.length
    if (outcome.shortfall > 0) {
      shortages.push({
        ingredientId: ingredient.id,
        name: ingredient.name,
        shortfallBase: outcome.shortfall,
      })
    }
  }

  const deductedAt = new Date()
  await tx.order.update({ where: { id: order.id }, data: { stockDeductedAt: deductedAt } })
  await tx.auditLog.create({
    data: {
      actorUserId: actorUserId ?? null,
      shopId: shop.id,
      action: 'inventory.order_consumed',
      entity: 'order',
      entityId: order.id,
      metadata: {
        orderCode: order.code,
        ingredients: requiredByIngredient.size,
        movements: movementCount,
        valuePaise,
        shortages,
      },
    },
  })

  return {
    deductedAt,
    ingredients: requiredByIngredient.size,
    ingredientIds: [...requiredByIngredient.keys()],
    valuePaise,
    shortages,
  }
}

/**
 * Build kitchen ingredient requirements for a list of orders in service order,
 * allocating the same shop stock across the board so later tickets show a
 * shortage when earlier ones already need the stock.
 */
export function buildOrderIngredientReadiness(orders, recipesByProduct, ingredientsById) {
  const runningStock = new Map(
    [...ingredientsById.entries()].map(([id, ingredient]) => [id, Number(ingredient.onHand)]),
  )
  const readiness = new Map()

  for (const order of orders) {
    const requiredByIngredient = new Map()

    for (const item of order.items ?? []) {
      const recipe = item.productId ? recipesByProduct.get(item.productId) : null
      if (!recipe) continue
      for (const recipeItem of recipe.items ?? []) {
        const current = requiredByIngredient.get(recipeItem.ingredientId) ?? 0
        requiredByIngredient.set(
          recipeItem.ingredientId,
          current + recipeItem.quantity * item.quantity,
        )
      }
    }

    if (requiredByIngredient.size === 0) {
      readiness.set(order.id, { status: 'NO_RECIPE', shortages: 0, lines: [] })
      continue
    }

    const lines = []
    for (const [ingredientId, requiredBase] of requiredByIngredient.entries()) {
      const ingredient = ingredientsById.get(ingredientId)
      if (!ingredient) continue
      const available = runningStock.get(ingredientId) ?? 0
      const sufficient = available >= requiredBase
      runningStock.set(ingredientId, available - requiredBase)
      lines.push({
        ingredientId,
        name: ingredient.name,
        unit: ingredient.unit,
        unitLabel: unitMeta(ingredient.unit).label,
        requiredBase,
        required: baseToDisplay(ingredient.unit, requiredBase),
        availableBase: available,
        available: baseToDisplay(ingredient.unit, available),
        sufficient,
        shortfallBase: sufficient ? 0 : requiredBase - available,
      })
    }

    const shortages = lines.filter((line) => !line.sufficient).length
    readiness.set(order.id, {
      status: shortages > 0 ? 'SHORT' : 'READY',
      shortages,
      lines,
    })
  }

  return readiness
}

export async function getKitchenIngredientReadiness(shopId, orders) {
  const productIds = [
    ...new Set(
      orders.flatMap((order) =>
        (order.items ?? []).map((item) => item.productId).filter(Boolean),
      ),
    ),
  ]
  if (productIds.length === 0) return new Map()

  const recipes = await prisma.recipe.findMany({
    where: { shopId, productId: { in: productIds }, isActive: true },
    include: { items: true },
  })
  if (recipes.length === 0) return new Map()

  const ingredientIds = [
    ...new Set(recipes.flatMap((recipe) => recipe.items.map((item) => item.ingredientId))),
  ]
  const ingredients = await prisma.ingredient.findMany({
    where: { shopId, id: { in: ingredientIds } },
  })

  return buildOrderIngredientReadiness(
    orders,
    new Map(recipes.map((recipe) => [recipe.productId, recipe])),
    new Map(ingredients.map((ingredient) => [ingredient.id, ingredient])),
  )
}
