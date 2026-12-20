import crypto from 'node:crypto'
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { verifyFirebaseIdToken } from '../../lib/firebase.js'
import { hashPassword } from '../../lib/password.js'
import {
  clearCustomerRefreshCookie,
  createRefreshToken,
  customerRefreshCookie,
  hashRefreshToken,
  refreshTokenExpiry,
  setCustomerRefreshCookie,
  signAccessToken,
} from '../../lib/tokens.js'
import { publicShop } from '../../middleware/tenant.js'
import { customerDashboard, recordRegistrationConsents, serializeCustomer } from './service.js'
import { awardDailyLogin, awardSignupPoints, attachReferral, ensureReferralCode } from './loyalty.js'

const router = Router()
router.use(publicShop())

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Too many attempts. Please wait a few minutes and try again.',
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

const googleLoginSchema = z.object({
  idToken: z.string().trim().min(20).max(5000),
  referralCode: z.string().trim().max(40).optional(),
  referral: z.string().trim().max(40).optional(),
  ref: z.string().trim().max(40).optional(),
  code: z.string().trim().max(40).optional(),
})

async function issueCustomerSession(user, res, shop, { rememberMe = true } = {}) {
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
      expiresAt: refreshTokenExpiry(rememberMe),
      rememberMe,
    },
  })
  setCustomerRefreshCookie(res, refreshToken, { shopSlug: shop.slug, rememberMe })
  return signAccessToken(user)
}

function sessionPayload(shop, customer, user, accessToken, extra = {}) {
  return {
    customer: serializeCustomer(customer),
    user: { id: user.id, email: user.email, name: user.name },
    accessToken,
    shop: { id: shop.id, slug: shop.slug, name: shop.name },
    ...extra,
  }
}

function displayName(profile, email) {
  const name = String(profile.name ?? '').trim()
  if (name) return name.slice(0, 80)
  return email.split('@')[0].slice(0, 80) || 'Customer'
}

async function ensureShopCustomer(tx, shop, user, { name, email }) {
  const existing = await tx.customerProfile.findUnique({
    where: { shopId_userId: { shopId: shop.id, userId: user.id } },
  })

  if (existing) {
    if (existing.deletionRequestedAt) {
      throw ApiError.forbidden(
        'ACCOUNT_PENDING_DELETION',
        'This account is scheduled for deletion and can no longer sign in.',
      )
    }
    const updated = await tx.customerProfile.update({
      where: { id: existing.id },
      data: {
        email,
        ...(existing.name ? {} : { name }),
        ...(existing.referralCode
          ? {}
          : { referralCode: await ensureReferralCode(tx, shop.id, existing) }),
      },
    })
    return { customer: updated, created: false }
  }

  // Link a guest profile created by an earlier order or custom cake request.
  const guest = await tx.customerProfile.findFirst({
    where: {
      shopId: shop.id,
      email: { equals: email, mode: 'insensitive' },
    },
  })
  if (guest) {
    if (guest.userId && guest.userId !== user.id) {
      throw ApiError.conflict(
        'EMAIL_IN_USE',
        'This email is already linked to another customer account at this bakery.',
      )
    }
    if (guest.deletionRequestedAt) {
      throw ApiError.forbidden(
        'ACCOUNT_PENDING_DELETION',
        'This account is scheduled for deletion and can no longer sign in.',
      )
    }
    const linked = await tx.customerProfile.update({
      where: { id: guest.id },
      data: {
        userId: user.id,
        email,
        ...(guest.name ? {} : { name }),
        ...(guest.referralCode
          ? {}
          : { referralCode: await ensureReferralCode(tx, shop.id, guest) }),
      },
    })
    return { customer: linked, created: false }
  }

  const created = await tx.customerProfile.create({
    data: {
      shopId: shop.id,
      userId: user.id,
      name,
      phone: null,
      email,
    },
  })
  await recordRegistrationConsents(tx, {
    shopId: shop.id,
    customerId: created.id,
    consents: { marketing: false, birthday: false, push: false },
  })
  await awardSignupPoints(tx, shop, created.id)
  const withCode = await tx.customerProfile.update({
    where: { id: created.id },
    data: { referralCode: await ensureReferralCode(tx, shop.id, created) },
  })
  return { customer: withCode, created: true }
}

router.post('/firebase', loginLimiter, async (req, res) => {
  const parsed = googleLoginSchema.safeParse(req.body)
  if (!parsed.success) {
    throw ApiError.unprocessable('VALIDATION_ERROR', 'Some details need attention.', {
      fields: parsed.error.flatten(),
    })
  }

  const firebaseProfile = await verifyFirebaseIdToken(parsed.data.idToken)
  const referralCode =
    parsed.data.referralCode || parsed.data.referral || parsed.data.ref || parsed.data.code
  const email = String(firebaseProfile.email ?? '').trim().toLowerCase()
  if (!email || firebaseProfile.email_verified === false) {
    throw ApiError.unauthorized('Your Google account needs a verified email address.')
  }
  const firebaseUid = String(firebaseProfile.uid ?? '').trim()
  if (!firebaseUid) throw ApiError.unauthorized('Google sign-in did not return an account ID.')
  const name = displayName(firebaseProfile, email)
  const shop = req.shop

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findFirst({
      where: { OR: [{ firebaseUid }, { email }] },
    })

    let user
    if (existing) {
      if (existing.firebaseUid && existing.firebaseUid !== firebaseUid) {
        throw ApiError.conflict(
          'GOOGLE_ACCOUNT_MISMATCH',
          'This email is linked to a different Google account. Contact the studio for help.',
        )
      }
      if (!existing.isActive) {
        throw ApiError.forbidden('This account has been deactivated.')
      }
      user = await tx.user.update({
        where: { id: existing.id },
        data: {
          firebaseUid,
          ...(existing.name ? {} : { name }),
          lastLoginAt: new Date(),
        },
      })
    } else {
      user = await tx.user.create({
        data: {
          email,
          firebaseUid,
          name,
          // Google accounts never use this password; it keeps the existing auth model intact.
          passwordHash: await hashPassword(crypto.randomBytes(32).toString('hex')),
          lastLoginAt: new Date(),
        },
      })
    }

    const { customer } = await ensureShopCustomer(tx, shop, user, { name, email })

    let referral = null
    let referralIssue = null
    if (referralCode) {
      try {
        referral = await attachReferral(tx, shop, customer, referralCode)
      } catch (error) {
        const ignoredCodes = [
          'REFERRAL_CODE_INVALID',
          'REFERRAL_SELF',
          'REFERRAL_ALREADY_USED',
          'REFERRAL_TOO_LATE',
        ]
        if (!ignoredCodes.includes(error?.code)) throw error
        referralIssue = { code: error.code, message: error.message }
      }
    }

    await awardDailyLogin(tx, shop, customer.id)
    return { user, customer, referral, referralIssue }
  })

  // Google sign-ins stay active on this device for the long refresh window
  // (30 days by default) unless the customer signs out.
  const accessToken = await issueCustomerSession(result.user, res, shop, { rememberMe: true })
  const dashboard = await customerDashboard(shop, result.customer, prisma)
  res.json({
    data: sessionPayload(shop, result.customer, result.user, accessToken, {
      ...dashboard,
      appliedReferral: result.referral ? { status: result.referral.status } : null,
      referralIssue: result.referralIssue,
    }),
  })
})

router.post('/refresh', refreshLimiter, async (req, res) => {
  const token = customerRefreshCookie(req, req.shop.slug)
  if (!token) throw ApiError.unauthorized('No customer session was found.')

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(token) },
    include: { user: true },
  })
  if (!stored || stored.revokedAt || stored.expiresAt <= new Date() || !stored.user.isActive) {
    clearCustomerRefreshCookie(res, req.shop.slug)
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
        expiresAt: refreshTokenExpiry(stored.rememberMe),
        rememberMe: stored.rememberMe,
      },
    })
    return nextToken
  })

  if (!rotated) {
    clearCustomerRefreshCookie(res, req.shop.slug)
    throw ApiError.unauthorized('Your session has already been refreshed. Please sign in again.')
  }

  setCustomerRefreshCookie(res, nextToken, {
    shopSlug: req.shop.slug,
    rememberMe: stored.rememberMe,
  })
  res.json({ data: { accessToken: signAccessToken(stored.user) } })
})

router.post('/logout', async (req, res) => {
  const token = customerRefreshCookie(req, req.shop.slug)
  if (token) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashRefreshToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    })
  }
  clearCustomerRefreshCookie(res, req.shop.slug)
  res.status(204).end()
})

router.get('/session-check', async (req, res) => {
  const token = customerRefreshCookie(req, req.shop.slug)
  res.json({ data: { active: Boolean(token) } })
})

export default router
