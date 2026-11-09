import { prisma } from '../db/prisma.js'
import { ApiError } from '../lib/apiError.js'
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
  next()
}
