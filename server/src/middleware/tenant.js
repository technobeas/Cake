import { prisma } from '../db/prisma.js'
import { ApiError } from '../lib/apiError.js'
import { assertFeature, getShopEntitlements } from '../lib/entitlements.js'
import { isLocalHost, normalizeHost, subdomainFromHost } from '../lib/domains.js'
import { hasPermission } from '../lib/permissions.js'

const STOREFRONT_STATUSES = ['ACTIVE', 'TRIAL']

export function shopSlugFromRequest(req) {
  return String(req.get('x-shop-slug') ?? req.query.shopSlug ?? '')
    .trim()
    .toLowerCase()
}

/**
 * A configured custom domain wins, then the first label of a subdomain host is
 * matched against `Shop.subdomain`. Local and apex hosts never guess a tenant.
 */
export async function resolveShopByHost(host) {
  const normalized = normalizeHost(host)
  if (isLocalHost(normalized)) return null

  const direct = await prisma.shop.findUnique({ where: { customDomain: normalized } })
  if (direct) return direct

  const subdomain = subdomainFromHost(normalized)
  if (!subdomain) return null
  return prisma.shop.findUnique({ where: { subdomain } })
}

export async function resolvePublicShop(req) {
  const slug = shopSlugFromRequest(req)
  const shop = slug
    ? await prisma.shop.findUnique({ where: { slug } })
    : await resolveShopByHost(req.hostname)

  if (!shop && !slug) {
    throw ApiError.badRequest(
      'SHOP_CONTEXT_REQUIRED',
      'Provide the bakery with the X-Shop-Slug header or a configured shop domain.',
    )
  }
  if (!shop || !STOREFRONT_STATUSES.includes(shop.status)) {
    throw ApiError.notFound('SHOP_NOT_FOUND', 'This bakery storefront is not available.')
  }
  return shop
}

export function publicShop() {
  return async (req, res, next) => {
    try {
      req.shop = await resolvePublicShop(req)
      next()
    } catch (error) {
      next(error)
    }
  }
}

export function shopMember(permission, { feature } = {}) {
  return async (req, res, next) => {
    try {
      if (!req.user) throw ApiError.unauthorized()
      const shop = await resolvePublicShop(req)

      const membership = await prisma.shopUser.findUnique({
        where: { shopId_userId: { shopId: shop.id, userId: req.user.id } },
      })

      if (!membership?.isActive) {
        throw ApiError.forbidden('You are not a member of this bakery.')
      }

      if (permission && !hasPermission(membership, permission)) {
        throw ApiError.forbidden('Your role does not allow this action.')
      }

      if (feature) {
        const entitlements = await getShopEntitlements(shop.id)
        assertFeature(entitlements, feature)
        req.entitlements = entitlements
      }

      req.shop = shop
      req.membership = membership
      next()
    } catch (error) {
      next(error)
    }
  }
}
