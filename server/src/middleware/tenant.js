import { prisma } from '../db/prisma.js'
import { ApiError } from '../lib/apiError.js'
import { hasPermission } from '../lib/permissions.js'

const STOREFRONT_STATUSES = ['ACTIVE', 'TRIAL']

export function shopSlugFromRequest(req) {
  return String(req.get('x-shop-slug') ?? req.query.shopSlug ?? '')
    .trim()
    .toLowerCase()
}

export async function resolvePublicShop(req) {
  const slug = shopSlugFromRequest(req)
  if (!slug) {
    throw ApiError.badRequest(
      'SHOP_CONTEXT_REQUIRED',
      'Provide the bakery with the X-Shop-Slug header.',
    )
  }

  const shop = await prisma.shop.findUnique({ where: { slug } })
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

export function shopMember(permission) {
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

      req.shop = shop
      req.membership = membership
      next()
    } catch (error) {
      next(error)
    }
  }
}
