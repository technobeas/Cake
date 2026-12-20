export const DEFAULT_PREPARATION_HOURS = 72

/** Per-cake notice time in hours, with legacy day values as a fallback. */
export function productPreparationHours(product) {
  const hours = Number(product?.preparationHours)
  if (product?.preparationHours != null && Number.isFinite(hours)) {
    return Math.max(0, Math.round(hours))
  }
  const days = Number(product?.preparationDays)
  if (product?.preparationDays != null && Number.isFinite(days)) {
    return Math.max(0, Math.round(days * 24))
  }
  return 0
}

/** Date-based slots use whole calendar days, rounding hours up. */
export function leadDaysForHours(preparationHours) {
  const hours = Math.max(0, Number(preparationHours) || 0)
  return Math.max(0, Math.ceil(hours / 24))
}

export function maxPreparationHours(products = []) {
  return products.reduce((max, product) => Math.max(max, productPreparationHours(product)), 0)
}

export async function loadCartPreparationHours(client, shopId, productIds = []) {
  const ids = [...new Set((productIds ?? []).filter(Boolean))].slice(0, 100)
  if (ids.length === 0) return 0
  const products = await client.product.findMany({
    where: { shopId, id: { in: ids }, status: 'ACTIVE' },
    select: { preparationHours: true, preparationDays: true },
  })
  return maxPreparationHours(products)
}

/** The longest notice among the cakes already in an order. */
export async function orderPreparationHours(client, orderId) {
  const items = await client.orderItem.findMany({
    where: { orderId, productId: { not: null } },
    select: {
      product: { select: { preparationHours: true, preparationDays: true } },
    },
  })
  return maxPreparationHours(items.map((item) => item.product).filter(Boolean))
}
