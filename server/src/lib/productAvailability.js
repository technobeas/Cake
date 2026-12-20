import { dateToISO } from './dates.js'

function todayISO(day) {
  return day ?? new Date().toISOString().slice(0, 10)
}

/**
 * A cake can be sold when it is published, not marked sold out and today falls
 * inside its seasonal window. Both ends of the window are inclusive.
 */
export function isProductAvailable(product, today = null) {
  if (!product) return false
  if (product.status && product.status !== 'ACTIVE') return false
  if (product.isAvailable === false) return false
  return isProductInSeason(product, todayISO(today))
}

/** Seasonal window only — ignores the publish status and the sold-out flag. */
export function isProductInSeason(product, today) {
  const from = dateToISO(product.availableFrom)
  const until = dateToISO(product.availableUntil)
  if (from && today < from) return false
  if (until && today > until) return false
  return true
}

export function productAvailability(product, today = null) {
  const day = todayISO(today)
  return {
    isAvailable: product.isAvailable !== false,
    isSellable: isProductAvailable(product, day),
    inSeason: isProductInSeason(product, day),
    availableFrom: dateToISO(product.availableFrom),
    availableUntil: dateToISO(product.availableUntil),
    seasonal: Boolean(product.availableFrom || product.availableUntil),
  }
}

/**
 * Lowest and highest unit price the option matrix can produce. Required single
 * choices contribute one value each; multi-select add-ons contribute zero or
 * their positive deltas.
 */
export function priceRangePaise(product) {
  let min = product.basePricePaise
  let max = product.basePricePaise
  for (const option of product.options ?? []) {
    const deltas = (option.values ?? []).map((value) => value.priceDeltaPaise ?? 0)
    if (deltas.length === 0) continue
    if (option.type === 'SINGLE') {
      if (option.isRequired) min += Math.min(...deltas)
      max += Math.max(0, Math.max(...deltas))
    } else {
      max += deltas.filter((delta) => delta > 0).reduce((sum, delta) => sum + delta, 0)
    }
  }
  return { minPaise: min, maxPaise: max }
}
