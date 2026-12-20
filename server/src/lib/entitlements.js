import { prisma } from '../db/prisma.js'
import { startOfMonthInZone } from './dates.js'
import { ApiError } from './apiError.js'
import {
  defaultFeatures,
  featureDefinition,
  limitDefinition,
  resolveFeatures,
  resolveLimits,
  zeroLimits,
} from './entitlementCatalog.js'

const LIVE_STATUSES = ['TRIALING', 'ACTIVE', 'PAST_DUE']
export const SUBSCRIPTION_GRACE_DAYS = 3
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * A subscription stays usable through `currentPeriodEnd` plus a short grace
 * window. After that the shop keeps its data but loses plan features, so a
 * lapsed payment cannot silently keep using paid capabilities.
 */
export function subscriptionState(subscription, now = new Date()) {
  if (!subscription) {
    return { state: 'NONE', enabled: false, daysRemaining: null, graceEndsAt: null }
  }

  const periodEnd = new Date(subscription.currentPeriodEnd)
  const graceEndsAt = new Date(periodEnd.getTime() + SUBSCRIPTION_GRACE_DAYS * DAY_MS)
  const daysRemaining = Math.ceil((periodEnd.getTime() - now.getTime()) / DAY_MS)

  if (now > graceEndsAt) {
    return { state: 'EXPIRED', enabled: false, daysRemaining, graceEndsAt }
  }

  if (now > periodEnd) {
    return {
      state: subscription.status === 'PAST_DUE' ? 'PAST_DUE' : 'GRACE',
      enabled: true,
      daysRemaining,
      graceEndsAt,
    }
  }

  return {
    state: subscription.status === 'TRIALING' ? 'TRIAL' : subscription.status,
    enabled: true,
    daysRemaining,
    graceEndsAt,
  }
}

export async function getShopUsage(shopId, { now = new Date() } = {}) {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { timezone: true },
  })
  const monthStart = startOfMonthInZone(shop?.timezone, now)

  const [products, staff, monthlyOrders, storage] = await Promise.all([
    prisma.product.count({ where: { shopId } }),
    prisma.shopUser.count({ where: { shopId, isActive: true } }),
    prisma.order.count({
      where: {
        shopId,
        placedAt: { gte: monthStart },
        status: { not: 'CANCELLED' },
      },
    }),
    prisma.customCakeImage.aggregate({
      where: { request: { shopId } },
      _sum: { sizeBytes: true },
    }),
  ])

  const storageBytes = storage._sum.sizeBytes ?? 0
  return {
    products,
    staff,
    monthlyOrders,
    storageBytes,
    storageMb: Math.round((storageBytes / (1024 * 1024)) * 10) / 10,
    monthStart,
  }
}

/**
 * The single source of truth for what a bakery may do right now. Only one live
 * subscription is considered, newest first, and plan JSON is normalised against
 * the catalogue so callers never have to defend against missing keys.
 */
export async function getShopEntitlements(shopId, { includeUsage = false } = {}) {
  const [subscription, shop] = await Promise.all([
    prisma.subscription.findFirst({
      where: { shopId, status: { in: LIVE_STATUSES } },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    }),
    prisma.shop.findUnique({ where: { id: shopId }, select: { settings: true } }),
  ])

  const { state, enabled, daysRemaining, graceEndsAt } = subscriptionState(subscription)
  const plan = subscription?.plan ?? null
  const overrides = shop?.settings?.entitlements ?? {}
  const featureOverrides = overrides.features ?? {}
  const limitOverrides = overrides.limits ?? {}

  const entitlements = {
    enabled,
    state,
    plan: plan
      ? {
          id: plan.id,
          code: plan.code,
          name: plan.name,
          priceMonthlyPaise: plan.priceMonthlyPaise,
          priceAnnualPaise: plan.priceAnnualPaise,
        }
      : null,
    subscription: subscription
      ? {
          id: subscription.id,
          status: subscription.status,
          currentPeriodStart: subscription.currentPeriodStart,
          currentPeriodEnd: subscription.currentPeriodEnd,
          trialEndsAt: subscription.trialEndsAt,
          graceEndsAt,
          daysRemaining,
        }
      : null,
    features:
      enabled && plan
        ? resolveFeatures({ ...plan.features, ...featureOverrides })
        : defaultFeatures(),
    limits:
      enabled && plan ? resolveLimits({ ...plan.limits, ...limitOverrides }) : zeroLimits(),
    overrides: {
      features: featureOverrides,
      limits: limitOverrides,
    },
  }

  if (includeUsage) entitlements.usage = await getShopUsage(shopId)
  return entitlements
}

export function hasFeature(entitlements, feature) {
  return Boolean(entitlements?.enabled !== false && entitlements?.features?.[feature])
}

export function limitFor(entitlements, key) {
  const value = entitlements?.limits?.[key]
  return Number.isFinite(Number(value)) ? Number(value) : 0
}

export function remainingFor(entitlements, key, used) {
  const limit = limitFor(entitlements, key)
  if (limit < 0) return null
  return Math.max(0, limit - used)
}

function planLabel(entitlements) {
  return entitlements?.plan?.name ? `your ${entitlements.plan.name} plan` : 'your current plan'
}

export function assertFeature(entitlements, feature, message) {
  if (hasFeature(entitlements, feature)) return

  const label = featureDefinition(feature)?.label ?? feature
  const expired = ['EXPIRED', 'NONE'].includes(entitlements?.state)
  throw new ApiError(
    403,
    'PLAN_FEATURE_REQUIRED',
    message ??
      (expired
        ? `${label} needs an active subscription. Ask the platform team to renew ${planLabel(entitlements)}.`
        : `${label} is not included in ${planLabel(entitlements)}. Upgrade the plan to enable it.`),
    {
      feature,
      plan: entitlements?.plan?.code ?? null,
      state: entitlements?.state ?? 'NONE',
    },
  )
}

/**
 * `used` is the count before the new resource is created. An unlimited limit is
 * -1. A limit of 0 blocks creation without deleting existing data.
 */
export function assertLimit(entitlements, key, used, message) {
  const limit = limitFor(entitlements, key)
  if (limit < 0 || used < limit) return

  const definition = limitDefinition(key)
  const unit = definition?.unit ?? 'items'
  throw new ApiError(
    403,
    'PLAN_LIMIT_REACHED',
    message ??
      `${definition?.label ?? key} is capped at ${limit} ${unit} on ${planLabel(entitlements)}.`,
    {
      limit,
      used,
      key,
      plan: entitlements?.plan?.code ?? null,
      state: entitlements?.state ?? 'NONE',
    },
  )
}
