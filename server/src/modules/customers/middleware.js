import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { verifyAccessToken } from '../../lib/tokens.js'

async function userFromRequest(req) {
  const header = req.get('authorization') ?? ''
  if (!header.startsWith('Bearer ')) return null
  const token = header.slice(7).trim()
  if (!token) return null

  const payload = verifyAccessToken(token)
  const user = await prisma.user.findUnique({ where: { id: payload.sub } })
  if (!user?.isActive) throw ApiError.unauthorized('This account is not active.')
  return user
}

/**
 * Resolves the shop-scoped customer profile when a valid customer access token
 * is present. Anonymous checkout continues untouched.
 */
export async function attachCustomer(req, res, next) {
  try {
    const user = await userFromRequest(req)
    if (!user) return next()

    req.user = user
    const customer = await prisma.customerProfile.findUnique({
      where: { shopId_userId: { shopId: req.shop.id, userId: user.id } },
    })
    if (customer && !customer.deletionRequestedAt) req.customer = customer
    next()
  } catch (error) {
    next(error)
  }
}

export function requireCustomerAccount(req, res, next) {
  if (!req.user || !req.customer) {
    next(new ApiError(401, 'ACCOUNT_REQUIRED', 'Sign in with Google to continue.'))
    return
  }
  next()
}

export async function resolveCustomer(req, res, next) {
  try {
    const customer = await prisma.customerProfile.findUnique({
      where: { shopId_userId: { shopId: req.shop.id, userId: req.user.id } },
    })
    if (!customer) {
      throw ApiError.forbidden(
        'CUSTOMER_ACCOUNT_REQUIRED',
        'Sign in with Google to continue.',
      )
    }
    if (customer.deletionRequestedAt) {
      throw ApiError.forbidden(
        'ACCOUNT_PENDING_DELETION',
        'This account is scheduled for deletion. Contact the studio to restore it.',
      )
    }
    req.customer = customer
    next()
  } catch (error) {
    next(error)
  }
}
