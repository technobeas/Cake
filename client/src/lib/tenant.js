const DEFAULT_SHOP_SLUG = import.meta.env.VITE_SHOP_SLUG || 'the-cake-atelier'
const STORAGE_KEY = 'atelier.shopSlug'
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/

export function normalizeShopSlug(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

function storedShopSlug() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored && SLUG_PATTERN.test(stored) ? stored : ''
  } catch {
    return ''
  }
}

/**
 * Tenant selection follows the URL first, then the last bakery selected on this
 * device. That makes /shop/name shareable while keeping /shop and /admin on the
 * same bakery after a reload or an app restart.
 */
export function shopSlugFromPath(pathname = '', search = '') {
  const path = String(pathname || '')
  const storefront = /^\/shop\/([^/?#]+)/.exec(path)
  if (storefront) {
    const slug = normalizeShopSlug(decodeURIComponent(storefront[1]))
    if (slug && slug !== 'product') return slug
  }

  const admin = /^\/admin\/shop\/([^/?#]+)/.exec(path)
  if (admin) {
    const slug = normalizeShopSlug(decodeURIComponent(admin[1]))
    if (slug) return slug
  }

  try {
    const querySlug = new URLSearchParams(search).get('shop')
    const slug = normalizeShopSlug(querySlug)
    if (slug) return slug
  } catch {
    // ignore malformed query strings
  }

  return ''
}

export function getShopSlug() {
  const fromLocation =
    typeof window !== 'undefined'
      ? shopSlugFromPath(window.location.pathname, window.location.search)
      : ''
  return fromLocation || storedShopSlug() || normalizeShopSlug(DEFAULT_SHOP_SLUG) || DEFAULT_SHOP_SLUG
}

export function setShopSlug(value) {
  const slug = normalizeShopSlug(value)
  if (!slug) return ''
  try {
    localStorage.setItem(STORAGE_KEY, slug)
  } catch {
    // Private modes can block storage; the URL still carries the tenant.
  }
  return slug
}

export function isTenantPath(pathname = '') {
  return Boolean(shopSlugFromPath(pathname))
}

function splitSuffix(path) {
  const index = path.search(/[?#]/)
  if (index === -1) return [path, '']
  return [path.slice(0, index), path.slice(index)]
}

/**
 * Build a storefront URL that keeps the active bakery in the path.
 * Every customer-facing route lives under /shop/:slug so links are shareable
 * and two bakeries can be open in the same browser without mixing state.
 */
export function storefrontPath(path = '/') {
  const slug = getShopSlug()
  const raw = String(path || '/')
  if (/^(?:[a-z]+:)?\/\//i.test(raw) || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('#')) {
    return raw
  }
  if (!slug) return raw

  const [pathname, suffix] = splitSuffix(raw)
  const root = `/shop/${encodeURIComponent(slug)}`
  if (!pathname || pathname === '/') return `${root}${suffix}`
  if (pathname === root || pathname.startsWith(`${root}/`)) return raw
  if (pathname === '/shop') return `${root}/shop${suffix}`
  if (pathname.startsWith('/shop/')) return raw
  return `${root}${pathname.startsWith('/') ? pathname : `/${pathname}`}${suffix}`
}

export function productPath(productSlug) {
  if (!productSlug) return storefrontPath('/shop')
  return `/shop/${encodeURIComponent(getShopSlug())}/product/${encodeURIComponent(productSlug)}`
}

/** Storage keys are tenant-scoped so carts and drafts never cross bakeries. */
export function tenantStorageKey(base) {
  return `${base}:${getShopSlug()}`
}

export { DEFAULT_SHOP_SLUG }
