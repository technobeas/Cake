import { prisma } from '../db/prisma.js'
import { ApiError } from '../lib/apiError.js'
import { effectivePlatformRole, platformCanManage } from '../lib/platformAccess.js'
import { verifyAccessToken } from '../lib/tokens.js'

export async function requireAuth(req, res, next) {
  try {
    const header = req.get('authorization') ?? ''
    if (!header.startsWith('Bearer ')) throw ApiError.unauthorized()
    const token = header.slice(7).trim()
    if (!token) throw ApiError.unauthorized()

    const payload = verifyAccessToken(token)
    const user = await prisma.user.findUnique({ where: { id: payload.sub } })
    if (!user?.isActive) throw ApiError.unauthorized('This account is not active.')

    req.user = user
    next()
  } catch (error) {
    next(error)
  }
}

export function requirePlatformAdmin(req, res, next) {
  if (!req.user?.isPlatformAdmin) {
    next(ApiError.forbidden('Platform administrator access is required.'))
    return
  }
  req.platformRole = effectivePlatformRole(req.user)
  next()
}

/**
 * `manage` guards mutating platform routes and `owner` guards the platform team
 * itself; read routes stay open to every platform role so support can diagnose
 * a bakery without changing it.
 */
export function requirePlatformRole(scope = 'read') {
  return (req, res, next) => {
    if (!req.user?.isPlatformAdmin) {
      next(ApiError.forbidden('Platform administrator access is required.'))
      return
    }
    const role = effectivePlatformRole(req.user)
    if (scope === 'manage' && !platformCanManage(role)) {
      next(ApiError.forbidden('Your platform role can view shops but not change them.'))
      return
    }
    if (scope === 'owner' && role !== 'OWNER') {
      next(ApiError.forbidden('Only a platform owner can manage the platform team.'))
      return
    }
    req.platformRole = role
    next()
  }
}
