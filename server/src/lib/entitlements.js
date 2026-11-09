import { prisma } from '../db/prisma.js'

export async function getShopEntitlements(shopId) {
  const subscription = await prisma.subscription.findFirst({
    where: {
      shopId,
      status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] },
    },
    orderBy: { createdAt: 'desc' },
    include: { plan: true },
  })

  if (!subscription) {
    return { plan: null, subscription: null, features: {}, limits: {} }
  }

  return {
    plan: {
      id: subscription.plan.id,
      code: subscription.plan.code,
      name: subscription.plan.name,
    },
    subscription: {
      id: subscription.id,
      status: subscription.status,
      currentPeriodEnd: subscription.currentPeriodEnd,
      trialEndsAt: subscription.trialEndsAt,
    },
    features: subscription.plan.features ?? {},
    limits: subscription.plan.limits ?? {},
  }
}

export function hasFeature(entitlements, feature) {
  return Boolean(entitlements?.features?.[feature])
}
