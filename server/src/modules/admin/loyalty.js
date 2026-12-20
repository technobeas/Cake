import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'
import { loyaltyConfig, publicLoyaltyConfig } from '../customers/loyalty.js'

const router = Router()

/**
 * Every field is optional so the studio can change one rule without having to
 * send the whole programme back. Unknown keys are rejected, and the merged
 * result is validated against the current shop config before saving.
 */
const loyaltySettingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    signupPoints: z.coerce.number().int().min(0).max(100_000).optional(),
    dailyLoginPoints: z.coerce.number().int().min(0).max(10_000).optional(),
    pointsPerHundredRupees: z.coerce.number().int().min(0).max(10_000).optional(),
    referralPoints: z.coerce.number().int().min(0).max(100_000).optional(),
    redemptionPointValuePaise: z.coerce.number().int().min(1).max(100_000).optional(),
    minRedeemPoints: z.coerce.number().int().min(0).max(100_000).optional(),
    maxRedeemPointsPerOrder: z.coerce.number().int().min(0).max(1_000_000).optional(),
    minOrderPaiseForRedemption: z.coerce.number().int().min(0).max(10_000_000).optional(),
  })
  .strict()

function serializeLedgerEntry(entry) {
  return {
    id: entry.id,
    type: entry.type,
    points: entry.points,
    balanceAfter: entry.balanceAfter,
    reason: entry.reason,
    createdAt: entry.createdAt.toISOString(),
    customer: entry.customer
      ? { id: entry.customer.id, name: entry.customer.name, phone: entry.customer.phone }
      : null,
  }
}

function serializeAccount(account) {
  return {
    customerId: account.customerId,
    balance: account.balance,
    lifetimeEarned: account.lifetimeEarned,
    lifetimeRedeemed: account.lifetimeRedeemed,
    customer: account.customer
      ? { id: account.customer.id, name: account.customer.name, phone: account.customer.phone }
      : null,
  }
}

router.get('/', shopMember('customers.view', { feature: 'loyalty' }), async (req, res) => {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

  const [accountTotals, activeMembers, recent, top, earnedLast30, redeemedLast30] =
    await Promise.all([
      prisma.loyaltyAccount.aggregate({
        where: { shopId: req.shop.id },
        _count: true,
        _sum: { balance: true, lifetimeEarned: true, lifetimeRedeemed: true },
      }),
      prisma.loyaltyAccount.count({
        where: { shopId: req.shop.id, balance: { gt: 0 } },
      }),
      prisma.loyaltyTransaction.findMany({
        where: { shopId: req.shop.id },
        include: { customer: { select: { id: true, name: true, phone: true } } },
        orderBy: { createdAt: 'desc' },
        take: 12,
      }),
      prisma.loyaltyAccount.findMany({
        where: { shopId: req.shop.id },
        include: { customer: { select: { id: true, name: true, phone: true } } },
        orderBy: [{ balance: 'desc' }, { updatedAt: 'desc' }],
        take: 5,
      }),
      prisma.loyaltyTransaction.aggregate({
        where: {
          shopId: req.shop.id,
          createdAt: { gte: since },
          points: { gt: 0 },
        },
        _sum: { points: true },
      }),
      prisma.loyaltyTransaction.aggregate({
        where: {
          shopId: req.shop.id,
          createdAt: { gte: since },
          points: { lt: 0 },
        },
        _sum: { points: true },
      }),
    ])

  res.json({
    data: {
      config: publicLoyaltyConfig(loyaltyConfig(req.shop)),
      stats: {
        members: accountTotals._count ?? 0,
        activeMembers,
        outstandingPoints: accountTotals._sum.balance ?? 0,
        lifetimeEarned: accountTotals._sum.lifetimeEarned ?? 0,
        lifetimeRedeemed: accountTotals._sum.lifetimeRedeemed ?? 0,
        earnedLast30: earnedLast30._sum.points ?? 0,
        redeemedLast30: Math.abs(redeemedLast30._sum.points ?? 0),
      },
      recent: recent.map(serializeLedgerEntry),
      top: top.map(serializeAccount),
    },
  })
})

router.patch(
  '/settings',
  shopMember('settings.manage', { feature: 'loyalty' }),
  validate(loyaltySettingsSchema),
  async (req, res) => {
    const config = { ...loyaltyConfig(req.shop), ...req.body }

    if (config.maxRedeemPointsPerOrder < config.minRedeemPoints) {
      throw ApiError.badRequest(
        'LOYALTY_REDEEM_RANGE',
        'The maximum points per order cannot be lower than the minimum redemption.',
      )
    }

    const shop = await prisma.shop.update({
      where: { id: req.shop.id },
      data: {
        settings: {
          ...req.shop.settings,
          loyalty: config,
        },
      },
    })

    await prisma.auditLog.create({
      data: {
        actorUserId: req.user.id,
        shopId: req.shop.id,
        action: 'loyalty.settings_updated',
        entity: 'shop',
        entityId: shop.id,
        metadata: { fields: Object.keys(req.body) },
        ip: req.ip,
      },
    })

    res.json({
      data: {
        config: publicLoyaltyConfig(loyaltyConfig(shop)),
      },
    })
  },
)

export default router
