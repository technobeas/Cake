import { ApiError } from '../lib/apiError.js'
import { assertFeature, getShopEntitlements } from '../lib/entitlements.js'

/**
 * Requires a resolved tenant (`req.shop` from publicShop or shopMember) and the
 * plan feature. The resolved entitlements are cached on the request so later
 * handlers in the same request do not query the subscription again.
 */
export function requireFeature(feature, message) {
  return async (req, res, next) => {
    try {
      if (!req.shop) throw ApiError.badRequest('SHOP_CONTEXT_REQUIRED', 'Resolve the bakery first.')
      const entitlements =
        req.entitlements ?? (await getShopEntitlements(req.shop.id))
      assertFeature(entitlements, feature, message)
      req.entitlements = entitlements
      next()
    } catch (error) {
      next(error)
    }
  }
}
