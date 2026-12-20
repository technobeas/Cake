import { readJSON, writeJSON, removeKey } from '../../design-system/utilities/storage'

/**
 * The storefront is deliberately useful before the API is. Render's free tier
 * puts the API to sleep, so the last successful shop, menu and content snapshot
 * is kept on the device and hydrated instantly on the next visit. Only public
 * catalogue data lives here: no customer, cart or order details.
 */
const CACHE_VERSION = 2
const CACHE_PREFIX = 'atelier.catalogCache.v2'
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
export const FRESH_FOR_MS = 6 * 60 * 60 * 1000

function cacheKey(shopSlug) {
  return `${CACHE_PREFIX}:${shopSlug || 'default'}`
}

export function readCatalogCache(shopSlug) {
  const snapshot = readJSON(cacheKey(shopSlug), null)
  if (!snapshot || snapshot.version !== CACHE_VERSION || !snapshot.shop) return null
  if (!Number.isFinite(snapshot.savedAt)) return null
  if (Date.now() - snapshot.savedAt > MAX_AGE_MS) {
    removeKey(cacheKey(shopSlug))
    return null
  }

  return {
    ...snapshot,
    ageMs: Date.now() - snapshot.savedAt,
    isFresh: Date.now() - snapshot.savedAt < FRESH_FOR_MS,
  }
}

export function writeCatalogCache(shopSlug, { shop, categories, products }) {
  if (!shop) return false
  return writeJSON(cacheKey(shopSlug), {
    version: CACHE_VERSION,
    shopSlug,
    savedAt: Date.now(),
    shop,
    categories: Array.isArray(categories) ? categories : [],
    products: Array.isArray(products) ? products : [],
  })
}

export function clearCatalogCache(shopSlug) {
  removeKey(cacheKey(shopSlug))
}

/** A returning customer is one whose browser already has this shop saved. */
export function hasVisitedStorefront(shopSlug) {
  return Boolean(readCatalogCache(shopSlug))
}
