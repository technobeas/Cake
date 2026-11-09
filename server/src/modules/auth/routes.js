import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { verifyPassword } from '../../lib/password.js'
import { serializeUser } from '../../lib/serializers.js'
import {
  clearRefreshCookie,
  createRefreshToken,
  hashRefreshToken,
  refreshTokenExpiry,
  setRefreshCookie,
  signAccessToken,
} from '../../lib/tokens.js'
import { validate } from '../../lib/validation.js'
import { requireAuth } from '../../middleware/auth.js'

const router = Router()

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
    },
  },
})

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
})

async function issueSession(user, res) {
  await prisma.refreshToken.deleteMany({
    where: {
      userId: user.id,
      OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }],
    },
  })

  const refreshToken = createRefreshToken()
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: refreshTokenExpiry(),
    },
  })
  setRefreshCookie(res, refreshToken)
  return signAccessToken(user)
}

router.post('/login', loginLimiter, validate(loginSchema), async (req, res) => {
  const { email, password } = req.body
  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      memberships: {
        where: { isActive: true },
        include: { shop: true },
      },
    },
  })

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw ApiError.unauthorized('The email or password is incorrect.')
  }
  if (!user.isActive) throw ApiError.forbidden('This account has been deactivated.')

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
  const accessToken = await issueSession(user, res)

  res.json({
    data: {
      user: serializeUser(user),
      accessToken,
    },
  })
})

router.post('/refresh', async (req, res) => {
  const token = req.cookies?.atelier_refresh
  if (!token) throw ApiError.unauthorized('No refresh session was found.')

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(token) },
    include: { user: true },
  })

  if (!stored || stored.revokedAt || stored.expiresAt <= new Date() || !stored.user.isActive) {
    clearRefreshCookie(res)
    throw ApiError.unauthorized('Your session has expired. Please sign in again.')
  }

  const nextToken = createRefreshToken()
  const rotated = await prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    if (revoked.count !== 1) return null

    await tx.refreshToken.create({
      data: {
        userId: stored.userId,
        tokenHash: hashRefreshToken(nextToken),
        expiresAt: refreshTokenExpiry(),
      },
    })
    return nextToken
  })

  if (!rotated) {
    clearRefreshCookie(res)
    throw ApiError.unauthorized('Your session has already been refreshed. Please sign in again.')
  }

  setRefreshCookie(res, nextToken)
  res.json({ data: { accessToken: signAccessToken(stored.user) } })
})

router.post('/logout', async (req, res) => {
  const token = req.cookies?.atelier_refresh
  if (token) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashRefreshToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    })
  }
  clearRefreshCookie(res)
  res.status(204).end()
})

router.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: {
      memberships: {
        where: { isActive: true },
        include: { shop: true },
      },
    },
  })
  res.json({ data: { user: serializeUser(user) } })
})

export default router
