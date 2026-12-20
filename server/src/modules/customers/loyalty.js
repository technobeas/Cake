import crypto from 'node:crypto'
import { ApiError } from '../../lib/apiError.js'
import { todayISO } from '../../lib/dates.js'

export const DEFAULT_LOYALTY = {
  enabled: true,
  signupPoints: 25,
  dailyLoginPoints: 2,
  pointsPerHundredRupees: 1,
  referralPoints: 100,
  redemptionPointValuePaise: 50,
  minRedeemPoints: 100,
  maxRedeemPointsPerOrder: 1000,
  minOrderPaiseForRedemption: 30000,
}

function nonNegativeInt(value, fallback) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

export function loyaltyConfig(shop) {
  const override = shop?.settings?.loyalty ?? {}
  return {
    enabled: override.enabled === undefined ? DEFAULT_LOYALTY.enabled : Boolean(override.enabled),
    signupPoints: nonNegativeInt(override.signupPoints, DEFAULT_LOYALTY.signupPoints),
    dailyLoginPoints: nonNegativeInt(override.dailyLoginPoints, DEFAULT_LOYALTY.dailyLoginPoints),
    pointsPerHundredRupees: nonNegativeInt(
      override.pointsPerHundredRupees,
      DEFAULT_LOYALTY.pointsPerHundredRupees,
    ),
    referralPoints: nonNegativeInt(override.referralPoints, DEFAULT_LOYALTY.referralPoints),
    redemptionPointValuePaise: nonNegativeInt(
      override.redemptionPointValuePaise,
      DEFAULT_LOYALTY.redemptionPointValuePaise,
    ),
    minRedeemPoints: nonNegativeInt(override.minRedeemPoints, DEFAULT_LOYALTY.minRedeemPoints),
    maxRedeemPointsPerOrder: nonNegativeInt(
      override.maxRedeemPointsPerOrder,
      DEFAULT_LOYALTY.maxRedeemPointsPerOrder,
    ),
    minOrderPaiseForRedemption: nonNegativeInt(
      override.minOrderPaiseForRedemption,
      DEFAULT_LOYALTY.minOrderPaiseForRedemption,
    ),
  }
}

export function publicLoyaltyConfig(config) {
  return {
    enabled: config.enabled,
    signupPoints: config.signupPoints,
    dailyLoginPoints: config.dailyLoginPoints,
    pointsPerHundredRupees: config.pointsPerHundredRupees,
    referralPoints: config.referralPoints,
    redemptionPointValuePaise: config.redemptionPointValuePaise,
    minRedeemPoints: config.minRedeemPoints,
    maxRedeemPointsPerOrder: config.maxRedeemPointsPerOrder,
    minOrderPaiseForRedemption: config.minOrderPaiseForRedemption,
  }
}

export async function ensureLoyaltyAccount(tx, shopId, customerId) {
  const existing = await tx.loyaltyAccount.findUnique({ where: { customerId } })
  if (existing) return existing
  return tx.loyaltyAccount.create({ data: { shopId, customerId } })
}

/**
 * Append-only points movement. A repeated referenceKey is a no-op so retries,
 * double clicks and checkout replays cannot award twice.
 */
export async function applyLoyaltyMovement(
  tx,
  { shop, customerId, points, reason, referenceKey, orderId = null, type = 'EARN' },
) {
  if (!Number.isInteger(points) || points === 0) return { applied: false, transaction: null }

  const account = await ensureLoyaltyAccount(tx, shop.id, customerId)

  if (referenceKey) {
    const existing = await tx.loyaltyTransaction.findFirst({
      where: { accountId: account.id, referenceKey },
    })
    if (existing) return { applied: false, transaction: existing }
  }

  if (points < 0 && account.balance + points < 0) {
    throw ApiError.badRequest(
      'LOYALTY_POINTS_INSUFFICIENT',
      'That many loyalty points are not available on this account.',
    )
  }

  const updated = await tx.loyaltyAccount.update({
    where: { id: account.id },
    data: {
      balance: { increment: points },
      ...(points > 0 ? { lifetimeEarned: { increment: points } } : {}),
      ...(points < 0 ? { lifetimeRedeemed: { increment: Math.abs(points) } } : {}),
    },
  })

  const transaction = await tx.loyaltyTransaction.create({
    data: {
      shopId: shop.id,
      accountId: account.id,
      customerId,
      type,
      points,
      balanceAfter: updated.balance,
      reason,
      referenceKey: referenceKey || null,
      orderId,
    },
  })

  return { applied: true, transaction }
}

export function makeReferralCode(name) {
  const stem = String(name || 'CAKE')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase()
    .slice(0, 5)
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let suffix = ''
  for (const byte of crypto.randomBytes(4)) suffix += alphabet[byte % alphabet.length]
  return `${stem || 'CAKE'}${suffix}`
}

export async function ensureReferralCode(tx, shopId, customer) {
  if (customer.referralCode) return customer.referralCode

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = makeReferralCode(customer.name)
    const clash = await tx.customerProfile.findFirst({
      where: { shopId, referralCode: code },
      select: { id: true },
    })
    if (clash) continue
    try {
      const updated = await tx.customerProfile.update({
        where: { id: customer.id },
        data: { referralCode: code },
      })
      return updated.referralCode
    } catch (error) {
      if (error?.code !== 'P2002') throw error
    }
  }
  throw ApiError.conflict('REFERRAL_CODE_BUSY', 'We could not create a referral code. Try again.')
}

export async function attachReferral(tx, shop, referee, code) {
  const normalized = String(code || '').trim().toUpperCase()
  if (!normalized) return null

  const referrer = await tx.customerProfile.findFirst({
    where: { shopId: shop.id, referralCode: normalized },
  })
  if (!referrer) {
    throw ApiError.badRequest('REFERRAL_CODE_INVALID', 'That referral code was not recognised.')
  }
  if (referrer.id === referee.id) {
    throw ApiError.badRequest('REFERRAL_SELF', 'You cannot use your own referral code.')
  }

  const alreadyReferred = await tx.referral.findFirst({
    where: { shopId: shop.id, refereeId: referee.id },
  })
  if (alreadyReferred || referee.referredByCustomerId) {
    throw ApiError.conflict('REFERRAL_ALREADY_USED', 'This account has already used a referral.')
  }

  const completedOrders = await tx.order.count({
    where: { shopId: shop.id, customerId: referee.id, status: 'COMPLETED' },
  })
  if (completedOrders > 0) {
    throw ApiError.conflict(
      'REFERRAL_TOO_LATE',
      'Referral codes can only be added before your first completed order.',
    )
  }

  const config = loyaltyConfig(shop)
  await tx.customerProfile.update({
    where: { id: referee.id },
    data: { referredByCustomerId: referrer.id },
  })

  return tx.referral.create({
    data: {
      shopId: shop.id,
      referrerId: referrer.id,
      refereeId: referee.id,
      rewardPoints: config.referralPoints,
    },
  })
}

export async function awardSignupPoints(tx, shop, customerId) {
  const config = loyaltyConfig(shop)
  if (!config.enabled || config.signupPoints <= 0) return null
  return applyLoyaltyMovement(tx, {
    shop,
    customerId,
    points: config.signupPoints,
    reason: 'Welcome to the studio',
    referenceKey: 'signup',
  })
}

export async function awardDailyLogin(tx, shop, customerId) {
  const config = loyaltyConfig(shop)
  if (!config.enabled || config.dailyLoginPoints <= 0) return null
  return applyLoyaltyMovement(tx, {
    shop,
    customerId,
    points: config.dailyLoginPoints,
    reason: 'Daily sign-in bonus',
    referenceKey: `login:${todayISO(shop.timezone)}`,
  })
}

/**
 * Points are awarded only once an order is fully paid and completed. The
 * reference key ties the entry to the order, so re-completing or re-running the
 * transition can never duplicate it.
 */
export function earnedPointsForOrder(order, config) {
  const earnablePaise = Math.max(0, order.totalPaise - (order.loyaltyDiscountPaise ?? 0))
  return Math.floor(earnablePaise / 10000) * config.pointsPerHundredRupees
}

export async function awardOrderCompletion(tx, shop, order) {
  const config = loyaltyConfig(shop)
  if (!config.enabled || !order.customerId) return null
  if (order.loyaltyPointsAwarded > 0) return null

  const points = earnedPointsForOrder(order, config)

  if (points > 0) {
    await applyLoyaltyMovement(tx, {
      shop,
      customerId: order.customerId,
      points,
      reason: `Order ${order.code} completed`,
      referenceKey: `order:${order.id}`,
      orderId: order.id,
    })
    await tx.order.update({ where: { id: order.id }, data: { loyaltyPointsAwarded: points } })
  }

  await qualifyReferral(tx, shop, order, config)
  return points
}

async function qualifyReferral(tx, shop, order, config) {
  const refereeId = order.customerId
  const referral = await tx.referral.findFirst({
    where: { shopId: shop.id, refereeId, status: 'PENDING' },
  })
  if (!referral) return null

  const completed = await tx.order.count({
    where: { shopId: shop.id, customerId: refereeId, status: 'COMPLETED' },
  })
  if (completed > 1) {
    await tx.referral.update({ where: { id: referral.id }, data: { status: 'CANCELLED' } })
    return null
  }

  const rewardPoints = referral.rewardPoints || config.referralPoints
  if (rewardPoints > 0) {
    await applyLoyaltyMovement(tx, {
      shop,
      customerId: referral.referrerId,
      points: rewardPoints,
      reason: 'Referred friend completed their first order',
      referenceKey: `referral:${referral.id}`,
      orderId: order.id,
    })
    await applyLoyaltyMovement(tx, {
      shop,
      customerId: refereeId,
      points: rewardPoints,
      reason: 'Welcome referral bonus for your first completed order',
      referenceKey: `referral-referee:${referral.id}`,
      orderId: order.id,
    })
  }

  await tx.referral.update({
    where: { id: referral.id },
    data: {
      status: 'REWARDED',
      qualifiedAt: referral.qualifiedAt ?? new Date(),
      rewardedAt: new Date(),
      rewardPoints,
    },
  })
  return referral.id
}

/** Credits back points spent on an order that was cancelled before completion. */
export async function reverseOrderRedemption(tx, shop, order) {
  if (!order.customerId || order.loyaltyPointsRedeemed <= 0) return null
  return applyLoyaltyMovement(tx, {
    shop,
    customerId: order.customerId,
    points: order.loyaltyPointsRedeemed,
    reason: `Points returned for cancelled order ${order.code}`,
    referenceKey: `redeem-return:${order.id}`,
    orderId: order.id,
    type: 'REVERSAL',
  })
}

export async function loyaltyAccountSummary(tx, shopId, customerId) {
  const account = await tx.loyaltyAccount.findUnique({ where: { customerId } })
  if (!account || account.shopId !== shopId) {
    return { balance: 0, lifetimeEarned: 0, lifetimeRedeemed: 0 }
  }
  return {
    balance: account.balance,
    lifetimeEarned: account.lifetimeEarned,
    lifetimeRedeemed: account.lifetimeRedeemed,
  }
}

/**
 * Validates a redemption request against the shop's rules and returns the
 * discount it buys. Redemption is limited to merchandise, never delivery fees.
 */
export async function quoteRedemption(tx, { shop, customer, points, merchandisePaise }) {
  const config = loyaltyConfig(shop)
  const requested = Number(points || 0)
  const summary = customer ? await loyaltyAccountSummary(tx, shop.id, customer.id) : null

  if (!requested || requested <= 0) {
    return {
      availablePoints: summary?.balance ?? 0,
      requestedPoints: 0,
      points: 0,
      discountPaise: 0,
      config: publicLoyaltyConfig(config),
    }
  }

  if (!customer) {
    throw ApiError.badRequest('CUSTOMER_SIGNIN_REQUIRED', 'Sign in to redeem loyalty points.')
  }
  if (!config.enabled) {
    throw ApiError.badRequest('LOYALTY_DISABLED', 'Loyalty points are not being offered right now.')
  }
  if (!Number.isInteger(requested)) {
    throw ApiError.badRequest('LOYALTY_POINTS_INVALID', 'Enter a whole number of points.')
  }
  if (requested < config.minRedeemPoints) {
    throw ApiError.badRequest(
      'LOYALTY_MIN_POINTS',
      `Redeem at least ${config.minRedeemPoints} points in one order.`,
    )
  }
  if (requested > config.maxRedeemPointsPerOrder) {
    throw ApiError.badRequest(
      'LOYALTY_MAX_POINTS',
      `You can redeem up to ${config.maxRedeemPointsPerOrder} points per order.`,
    )
  }
  if (requested > summary.balance) {
    throw ApiError.badRequest(
      'LOYALTY_POINTS_INSUFFICIENT',
      `You only have ${summary.balance} points available.`,
    )
  }
  if (merchandisePaise < config.minOrderPaiseForRedemption) {
    throw ApiError.badRequest(
      'LOYALTY_MIN_ORDER',
      `Points can be redeemed on orders of ₹${Math.round(
        config.minOrderPaiseForRedemption / 100,
      ).toLocaleString('en-IN')} or more.`,
    )
  }

  const pointsUsed = Math.min(
    requested,
    Math.floor(merchandisePaise / Math.max(1, config.redemptionPointValuePaise)),
  )
  const discountPaise = Math.min(merchandisePaise, pointsUsed * config.redemptionPointValuePaise)

  return {
    availablePoints: summary.balance,
    requestedPoints: requested,
    points: pointsUsed,
    discountPaise,
    config: publicLoyaltyConfig(config),
  }
}

export async function redeemForOrder(tx, { shop, customer, order, points }) {
  if (!points || points <= 0) return null
  return applyLoyaltyMovement(tx, {
    shop,
    customerId: customer.id,
    points: -points,
    reason: `Redeemed on order ${order.code}`,
    referenceKey: `redeem:${order.id}`,
    orderId: order.id,
    type: 'REDEEM',
  })
}
