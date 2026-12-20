import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import {
  pickFeatures,
  pickLimits,
  resolveFeatures,
  resolveLimits,
  unknownFeatureKeys,
  unknownLimitKeys,
} from '../../lib/entitlementCatalog.js'

const DAY_MS = 24 * 60 * 60 * 1000

const planInclude = {
  _count: { select: { subscriptions: true } },
}

function serializePlan(plan) {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description ?? null,
    priceMonthlyPaise: plan.priceMonthlyPaise,
    priceAnnualPaise: plan.priceAnnualPaise ?? null,
    commissionBps: plan.commissionBps,
    features: resolveFeatures(plan.features),
    limits: resolveLimits(plan.limits),
    isActive: plan.isActive,
    subscriptionCount: plan._count?.subscriptions ?? 0,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  }
}

function assertCatalogKeys(features, limits) {
  const unknownFeatures = unknownFeatureKeys(features)
  if (unknownFeatures.length) {
    throw ApiError.badRequest(
      'UNKNOWN_PLAN_FEATURE',
      `Unknown plan features: ${unknownFeatures.join(', ')}.`,
    )
  }
  const unknownLimits = unknownLimitKeys(limits)
  if (unknownLimits.length) {
    throw ApiError.badRequest(
      'UNKNOWN_PLAN_LIMIT',
      `Unknown plan limits: ${unknownLimits.join(', ')}.`,
    )
  }
}

function assertPlanCode(code) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code) || code.length < 2 || code.length > 40) {
    throw ApiError.badRequest(
      'PLAN_CODE_INVALID',
      'Use 2–40 lowercase letters, numbers and hyphens for the plan code.',
    )
  }
  return code
}

function annualPaise(value) {
  return value === '' || value == null ? null : value
}

function uniqueConflict(error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw ApiError.conflict('PLAN_CODE_IN_USE', 'A plan with that code already exists.')
  }
  throw error
}

export async function listPlatformPlans({ includeInactive = true } = {}) {
  const plans = await prisma.plan.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ priceMonthlyPaise: 'asc' }, { createdAt: 'asc' }],
    include: planInclude,
  })
  return plans.map(serializePlan)
}

export async function getPlatformPlan(planId) {
  const plan = await prisma.plan.findUnique({ where: { id: planId }, include: planInclude })
  if (!plan) throw ApiError.notFound('PLAN_NOT_FOUND', 'That plan does not exist.')
  return serializePlan(plan)
}

export async function createPlatformPlan(body, { actorUserId, ip }) {
  assertCatalogKeys(body.features, body.limits)
  const code = assertPlanCode(body.code)
  const features = resolveFeatures(body.features)
  const limits = resolveLimits(body.limits)

  try {
    const plan = await prisma.$transaction(async (tx) => {
      const created = await tx.plan.create({
        data: {
          code,
          name: body.name,
          description: body.description || null,
          priceMonthlyPaise: body.priceMonthlyPaise,
          priceAnnualPaise: annualPaise(body.priceAnnualPaise),
          ...(body.commissionBps !== undefined ? { commissionBps: body.commissionBps } : {}),
          features,
          limits,
          isActive: body.isActive,
        },
        include: planInclude,
      })

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'plan.created',
          entity: 'plan',
          entityId: created.id,
          metadata: {
            code: created.code,
            name: created.name,
            priceMonthlyPaise: created.priceMonthlyPaise,
            commissionBps: created.commissionBps,
            features,
            limits,
          },
          ip,
        },
      })

      return created
    })
    return serializePlan(plan)
  } catch (error) {
    uniqueConflict(error)
  }
}

export async function updatePlatformPlan(planId, body, { actorUserId, ip }) {
  const existing = await prisma.plan.findUnique({ where: { id: planId } })
  if (!existing) throw ApiError.notFound('PLAN_NOT_FOUND', 'That plan does not exist.')

  assertCatalogKeys(body.features, body.limits)

  const data = {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.description !== undefined ? { description: body.description || null } : {}),
    ...(body.priceMonthlyPaise !== undefined
      ? { priceMonthlyPaise: body.priceMonthlyPaise }
      : {}),
    ...(body.priceAnnualPaise !== undefined
      ? { priceAnnualPaise: annualPaise(body.priceAnnualPaise) }
      : {}),
    ...(body.commissionBps !== undefined ? { commissionBps: body.commissionBps } : {}),
    ...(body.features !== undefined
      ? { features: { ...resolveFeatures(existing.features), ...pickFeatures(body.features) } }
      : {}),
    ...(body.limits !== undefined
      ? { limits: { ...resolveLimits(existing.limits), ...pickLimits(body.limits) } }
      : {}),
    ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
  }

  if (Object.keys(body).length === 0) {
    throw ApiError.badRequest('PLAN_UPDATE_EMPTY', 'Provide at least one field to update.')
  }

  try {
    const plan = await prisma.$transaction(async (tx) => {
      const updated = await tx.plan.update({
        where: { id: existing.id },
        data,
        include: planInclude,
      })

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: body.isActive === false ? 'plan.archived' : body.isActive === true ? 'plan.restored' : 'plan.updated',
          entity: 'plan',
          entityId: updated.id,
          metadata: {
            code: updated.code,
            fields: Object.keys(body),
            ...(body.isActive !== undefined
              ? { isActive: updated.isActive }
              : {}),
          },
          ip,
        },
      })

      return updated
    })
    return serializePlan(plan)
  } catch (error) {
    uniqueConflict(error)
  }
}

/**
 * Upgrade, downgrade, renew or start a trial for one shop. The existing
 * subscription row is reused so the shop always has one current plan; every
 * move is appended to the audit trail instead of rewriting history.
 */
export async function assignShopPlan(shopId, body, { actorUserId, ip }) {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: {
      id: true,
      name: true,
      slug: true,
      customDomain: true,
      subscriptions: { orderBy: { createdAt: 'desc' }, take: 1, include: { plan: true } },
    },
  })
  if (!shop) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery does not exist.')

  const plan = await prisma.plan.findUnique({ where: { code: body.planCode } })
  if (!plan) throw ApiError.notFound('PLAN_NOT_FOUND', 'That plan does not exist.')
  if (!plan.isActive) {
    throw ApiError.badRequest('PLAN_ARCHIVED', 'That plan is archived. Choose an active plan.')
  }

  const planFeatures = resolveFeatures(plan.features)
  if (shop.customDomain && !planFeatures.custom_domain) {
    throw ApiError.badRequest(
      'PLAN_FEATURE_INCOMPATIBLE',
      `${plan.name} does not include a custom domain. Remove the custom domain before downgrading.`,
    )
  }

  const current = shop.subscriptions[0] ?? null
  const status = body.status ?? 'ACTIVE'
  const now = new Date()
  const trialDays = status === 'TRIALING' ? (body.trialDays ?? 14) : 0
  const currentPeriodEnd = body.currentPeriodEnd
    ? new Date(body.currentPeriodEnd)
    : new Date(now.getTime() + (trialDays || 30) * DAY_MS)

  if (Number.isNaN(currentPeriodEnd.getTime()) || currentPeriodEnd <= now) {
    throw ApiError.badRequest(
      'PLAN_PERIOD_INVALID',
      'The renewal date must be in the future. Set at least one day.',
    )
  }

  const planChanged = current?.planId !== plan.id

  const saved = await prisma.$transaction(async (tx) => {
    const subscription = current
      ? await tx.subscription.update({
          where: { id: current.id },
          data: {
            planId: plan.id,
            status,
            currentPeriodStart: now,
            currentPeriodEnd,
            trialEndsAt: status === 'TRIALING' ? currentPeriodEnd : null,
            cancelledAt: null,
          },
          include: { plan: true },
        })
      : await tx.subscription.create({
          data: {
            shopId: shop.id,
            planId: plan.id,
            status,
            currentPeriodStart: now,
            currentPeriodEnd,
            trialEndsAt: status === 'TRIALING' ? currentPeriodEnd : null,
          },
          include: { plan: true },
        })

    await tx.auditLog.create({
      data: {
        actorUserId,
        shopId: shop.id,
        action: 'shop.plan_changed',
        entity: 'subscription',
        entityId: subscription.id,
        metadata: {
          from: current?.plan?.code ?? null,
          to: plan.code,
          changedPlan: planChanged,
          status,
          currentPeriodEnd,
        },
        ip,
      },
    })

    return subscription
  })

  return {
    subscription: {
      id: saved.id,
      planCode: saved.plan.code,
      planName: saved.plan.name,
      status: saved.status,
      currentPeriodStart: saved.currentPeriodStart,
      currentPeriodEnd: saved.currentPeriodEnd,
      trialEndsAt: saved.trialEndsAt,
    },
  }
}
