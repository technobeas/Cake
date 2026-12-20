import crypto from 'node:crypto'
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { env } from '../../config/env.js'
import { ApiError } from '../../lib/apiError.js'
import { hashPassword, verifyPassword } from '../../lib/password.js'
import { serializeUser } from '../../lib/serializers.js'
import {
  clearRefreshCookie,
  createRefreshToken,
  hashRefreshToken,
  refreshCookie,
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

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Too many session refreshes. Please wait a few minutes and try again.',
    },
  },
})

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Too many password reset requests. Please wait a few minutes and try again.',
    },
  },
})

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
  rememberMe: z.boolean().optional().default(false),
})

const forgotSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
})

const resetSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: z.string().min(8).max(200),
})

const RESET_TTL_MINUTES = 60

function requestContext(req) {
  return {
    ip: String(req.ip ?? '').slice(0, 120) || null,
    userAgent: String(req.get('user-agent') ?? '').slice(0, 255) || null,
  }
}

async function issueSession(user, req, res, { rememberMe = false } = {}) {
  await prisma.refreshToken.deleteMany({
    where: {
      userId: user.id,
      OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }],
    },
  })

  const refreshToken = createRefreshToken()
  const expiresAt = refreshTokenExpiry(rememberMe)
  const { ip, userAgent } = requestContext(req)
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt,
      rememberMe,
      ip,
      userAgent,
    },
  })
  setRefreshCookie(res, refreshToken, { rememberMe })
  return { accessToken: signAccessToken(user), expiresAt, rememberMe }
}

/** Reset links are stored hashed so a leaked database row cannot be replayed. */
function hashResetToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

router.post('/login', loginLimiter, validate(loginSchema), async (req, res) => {
  const { email, password, rememberMe } = req.body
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
  if (!user.isPlatformAdmin && user.memberships.length === 0) {
    throw ApiError.forbidden(
      'This account does not have studio access. Ask the bakery owner to invite you.',
    )
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
  const session = await issueSession(user, req, res, { rememberMe })

  res.json({
    data: {
      user: serializeUser(user),
      accessToken: session.accessToken,
      session: { rememberMe: session.rememberMe, expiresAt: session.expiresAt.toISOString() },
    },
  })
})

router.post('/refresh', refreshLimiter, async (req, res) => {
  const token = refreshCookie(req)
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
  const expiresAt = refreshTokenExpiry(stored.rememberMe)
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
        expiresAt,
        rememberMe: stored.rememberMe,
        ip: stored.ip,
        userAgent: stored.userAgent,
      },
    })
    return nextToken
  })

  if (!rotated) {
    clearRefreshCookie(res)
    throw ApiError.unauthorized('Your session has already been refreshed. Please sign in again.')
  }

  setRefreshCookie(res, nextToken, { rememberMe: stored.rememberMe })
  res.json({
    data: {
      accessToken: signAccessToken(stored.user),
      session: { rememberMe: stored.rememberMe, expiresAt: expiresAt.toISOString() },
    },
  })
})

router.post('/logout', async (req, res) => {
  const token = refreshCookie(req)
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

function serializeSession(session, currentHash) {
  return {
    id: session.id,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    rememberMe: session.rememberMe,
    ip: session.ip,
    userAgent: session.userAgent,
    current: session.tokenHash === currentHash,
  }
}

router.get('/sessions', requireAuth, async (req, res) => {
  const currentHash = refreshCookie(req) ? hashRefreshToken(refreshCookie(req)) : null
  const sessions = await prisma.refreshToken.findMany({
    where: {
      userId: req.user.id,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
    take: 25,
  })

  res.json({
    data: {
      sessions: sessions.map((session) => serializeSession(session, currentHash)),
      policy: {
        rememberMeDays: env.REFRESH_TOKEN_TTL_DAYS,
        standardHours: env.SESSION_TTL_HOURS,
      },
    },
  })
})

router.post('/sessions/revoke-others', requireAuth, async (req, res) => {
  const token = refreshCookie(req)
  const keepHash = token ? hashRefreshToken(token) : null
  const result = await prisma.refreshToken.updateMany({
    where: {
      userId: req.user.id,
      revokedAt: null,
      ...(keepHash ? { tokenHash: { not: keepHash } } : {}),
    },
    data: { revokedAt: new Date() },
  })

  res.json({ data: { revoked: result.count } })
})

router.post('/sessions/:id/revoke', requireAuth, async (req, res) => {
  const result = await prisma.refreshToken.updateMany({
    where: { id: req.params.id, userId: req.user.id, revokedAt: null },
    data: { revokedAt: new Date() },
  })
  if (result.count === 0) throw ApiError.notFound('That session is no longer active.')

  res.json({ data: { revoked: result.count } })
})

router.post('/forgot-password', resetLimiter, validate(forgotSchema), async (req, res) => {
  const { email } = req.body
  const user = await prisma.user.findUnique({
    where: { email },
    include: { memberships: { where: { isActive: true }, include: { shop: true } } },
  })

  // Always answer the same way so this endpoint cannot be used to discover
  // which email addresses belong to bakery staff.
  const payload = {
    requested: true,
    message: 'If that email belongs to a studio account, a reset link is on its way.',
  }

  if (!user || !user.isActive || (!user.isPlatformAdmin && user.memberships.length === 0)) {
    res.json({ data: payload })
    return
  }

  const token = crypto.randomBytes(32).toString('base64url')
  const shopId = user.memberships[0]?.shopId ?? null

  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        shopId,
        tokenHash: hashResetToken(token),
        expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60 * 1000),
        requestedIp: requestContext(req).ip,
      },
    }),
  ])

  await prisma.auditLog.create({
    data: {
      shopId,
      actorUserId: user.id,
      action: 'staff.password_reset_requested',
      entity: 'User',
      entityId: user.id,
      metadata: { source: 'self-service' },
    },
  })

  // No mail provider is wired yet; development returns the token so the reset
  // flow can be exercised end to end. Production never echoes it.
  if (env.NODE_ENV !== 'production') {
    payload.resetToken = token
    payload.expiresInMinutes = RESET_TTL_MINUTES
  }

  res.json({ data: payload })
})

router.post('/reset-password', resetLimiter, validate(resetSchema), async (req, res) => {
  const { token, password } = req.body
  const stored = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashResetToken(token) },
    include: { user: true },
  })

  if (!stored || stored.usedAt || stored.expiresAt <= new Date() || !stored.user.isActive) {
    throw ApiError.badRequest(
      'INVALID_RESET_TOKEN',
      'This reset link is invalid or has expired. Request a new one.',
    )
  }

  const passwordHash = await hashPassword(password)
  await prisma.$transaction([
    prisma.user.update({ where: { id: stored.userId }, data: { passwordHash } }),
    prisma.passwordResetToken.update({
      where: { id: stored.id },
      data: { usedAt: new Date() },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.auditLog.create({
      data: {
        shopId: stored.shopId,
        actorUserId: stored.userId,
        action: 'staff.password_reset',
        entity: 'User',
        entityId: stored.userId,
        metadata: { source: 'self-service' },
      },
    }),
  ])

  clearRefreshCookie(res)
  res.json({ data: { reset: true } })
})

export default router
